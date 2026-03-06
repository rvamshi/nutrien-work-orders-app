# Architecture

This document describes the end-to-end system design of WorkOrder Pro — an
offline-first React Native (Expo) application for field technicians.

---

## Table of Contents

1. [Design Principles](#1-design-principles)
2. [Layer Diagram](#2-layer-diagram)
3. [Startup Sequence](#3-startup-sequence)
4. [Data Flow — User Mutation](#4-data-flow--user-mutation)
5. [Data Flow — Sync Cycle](#5-data-flow--sync-cycle)
6. [Module Map](#6-module-map)
7. [State Management](#7-state-management)
8. [Security Model](#8-security-model)
9. [Error Boundaries](#9-error-boundaries)
10. [At-Scale Upgrade Path](#10-at-scale-upgrade-path)

---

## 1. Design Principles

| Principle | Implementation |
|-----------|----------------|
| **Offline-first** | SQLite is the single source of truth. The UI reads only from local DB — never directly from the network |
| **Optimistic UI** | All mutations are written locally and shown immediately; sync happens in the background |
| **Durable operations** | Every mutation is persisted to a sync queue in the same SQLite transaction as the data write |
| **No silent data loss** | 5 retry attempts with exponential back-off before a queue item is discarded |
| **Atomic mutations** | Work order write + audit log entry + queue insert happen inside one `withTransactionAsync` call |
| **Decoupled sync** | `SyncEngine` is framework-agnostic; the UI subscribes via `useSyncStatus` hook but never drives sync directly |

---

## 2. Layer Diagram

```
┌──────────────────────────────────────────────────────────────────┐
│                           UI Layer                               │
│                                                                  │
│  ┌─────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────┐  │
│  │  Login  │  │  Work Orders │  │    Detail /  │  │ Profile │  │
│  │ Screen  │  │  List + FAB  │  │  Create Form │  │  Screen │  │
│  └────┬────┘  └──────┬───────┘  └──────┬───────┘  └────┬────┘  │
│       │              │                 │                │       │
│  ┌────▼──────────────▼─────────────────▼────────────────▼────┐  │
│  │  Shared Components                                        │  │
│  │  OfflineBanner · WorkOrderCard · AuditLogList ·           │  │
│  │  ConflictModal · SyncBadge · ErrorBoundary                │  │
│  └────────────────────────────┬──────────────────────────────┘  │
└───────────────────────────────│──────────────────────────────────┘
                                │ hooks
┌───────────────────────────────▼──────────────────────────────────┐
│                         Hook Layer                               │
│  useWorkOrders  ·  useWorkOrder  ·  useAuditLogs                 │
│  useSyncStatus  ·  useAuth                                       │
└───────────────────────────────┬──────────────────────────────────┘
                                │
       ┌────────────────────────┼───────────────────────┐
       │                        │                       │
┌──────▼──────┐      ┌──────────▼─────────┐   ┌────────▼────────┐
│ AuthContext │      │  Repository Layer  │   │  SyncEngine     │
│             │      │                   │   │                 │
│ Session in  │      │ WorkOrderRepo      │   │ NetInfo watcher │
│ SecureStore │      │ AuditLogRepo       │   │ 15 s ticker     │
│             │      │ SyncQueueRepo      │   │ notifyQueued    │
└─────────────┘      └──────────┬─────────┘   │ triggerSync     │
                                │             └────────┬────────┘
                                │                      │
                    ┌───────────▼──────────────────────▼──────────┐
                    │         expo-sqlite (WAL mode, FK ON)        │
                    │                                              │
                    │  work_orders · audit_logs ·                  │
                    │  sync_queue · schema_migrations              │
                    └───────────────────────────┬─────────────────┘
                                                │
                    ┌───────────────────────────▼─────────────────┐
                    │              QueueProcessor                  │
                    │  single-flight · exponential back-off        │
                    │  CREATE / UPDATE / DELETE routing            │
                    └───────────────────────────┬─────────────────┘
                                                │
                    ┌───────────────────────────▼─────────────────┐
                    │     Mock API  (in-process, no server)        │
                    │  300–1200 ms latency · 10% random 500 errors │
                    └─────────────────────────────────────────────┘
```

---

## 3. Startup Sequence

```
App launches
    │
    ▼
RootLayout renders
    │
    ├─ AuthProvider mounts → calls restoreSession() from expo-secure-store
    │                        emits session or null
    │
    └─ AppContent useEffect fires
            │
            ├─ getDatabase()           ← opens workorder_pro.db (WAL + FK)
            │     │
            │     ├─ CREATE TABLE IF NOT EXISTS (idempotent)
            │     └─ runMigrations()   ← applies any pending versioned migrations
            │
            └─ syncEngine.start()
                  │
                  ├─ resetStaleInFlight()   ← clears any rows stuck as in_flight=1
                  ├─ _seedIfNeeded()        ← fetches from MockAPI, upserts into SQLite
                  ├─ NetInfo.addEventListener()   ← watches connectivity
                  └─ setInterval(15 s ticker)
```

On every network state change:

```
connectivity changes
    │
    ▼
_onNetChange(state)
    │
    ├─ _notify({ isOnline })
    │
    └─ if isOnline → _runSync()
              │
              ├─ pull: MockAPI.fetchAll() → WorkOrderRepository.applySyncedUpdate(each)
              └─ push: processQueue()
```

---

## 4. Data Flow — User Mutation

Example: technician taps **Save** on the edit form.

```
User taps Save
    │
    ▼
WorkOrderRepository.update(id, patch, actor)
    │
    └─ db.withTransactionAsync(async () => {
           │
           ├─ 1. UPDATE work_orders SET ...isDirty=1, updatedAt=now()
           │
           ├─ 2. INSERT INTO audit_logs
           │       (computeDiff(before, after) → changedFields JSON)
           │
           └─ 3. _enqueueSync(db, id, 'UPDATE', payload)
                     │
                     └─ deduplication check:
                           pending UPDATE exists?  → UPDATE payload in-place
                           pending CREATE exists?  → merge into CREATE payload
                           pending DELETE exists?  → replace with UPDATE
                           nothing pending?        → INSERT new sync_queue row
       })
    │
    ▼
EventBus.emit('WORK_ORDER_UPDATED', id)   ← or via syncEngine.notifyQueued()
    │
    ├─ useWorkOrders hook re-queries SQLite → list updates
    │
    └─ syncEngine.notifyQueued()
           │
           ├─ count = SyncQueueRepository.getCount()
           ├─ _notify({ pendingCount })   ← badge/banner updates
           │
           └─ if online && not syncing:
                 debounce 800 ms → _runSync()
```

---

## 5. Data Flow — Sync Cycle

```
_runSync() called
    │
    ├─ _notify({ isSyncing: true })
    │
    ├─ PULL ──────────────────────────────────────────────────────┐
    │   MockAPI.fetchAll()                                         │
    │       for each serverWorkOrder:                              │
    │           WorkOrderRepository.applySyncedUpdate(wo)          │
    │               │                                             │
    │               ├─ resolveConflict(local, serverUpdatedAt)     │
    │               │     LOCAL_WINS  → skip (local queue pushes)  │
    │               │     SERVER_WINS → UPDATE work_orders         │
    │               │                  + audit SYNC_APPLIED        │
    │               │     CONFLICT    → SET has_conflict=1         │
    │               │                  + audit CONFLICT_FLAGGED    │
    │               └─ uses raw db.getFirstAsync (not getById)     │
    │                   to avoid nested runSerialDbOp deadlock      │
    │                                                              │
    ├─ PUSH ──────────────────────────────────────────────────────┐
    │   processQueue()                                             │
    │       _processing = true   (single-flight guard)            │
    │       for each pending item (in_flight=0, retry due):       │
    │           markInFlight(item.id)                              │
    │           switch(item.operation):                            │
    │               CREATE → MockAPI.createWorkOrder(payload)      │
    │               UPDATE → MockAPI.updateWorkOrder(id, payload)  │
    │               DELETE → MockAPI.deleteWorkOrder(id)           │
    │           on success:                                        │
    │               WorkOrderRepository.markAsSynced(id, ts)       │
    │               SyncQueueRepository.remove(item.id)            │
    │           on 4xx (non-429):                                  │
    │               SyncQueueRepository.remove(item.id) (discard)  │
    │           on 5xx / network error:                            │
    │               calcNextRetryAt(n) = 2ˢ×2ⁿ ±20% jitter        │
    │               markFailed(item.id, message, nextRetryAt)      │
    │       _processing = false                                    │
    │                                                              │
    ├─ if _pendingReSync → _runSync() again
    │
    └─ _notify({ isSyncing: false, lastSyncAt: now(), pendingCount })
```

---

## 6. Module Map

```
app/
├── _layout.tsx          Root: providers, DB init, sync start, auth guard
├── login.tsx            Credential form, demo account quick-fill
├── create-order.tsx     Modal: new work order form
├── order-details.tsx    View/edit, conflict resolution, audit trail
└── (tabs)/
    ├── _layout.tsx      Tab bar with profile button
    ├── index.tsx        Work order list: filter, search, FAB
    └── profile.tsx      User info, logout

src/
├── models/
│   └── types.ts         WorkOrder, AuditLog, SyncQueueItem, Session, DemoUser

├── utils/
│   ├── uuid.ts          RFC-4122 v4 UUID (crypto + Math.random fallback)
│   ├── diff.ts          computeDiff(before, after) → string[]
│   ├── dateUtils.ts     now(), timeAgo(), formatDisplayDate()
│   ├── eventBus.ts      Typed in-memory event emitter
│   └── responsive.ts    Breakpoint helpers for NativeWind

├── db/
│   ├── schema.ts        CREATE TABLE + CREATE INDEX SQL constants
│   ├── migrations.ts    Versioned migration runner
│   └── database.ts      expo-sqlite singleton: WAL, FK, runSerialDbOp

├── auth/
│   ├── demoAccounts.ts  4 hardcoded DemoUser records
│   └── authService.ts   login / logout / restoreSession → expo-secure-store

├── api/
│   └── mockApi.ts       In-process mock REST: create/update/delete/fetchAll

├── repositories/
│   ├── workOrderRepository.ts   CRUD + enqueue + audit (transactional)
│   ├── auditLogRepository.ts    Paginated audit log queries
│   └── syncQueueRepository.ts   Queue management: pending, in-flight, failed

├── sync/
│   ├── conflictResolver.ts   Pure LWW decision function
│   ├── queueProcessor.ts     Single-flight processor, back-off, routing
│   └── syncEngine.ts         NetInfo watcher, ticker, pull/push, status

├── hooks/
│   ├── useWorkOrders.ts   useWorkOrders / useWorkOrder / useAuditLogs
│   └── useSyncStatus.ts   isOnline, isSyncing, pendingCount, triggerSync

├── context/
│   └── AuthContext.tsx    AuthProvider + useAuth()

└── components/
    ├── ErrorBoundary.tsx   React error boundary with retry button
    ├── OfflineBanner.tsx   Animated offline/syncing/pending indicator
    ├── WorkOrderCard.tsx   Card with dirty/new/conflict/deleted badges
    ├── AuditLogList.tsx    Paginated, pull-to-refresh audit trail
    └── ConflictModal.tsx   Binary conflict resolution prompt
```

---

## 7. State Management

WorkOrder Pro deliberately avoids a global state store (Zustand, Redux, MobX).
State lives in three natural layers:

| State | Location | Rationale |
|-------|----------|-----------|
| **Persisted data** | SQLite (expo-sqlite) | Source of truth; survives process kills |
| **Sync status** | `SyncEngine._status` + subscriber set | Push-based via `syncEngine.subscribe()`; only one node holds the value |
| **Auth session** | `AuthContext` (React Context) | Small, read-frequently, never mutated mid-session |
| **Local form state** | `useState` in screen components | Ephemeral UI state; not worth lifting |

Hooks (`useWorkOrders`, `useSyncStatus`) are thin bridges from SQLite/SyncEngine
to React re-renders. The `useSyncStatus` hook also runs a 2-second DB poll as a
fallback so the pending badge stays accurate even when a mutation happens without
triggering `notifyQueued`.

---

## 8. Security Model

| Concern | Implementation |
|---------|----------------|
| **Session token** | Stored in `expo-secure-store` → iOS Keychain / Android Keystore |
| **No plaintext credentials** | Passwords only used inside `authService.login()`; never stored |
| **Auth guard** | `AppContent` useEffect redirects unauthenticated users to `/login` before any protected screen renders |
| **No remote auth** | Demo-only; swap `DEMO_ACCOUNTS` with an OAuth2/SAML provider for production |
| **SQLite file** | Sandboxed to the app document directory; not accessible to other apps on non-rooted devices |

---

## 9. Error Boundaries

```
<ErrorBoundary>          ← catches any render-time JS error in the tree
  <AuthProvider>
    <ThemeProvider>
      <SafeAreaProvider>
        <AppContent>     ← navigation + screens
```

`ErrorBoundary` renders a full-screen error message with a **Try Again** button
that calls `resetErrorBoundary()` to force a re-render of the tree. Network
errors inside async event handlers are caught at the repository / queue-processor
level and do not reach the React tree.

---

## 10. At-Scale Upgrade Path

| Concern | Current (demo) | Production upgrade |
|---------|----------------|--------------------|
| **Polling** | 15 s ticker + 2–30 s hook backup polls | `expo-sqlite` `addUpdateListener` or WatermelonDB `observe()` for reactive subscriptions |
| **Queue throughput** | Sequential item-by-item | Batch PATCH endpoint; `expo-task-manager` for background processing |
| **Conflict detection** | Pull all records on each sync | Server-side change-log with `ETag` / `If-Modified-Since` cursor |
| **DB performance** | Single WAL SQLite file | WatermelonDB (JSI, off-UI-thread queries) |
| **Network layer** | In-process mock | Axios + interceptors, WebSocket push for instant invalidation |
| **Auth** | Local `DEMO_ACCOUNTS` | OAuth 2.0 PKCE via `expo-auth-session` |
| **Background sync** | Foreground only | `expo-task-manager` + `BackgroundFetch` |
| **Image uploads** | `images_pending` JSON column | Presigned S3/GCS upload URLs, chunked multipart |
