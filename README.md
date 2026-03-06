# WorkOrder Pro — Offline-First Field Management

A React Native (Expo) application for technicians working in remote areas with
zero or intermittent cellular connectivity. The app creates, edits, and
completes jobs entirely offline, with seamless synchronisation to a mock API
when connectivity is restored.

---

## Demo

### 📱 Screenshots

| Login | Work Orders | User Profile |
|-------|-------------|--------------|
| ![Login](assets/images/screenshots/login.png) | ![Work Orders](assets/images/screenshots/work-orders.png) | ![User Profile](assets/images/screenshots/user-profile.PNG) |

| Order Details (Edit) | Order Details (Offline) | Work Order (Offline) | Work Order (Sync) |
|----------------------|------------------------|----------------------|-------------------|
| ![Order Details Edit](assets/images/screenshots/order-details-edit.png) | ![Order Details Offline Edited](assets/images/screenshots/order-details-offline-edited.PNG) | ![Work Order Offline](assets/images/screenshots/work-order-offline.PNG) | ![Work Order Offline Sync](assets/images/screenshots/work-order-offline-sync.PNG) |

> Screenshots taken on iOS simulator (dark mode).

### 🎥 Demo Video

<video src="https://github.com/user-attachments/assets/6bb9f108-30c1-49fe-a643-f26ca4f67c4c" controls width="320"></video>


---

## Documentation

| Document | Description |
|----------|-------------|
| [Architecture](docs/architecture.md) | System design, layer diagram, startup sequence, EventBus flow |
| [Data Model](docs/data-model.md) | SQLite schema, TypeScript interfaces, migration system |
| [Sync Engine](docs/sync-engine.md) | SyncEngine lifecycle, queue processor, conflict resolution |
| [Testing](docs/testing.md) | Test suite, running tests, coverage, adding new tests |
| [Contributing](docs/contributing.md) | Dev workflow, code conventions, IDE setup |

---

## Prerequisites

| Requirement | Minimum Version | Notes |
|-------------|-----------------|-------|
| **Node.js** | 18.x (LTS) | v22.x recommended; tested on v22.11.0 |
| **npm** | 10.x | Bundled with Node 20+; npm 9.x also works |
| **Expo CLI** | 0.22.x | Installed globally or via `npx` |
| **Expo Go** (device) | SDK 54 compatible | iOS 16+ / Android 10+ |
| **iOS Simulator** | Xcode 15+ | macOS only; optional |
| **Android Emulator** | Android SDK 33+ | Via Android Studio; optional |

> **No native linking required.** The project uses Expo Managed Workflow — no
> `pod install`, no Xcode project, no Android Gradle changes needed.

## Local Setup

### 1 — Clone the repository

```bash
git clone https://github.com/rvamshi/nutrien-work-orders.git
cd nutrien-work-orders
```

### 2 — Install dependencies

```bash
npm install
```

> This installs all dependencies listed in `package.json` including Expo SDK 54,
> React 19, React Native 0.81.4, NativeWind 4, expo-sqlite, and all dev tools.

### 3 — Verify TypeScript

```bash
npx tsc --noEmit
```

Expected output: no errors.

### 4 — Run the test suite

```bash
npm test
```

Expected output: all suites pass. See [Testing](docs/testing.md) for details.

### 5 — Start the development server

```bash
npm start
# or with tunnel (for physical device on a different network)
npm start -- --tunnel
```

The Metro bundler starts and prints a QR code.

### 6 — Open on device / simulator

| Platform | Command |
|----------|---------|
| Physical device | Scan QR with **Expo Go** |
| iOS Simulator | Press `i` in the terminal |
| Android Emulator | Press `a` in the terminal |
| Web (limited) | Press `w` in the terminal |

### 7 — Log in

Use any demo account (credentials are pre-filled on the login screen):

| Username | Password | Role |
|----------|----------|------|
| `john.smith` | `pass123` | Technician |
| `sarah.johnson` | `pass123` | Supervisor |
| `mike.davis` | `pass123` | Technician |
| `admin` | `admin123` | Admin |

> All accounts work fully offline. The mock API runs **in-process** — no
> separate server is needed.

### Environment notes

- **No `.env` file required.** There are no external API keys or environment
  variables. The mock API is embedded in the app bundle.
- **SQLite database** is created automatically on first launch at
  `workorder_pro.db` inside the app's sandboxed document directory.
- **Seed data** (4 work orders) is loaded from the mock API on cold start and
  upserted into SQLite. If the app starts offline the list is empty until
  connectivity is restored and a sync completes.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                          UI Layer                           │
│  Login │ Work Orders List │ Detail │ Create │ Profile │ Sync │
└──────────────────────────┬──────────────────────────────────┘
                           │ hooks
┌──────────────────────────▼──────────────────────────────────┐
│                    Repository Layer                         │
│  WorkOrderRepository  │  AuditLogRepository  │  SyncQueue   │
│  • CRUD + audit log + enqueue — all in ONE transaction      │
└──────────────────────────┬──────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────┐
│              SQLite (expo-sqlite, WAL mode)                  │
│   work_orders │ audit_logs │ sync_queue │ schema_migrations  │
└──────────────────────────┬──────────────────────────────────┘
                           │                     ↑
┌──────────────────────────▼──────────────────────────────────┐
│                      Sync Engine                            │
│  NetInfo watcher → pull remote → push queue (single-flight) │
│  QueueProcessor: exponential back-off, 5 max attempts       │
│  ConflictResolver: Last-Write-Wins by timestamp             │
└──────────────────────────┬──────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────┐
│               Mock API  (in-process, no server)              │
│  GET / POST / PATCH / DELETE /work-orders                   │
│  300–1200 ms latency · 10% random 500 errors                 │
└─────────────────────────────────────────────────────────────┘
```

---

## File Tree

```
workorder-pro/
├── app/
│   ├── _layout.tsx             — Root: AuthProvider, DB init, sync start, nav guard
│   ├── login.tsx               — Login screen with quick-fill demo accounts
│   ├── create-order.tsx        — Create work order (modal)
│   ├── order-details.tsx       — View/edit + audit log + conflict resolution
│   └── (tabs)/
│       ├── _layout.tsx         — Tab navigator with profile header button
│       ├── index.tsx           — Work orders list (filter, search, FAB)
│       └── profile.tsx         — User profile + logout
├── src/
│   ├── models/types.ts         — All TypeScript interfaces
│   ├── utils/
│   │   ├── uuid.ts             — RFC-4122 UUID v4
│   │   ├── diff.ts             — computeDiff(before, after)
│   │   └── dateUtils.ts        — now(), timeAgo(), formatDisplayDate()
│   ├── db/
│   │   ├── schema.ts           — CREATE TABLE statements
│   │   ├── migrations.ts       — Incremental migration runner
│   │   └── database.ts         — expo-sqlite singleton (WAL, FK)
│   ├── auth/
│   │   ├── demoAccounts.ts     — 4 hardcoded demo users
│   │   └── authService.ts      — login/logout/restoreSession → SecureStore
│   ├── api/mockApi.ts          — In-process mock REST API
│   ├── repositories/
│   │   ├── workOrderRepository.ts  — CRUD + enqueue + audit (transactional)
│   │   ├── auditLogRepository.ts   — Audit log queries
│   │   └── syncQueueRepository.ts  — Queue management
│   ├── sync/
│   │   ├── conflictResolver.ts     — LWW decision logic
│   │   ├── queueProcessor.ts       — Single-flight + exponential back-off
│   │   └── syncEngine.ts           — NetInfo + pull/push cycle + status emitter
│   ├── hooks/
│   │   ├── useWorkOrders.ts        — useWorkOrders / useWorkOrder / useAuditLogs
│   │   └── useSyncStatus.ts        — isOnline, isSyncing, pendingCount, triggerSync
│   ├── context/AuthContext.tsx     — AuthProvider + useAuth()
│   └── components/
│       ├── OfflineBanner.tsx        — Offline/syncing/pending banner
│       ├── WorkOrderCard.tsx        — Card with dirty/new/conflict badges
│       ├── AuditLogList.tsx         — Paginated audit trail
│       └── ConflictModal.tsx        — Binary conflict resolution prompt
```

---

## 1. How duplicate submissions are prevented

**Multiple taps on a submit button while sync is running cannot create
duplicate queue entries or duplicate server writes.**

### A — Single-flight queue processor
`processQueue()` sets a module-level `_processing = true` flag at entry and
clears it in `finally`. Any re-entrant call returns immediately.

### B — Deduplication in `_enqueueSync()`
Before inserting a new row in `sync_queue`, the helper checks for an existing
pending (non-in-flight) row for the same `entity_id + operation`:

| Incoming op | Existing in queue       | Result                          |
|-------------|-------------------------|---------------------------------|
| CREATE      | pending CREATE          | Update payload only (merge)     |
| UPDATE      | pending CREATE          | Update CREATE payload (merge)   |
| UPDATE      | pending UPDATE          | Update payload only (merge)     |
| DELETE      | any (not in-flight)     | Cancel all, insert DELETE       |

10 rapid taps on "Save" collapse into a single queue item. Zero duplicates.

### C — `in_flight` flag
`markInFlight()` sets `in_flight = 1` before the API call. `getPending()` only
returns rows where `in_flight = 0`. Stale in-flight flags are cleared on
app launch via `resetStaleInFlight()`.

---

## 2. Architecture changes for thousands of updates per minute

| Concern | Current | At Scale |
|---------|---------|----------|
| Polling | 15 s ticker + 30–60 s hook backup polls | SQLite `addUpdateListener` or WatermelonDB `observe()` |
| Queue throughput | Sequential item-by-item | Batch PATCH endpoint; background task (Expo Task Manager) |
| Conflict detection | Pull all records | Server-side change-log, ETag / `If-Modified-Since` |
| DB performance | Single SQLite file | WatermelonDB (JSI, off-UI-thread queries) |
| Network | In-process mock | Axios + retry, WebSocket push for instant invalidation |
| Background sync | In-foreground only | `expo-task-manager` for true background processing |

---

## 3. Schema migrations

1. `schema_migrations` table tracks applied version numbers.
2. `runMigrations(db)` runs once inside `getDatabase()` at app launch.
3. Each migration `{ version, description, up(db) }` runs in a `withTransactionAsync` — failure rolls back; version is not recorded; retried on next launch.
4. Additive changes (`ALTER TABLE … ADD COLUMN DEFAULT`) are safe and non-destructive.
5. Destructive changes require a data-copy migration: create new table → copy → drop old.

**Adding a migration:**
```typescript
// src/db/migrations.ts
{ version: 2, description: 'Add estimated_hours', up: async (db) => {
    await db.execAsync(
      'ALTER TABLE work_orders ADD COLUMN estimated_hours REAL DEFAULT 0;'
    );
}}
```

---

## 4. Why expo-sqlite?

| Criterion | expo-sqlite | WatermelonDB | AsyncStorage |
|-----------|-------------|--------------|--------------|
| Relational SQL | Yes | Yes (built on SQLite) | No |
| Transactions | `withTransactionAsync` | Yes | No |
| WAL mode | One PRAGMA | Yes | N/A |
| Migrations | Manual but simple | Built-in | N/A |
| Setup (Expo managed) | **Zero native linking** | Needs `pod-install` | Zero |
| Bundle size | Small | ~1 MB | Tiny |
| Reactive | v15 `addUpdateListener` | Fully reactive observe() | No |

**Decision:** `expo-sqlite` provides full relational semantics with zero native
setup in Expo managed workflow, and `withTransactionAsync` maps directly to the
atomicity requirement (work order + audit log + queue item in one commit).

WatermelonDB is the right next step once reactive subscriptions replace the
polling loop or if query performance on large datasets becomes a bottleneck.

---

## 5. Conflict resolution

### Last-Write-Wins (LWW) matrix

```
local.isDirty = 0                        →  SERVER_WINS  (apply quietly)
local.isDirty = 1 + local > server time  →  LOCAL_WINS   (skip; queue will push)
local.isDirty = 1 + local < server time  →  SERVER_WINS  (apply server version)
local.isDirty = 1 + local = server time  →  CONFLICT     (flag; needs manual pick)
```

### What the user sees

- **Auto-resolved (LWW):** A `SYNC_APPLIED` audit entry is written; no UI interruption.
- **True conflict (timestamp tie):**
  - Work order card shows a red **⚠ CONFLICT** badge.
  - Detail screen shows an orange banner — tap to open the resolution modal.
  - **Keep My Local Changes:** re-queues local for upload, writes `MERGE_RESOLVED`.
  - **Accept Server Version:** clears dirty flag, writes `MERGE_RESOLVED`.
  - **Decide Later:** dismisses modal; badge stays until resolved.

---

## 6. Audit logs — atomicity

Every mutation in `WorkOrderRepository` wraps three writes in one transaction:

```typescript
await db.withTransactionAsync(async () => {
  await db.runAsync(`UPDATE work_orders ...`);   // 1. Mutate
  await db.runAsync(`INSERT INTO audit_logs ...`); // 2. Audit (same TX)
  await _enqueueSync(db, id, 'UPDATE', payload);   // 3. Queue (same TX)
});
```

A crash at any point rolls back all three writes. On the next launch the DB
is consistent — either all rows exist, or none do.

**Audit fields captured:**
- `actionType` — CREATE | UPDATE | STATUS_CHANGE | NOTE_ADD | DELETE | SYNC_APPLIED | CONFLICT_FLAGGED | MERGE_RESOLVED
- `actorUserId` / `actorUsername` — from session (or `'server'` for remote)
- `changedFields` — JSON array via `computeDiff(before, after)`
- `before` / `after` — JSON snapshots

Audit logs are local-only by default. They can be synced via the same queue
mechanism using `entity_type = 'AUDIT_LOG'` as a future extension.

---

## 7. How to run

See [Prerequisites & Local Setup](#prerequisites) at the top of this file for
the full step-by-step guide.

### Quick reference

```bash
npm install          # install dependencies
npx tsc --noEmit     # verify TypeScript
npm test             # run test suite
npm start            # start Metro bundler
```

### Mock server
The mock API (`src/api/mockApi.ts`) runs **in-process** — no separate server is
needed. It holds an in-memory store seeded with 4 work orders and simulates
300–1200 ms latency plus 10% random 500 errors.

On cold start the app fetches seed data from the mock API and upserts it into
SQLite (idempotent). If offline on first launch, the list is empty until
connectivity is restored.

---

## 8. Demo accounts

| Username | Password | Role |
|----------|----------|------|
| `john.smith` | `pass123` | Technician |
| `sarah.johnson` | `pass123` | Supervisor |
| `mike.davis` | `pass123` | Technician |
| `admin` | `admin123` | Admin |

All accounts work fully offline. Tap any account card on the Login screen to
auto-fill credentials.

---

## Bonus: Offline image capture queue

`WorkOrderRepository.queueImage(id, localPath)` appends a local file path to
the `images_pending` JSON column on a work order row. The payload sent to the
server during sync includes this list. The server uploads each image to object
storage (S3 / GCS) and returns permanent URLs. The client then calls
`clearImageFromQueue(id, localPath)` per uploaded image after server ACK.

This keeps the image queue durable across app restarts (stored in SQLite) with
no additional table required for a demo scenario.

---

## Key design decisions

| Requirement | Implementation |
|-------------|----------------|
| Offline-first | SQLite is source of truth; UI reads only from local DB |
| No AsyncStorage for data | expo-sqlite for work orders / audit / queue |
| Client UUIDs | RFC-4122 v4 in `uuid.ts` — no native crypto needed |
| Duplicate prevention | Single-flight flag + `_enqueueSync` deduplication |
| Exponential back-off | `calcNextRetryAt(n)` — base 2s doubles, ±20% jitter |
| Atomic mutations | `db.withTransactionAsync` wraps every mutation |
| Conflict resolution | LWW by `updatedAt` vs `serverUpdatedAt`; ties → manual |
| Audit atomicity | Written inside same `withTransactionAsync` as mutation |
| Session security | `expo-secure-store` (iOS Keychain / Android Keystore) |
| Connectivity | `@react-native-community/netinfo` subscription |
