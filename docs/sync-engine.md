# Sync Engine

This document is a deep dive into WorkOrder Pro's synchronisation subsystem:
the `SyncEngine`, `QueueProcessor`, and `ConflictResolver`.

---

## Table of Contents

1. [Overview](#1-overview)
2. [SyncEngine Lifecycle](#2-syncengine-lifecycle)
3. [Sync Triggers](#3-sync-triggers)
4. [Queue Processor](#4-queue-processor)
5. [Exponential Back-off](#5-exponential-back-off)
6. [Deduplication — `_enqueueSync`](#6-deduplication--_enqueuesync)
7. [Conflict Resolution](#7-conflict-resolution)
8. [Status Broadcasting](#8-status-broadcasting)
9. [Constants Reference](#9-constants-reference)

---

## 1. Overview

```
┌──────────────────────────────────────────────────────────┐
│                      SyncEngine                          │
│                                                          │
│  ┌─────────────┐   ┌────────────┐   ┌────────────────┐  │
│  │  NetInfo    │   │  15 s      │   │  notifyQueued  │  │
│  │  watcher    │   │  ticker    │   │  (debounced    │  │
│  │             │   │            │   │   800 ms)      │  │
│  └──────┬──────┘   └─────┬──────┘   └───────┬────────┘  │
│         │                │                  │           │
│         └────────────────▼──────────────────▼───────┐   │
│                       _runSync()                     │   │
│         ┌─────────────────────────────────────┐      │   │
│         │  1. Pull: MockAPI.fetchAll()         │      │   │
│         │     + applySyncedUpdate (LWW)        │      │   │
│         │  2. Push: processQueue()             │      │   │
│         └─────────────────────────────────────┘      │   │
│                                                      │   │
│  _notify(SyncStatus) → subscriber Set                │   │
└──────────────────────────────────────────────────────┘   │
```

The `SyncEngine` is a singleton (`syncEngine` exported from `syncEngine.ts`).
It owns the network subscription and the sync loop. UI components never call
the mock API directly — they only read from SQLite or subscribe to `SyncStatus`.

---

## 2. SyncEngine Lifecycle

### `syncEngine.start()` — called once from `app/_layout.tsx`

```typescript
await getDatabase().then(() => syncEngine.start());
```

Inside `start()`:

| Step | Action |
|------|--------|
| 1 | `SyncQueueRepository.resetStaleInFlight()` — clear any `in_flight=1` rows left by a previous crash |
| 2 | `_seedIfNeeded()` — if SQLite is empty, fetch all work orders from MockAPI and upsert |
| 3 | `NetInfo.addEventListener(_onNetChange)` — subscribe to network state changes |
| 4 | `setInterval(15_000)` — start the 15-second polling ticker |
| 5 | `NetInfo.fetch()` → `_onNetChange(state)` — run an immediate sync cycle on the current connectivity state |

### `syncEngine.stop()` — called from `_layout.tsx` cleanup

Removes the NetInfo listener, clears the interval, and clears any pending
debounce timer. Called when the root layout unmounts (i.e., app goes to
background or process is killed).

---

## 3. Sync Triggers

There are three ways a sync cycle is initiated:

### A — Network state change

```typescript
_onNetChange(state: NetInfoState)
    │
    ├─ updates _status.isOnline
    └─ if just came online → _runSync() immediately
```

### B — 15-second ticker

```typescript
setInterval(() => {
  if (this._status.isOnline) this._runSync();
}, 15_000)
```

Runs a full pull+push cycle every 15 seconds while online. This acts as a
heartbeat to catch items that failed a previous retry and are now due.

### C — `notifyQueued()` — mutation debounce

```typescript
await syncEngine.notifyQueued();
```

Called by `WorkOrderRepository` after every mutation. It:

1. Queries `SyncQueueRepository.getCount()` and emits `pendingCount` to
   subscribers immediately.
2. If offline — returns early.
3. If already syncing — sets `_pendingReSync = true` (the running sync will
   re-trigger when it finishes).
4. Otherwise — debounces 800 ms then calls `_runSync()`. Rapid consecutive
   mutations (10 taps in 800 ms) all collapse to a single sync cycle.

### D — `triggerSync()` — manual / pull-to-refresh

```typescript
await syncEngine.triggerSync();
```

Exposed via `useSyncStatus().triggerSync`. Called by the pull-to-refresh
handler in the work order list and the manual sync button.

---

## 4. Queue Processor

File: `src/sync/queueProcessor.ts`

### Single-flight guard

```typescript
let _processing = false;

export async function processQueue(): Promise<void> {
  if (_processing) return;   // ← re-entrant call returns immediately
  _processing = true;
  try {
    // process items
  } finally {
    _processing = false;     // ← always cleared, even on throw
  }
}
```

Multiple overlapping `_runSync()` calls (e.g., network change + ticker fire
simultaneously) never result in two concurrent queue processors.

### Item processing loop

```typescript
const pending = await SyncQueueRepository.getPending();
// getPending() returns: in_flight=0 AND next_retry_at <= now()

for (const item of pending) {
  if (item.attemptCount >= MAX_ATTEMPTS) continue;  // exhausted — skip
  await _processItem(item);
}
```

Items are processed **sequentially** (not in parallel). This prevents race
conditions where two operations on the same entity could arrive at the server
out of order.

### Routing

```typescript
switch (item.operation) {
  case 'CREATE':
    serverResponse = await MockAPI.createWorkOrder(payload);
    break;
  case 'UPDATE':
    serverResponse = await MockAPI.updateWorkOrder(item.entityId, payload);
    break;
  case 'DELETE':
    await MockAPI.deleteWorkOrder(item.entityId);
    await SyncQueueRepository.remove(item.id);
    return;
}
```

On `CREATE` or `UPDATE` success:

```typescript
await WorkOrderRepository.markAsSynced(item.entityId, serverResponse.serverUpdatedAt);
await SyncQueueRepository.remove(item.id);
```

`markAsSynced` sets `is_persisted=1`, `is_dirty=0`, `last_synced_at=now()`,
and `server_updated_at` to the timestamp returned by the server.

### Error handling

```typescript
catch (err: unknown) {
  const { statusCode, message } = extractError(err);

  // 4xx (except 429 Too Many Requests) → permanent failure, discard
  if (statusCode >= 400 && statusCode < 500 && statusCode !== 429) {
    await SyncQueueRepository.remove(item.id);
    if (__DEV__) console.warn(`[Queue] Permanent failure …`);
    return;
  }

  // 5xx / network error / 429 → retryable
  const nextRetryAt = calcNextRetryAt(item.attemptCount);
  await SyncQueueRepository.markFailed(item.id, message, nextRetryAt);
  if (__DEV__) console.warn(`[Queue] Retryable failure …`);
}
```

---

## 5. Exponential Back-off

File: `src/sync/queueProcessor.ts` — `calcNextRetryAt(n)`

### Formula

$$
\text{delay}(n) = B \times 2^n \times (1 + 0.2 \times \text{rand}[0,1))
$$

Where $B = 2$ seconds (BASE_BACKOFF_SECONDS), $n$ = current `attempt_count`.

### Back-off table

| Attempt | Base delay | Max delay (with 20% jitter) |
|---------|------------|-----------------------------|
| 0 | 2 s | 2.4 s |
| 1 | 4 s | 4.8 s |
| 2 | 8 s | 9.6 s |
| 3 | 16 s | 19.2 s |
| 4 | 32 s | 38.4 s |
| ≥ 5 | Item skipped (MAX_ATTEMPTS reached) | — |

### Why jitter?

Without jitter, all failed items retry at the same instant (thundering herd).
The ±20% randomisation spreads retries across a window, preventing bursts of
simultaneous API calls after a period of downtime.

---

## 6. Deduplication — `_enqueueSync`

File: `src/repositories/workOrderRepository.ts` — `_enqueueSync(db, id, op, payload)`

Called **inside** `withTransactionAsync` as step 3 of every mutation.

Before inserting a new queue row, it looks up any existing non-in-flight row
for the same `entity_id`:

```typescript
const existing = await db.getFirstAsync<SyncQueueRow>(
  `SELECT * FROM sync_queue
   WHERE entity_id = ? AND in_flight = 0
   ORDER BY created_at ASC LIMIT 1`,
  [id]
);
```

### Deduplication matrix

| Incoming `op` | Existing row | Action |
|---------------|--------------|--------|
| `CREATE` | pending `CREATE` | `UPDATE payload` in-place (merge latest fields) |
| `UPDATE` | pending `CREATE` | `UPDATE payload` in-place (absorb into CREATE) |
| `UPDATE` | pending `UPDATE` | `UPDATE payload` in-place (collapse into single UPDATE) |
| `DELETE` | any (non-in-flight) | `DELETE` all existing rows + `INSERT DELETE` |
| `CREATE` | none | `INSERT` new `CREATE` row |
| `UPDATE` | none | `INSERT` new `UPDATE` row |
| `DELETE` | none | `INSERT` new `DELETE` row |

**Effect:** 50 rapid taps on Save → 1 queue item. The server sees at most one
request per work order per sync cycle.

---

## 7. Conflict Resolution

File: `src/sync/conflictResolver.ts`

### Decision function

```typescript
export function resolveConflict(
  local: WorkOrder,
  serverUpdatedAt: string,
): ConflictResolution
```

Returns one of: `'LOCAL_WINS' | 'SERVER_WINS' | 'CONFLICT'`

### LWW Matrix

| Local `isDirty` | Timestamp comparison | Result |
|----------------|----------------------|--------|
| `0` (clean) | any | `SERVER_WINS` — apply server version silently |
| `1` (dirty) | `localTs > serverTs` | `LOCAL_WINS` — skip; queue will push |
| `1` (dirty) | `localTs < serverTs` | `SERVER_WINS` — server is newer; overwrite |
| `1` (dirty) | `localTs === serverTs` | `CONFLICT` — flag for manual resolution |

### What happens in `applySyncedUpdate`

```
resolveConflict(local, serverUpdatedAt)
    │
    ├─ SERVER_WINS
    │     UPDATE work_orders SET …fields…, is_dirty=0, has_conflict=0
    │     INSERT audit_logs (action_type='SYNC_APPLIED')
    │
    ├─ LOCAL_WINS
    │     — no write (local changes will push on next sync)
    │
    └─ CONFLICT
          UPDATE work_orders SET has_conflict=1
          INSERT audit_logs (action_type='CONFLICT_FLAGGED')
```

### Manual conflict resolution (ConflictModal)

When `has_conflict=1` the UI shows:

1. **WorkOrderCard** — red **⚠ CONFLICT** badge in the list.
2. **order-details.tsx** — orange conflict banner above the details.
3. Tapping the banner opens `ConflictModal`.

The user chooses:

| Choice | Action |
|--------|--------|
| **Keep My Local Changes** | `has_conflict=0`, re-enqueue `UPDATE` with local payload, write `MERGE_RESOLVED` audit |
| **Accept Server Version** | `has_conflict=0`, `is_dirty=0`, apply server fields, write `MERGE_RESOLVED` audit |
| **Decide Later** | Modal dismisses; badge remains |

---

## 8. Status Broadcasting

`SyncEngine` holds a private `_status: SyncStatus` object and a `Set` of
listener callbacks.

```typescript
interface SyncStatus {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncAt: string | null;
  pendingCount: number;
  lastError: string | null;
}
```

### Subscribe

```typescript
const unsubscribe = syncEngine.subscribe((status) => {
  // called immediately with current status, then on every change
});
return unsubscribe; // call in useEffect cleanup
```

### `useSyncStatus` hook

The hook subscribes to `SyncEngine` for status events, and **also** runs a
2-second SQLite poll as a fallback to keep `pendingCount` accurate even when
mutations don't trigger `notifyQueued` (e.g., sync applied updates):

```typescript
// Poll DB every 2 s so the badge updates immediately after a mutation
useEffect(() => {
  const timer = setInterval(async () => {
    const count = await SyncQueueRepository.getCount();
    setPendingCount(count);
  }, 2_000);
  return () => clearInterval(timer);
}, []);
```

---

## 9. Constants Reference

| Constant | Value | Location |
|----------|-------|----------|
| `MAX_ATTEMPTS` | `5` | `queueProcessor.ts` |
| `BASE_BACKOFF_SECONDS` | `2` | `queueProcessor.ts` |
| Ticker interval | `15 000 ms` | `syncEngine.ts` |
| `notifyQueued` debounce | `800 ms` | `syncEngine.ts` |
| `useSyncStatus` DB poll | `2 000 ms` | `useSyncStatus.ts` |
| MockAPI min latency | `300 ms` | `mockApi.ts` |
| MockAPI max latency | `1 200 ms` | `mockApi.ts` |
| MockAPI 500 error rate | `10%` | `mockApi.ts` |
