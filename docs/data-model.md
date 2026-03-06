# Data Model

This document covers the SQLite schema, TypeScript interfaces, indexes, and
migration system used by WorkOrder Pro.

---

## Table of Contents

1. [Database Bootstrap](#1-database-bootstrap)
2. [Tables](#2-tables)
   - [schema_migrations](#schema_migrations)
   - [work_orders](#work_orders)
   - [audit_logs](#audit_logs)
   - [sync_queue](#sync_queue)
3. [Indexes](#3-indexes)
4. [TypeScript Interfaces](#4-typescript-interfaces)
5. [Migration System](#5-migration-system)
6. [Column Naming Convention](#6-column-naming-convention)
7. [Soft Deletes](#7-soft-deletes)
8. [Image Queue](#8-image-queue)

---

## 1. Database Bootstrap

File: `src/db/database.ts`

The database is opened once per app session as a singleton. The init sequence:

```
openDatabaseAsync('workorder_pro.db')
    ├─ PRAGMA journal_mode = WAL;       ← write-ahead logging for concurrent reads
    ├─ PRAGMA foreign_keys = ON;        ← enforce FK constraints
    ├─ CREATE TABLE IF NOT EXISTS …     ← idempotent schema creation (x4 tables)
    ├─ CREATE INDEX IF NOT EXISTS …     ← idempotent index creation (x6 indexes)
    └─ runMigrations(db)                ← apply any pending versioned migrations
```

### Android race guard — `runSerialDbOp`

expo-sqlite on Android can release prepared-statement handles if two async
operations race on the same connection. All repository methods wrap their
operations in `runSerialDbOp`:

```typescript
export function runSerialDbOp<T>(op: () => Promise<T>): Promise<T> {
  const next = _opQueue.then(op, op);
  _opQueue = next.then(() => undefined, () => undefined);
  return next;
}
```

This chains every database operation through a single promise so they execute
serially, eliminating the race without requiring a native thread lock.

**Exception:** `applySyncedUpdate` in `WorkOrderRepository` uses raw
`db.getFirstAsync` directly (not `this.getById()`) to avoid a nested
`runSerialDbOp` deadlock.

---

## 2. Tables

### `schema_migrations`

Tracks which migration versions have been applied.

| Column | Type | Description |
|--------|------|-------------|
| `version` | `INTEGER PK` | Migration version number (1, 2, 3 …) |
| `applied_at` | `TEXT` | ISO-8601 timestamp of when the migration ran |

---

### `work_orders`

Core entity table. Every row is a complete work order snapshot.

| Column | Type | Default | Description |
|--------|------|---------|-------------|
| `id` | `TEXT PK` | — | RFC-4122 UUID v4, generated client-side |
| `title` | `TEXT` | `''` | Short summary of the job |
| `description` | `TEXT` | `''` | Full description / instructions |
| `notes` | `TEXT` | `''` | Free-form technician notes |
| `status` | `TEXT` | `'PENDING'` | `PENDING \| IN_PROGRESS \| COMPLETED \| CANCELLED` |
| `assigned_to` | `TEXT` | `''` | Username of the assigned technician |
| `location` | `TEXT` | `''` | Site / address string |
| `priority` | `TEXT` | `'MEDIUM'` | `LOW \| MEDIUM \| HIGH` |
| `created_at` | `TEXT` | — | ISO-8601, set on row creation |
| `updated_at` | `TEXT` | — | ISO-8601, updated on every local mutation |
| `server_updated_at` | `TEXT` | `NULL` | Last `serverUpdatedAt` received from API |
| `last_synced_at` | `TEXT` | `NULL` | Timestamp of last successful sync |
| `is_persisted` | `INTEGER` | `0` | `1` = row exists on the server |
| `is_dirty` | `INTEGER` | `1` | `1` = local changes not yet synced |
| `is_deleted` | `INTEGER` | `0` | `1` = soft-deleted (not shown in list) |
| `has_conflict` | `INTEGER` | `0` | `1` = LWW timestamp tie; needs manual resolution |
| `images_pending` | `TEXT` | `'[]'` | JSON `string[]` of local image file paths awaiting upload |

**Status lifecycle:**

```
PENDING → IN_PROGRESS → COMPLETED
        ↘             ↗
          CANCELLED
```

**Sync state matrix:**

| `is_persisted` | `is_dirty` | Meaning |
|---------------|------------|---------|
| 0 | 1 | New local row, not yet sent to server |
| 1 | 0 | Fully synced |
| 1 | 1 | Local edits pending push to server |
| 0 | 0 | Impossible in normal flow |

---

### `audit_logs`

Append-only log of every change to a work order.

| Column | Type | Default | Description |
|--------|------|---------|-------------|
| `id` | `TEXT PK` | — | RFC-4122 UUID v4 |
| `work_order_id` | `TEXT FK` | — | References `work_orders(id)` |
| `actor_user_id` | `TEXT` | — | User ID of the actor (`'server'` for sync events) |
| `actor_username` | `TEXT` | — | Display name of the actor |
| `action_type` | `TEXT` | — | See action types below |
| `changed_fields` | `TEXT` | `'[]'` | JSON `string[]` — field names that changed |
| `before_snapshot` | `TEXT` | `NULL` | JSON snapshot of the row before the change |
| `after_snapshot` | `TEXT` | `NULL` | JSON snapshot of the row after the change |
| `created_at` | `TEXT` | — | ISO-8601 timestamp |
| `server_created_at` | `TEXT` | `NULL` | Set after audit log is synced |
| `is_persisted` | `INTEGER` | `0` | `1` = audit log exists on server |
| `is_dirty` | `INTEGER` | `1` | `1` = not yet synced |

**`action_type` values:**

| Value | Trigger |
|-------|---------|
| `CREATE` | New work order created locally |
| `UPDATE` | Any field edited locally |
| `STATUS_CHANGE` | `status` field specifically changed |
| `NOTE_ADD` | `notes` field updated |
| `DELETE` | Work order soft-deleted |
| `SYNC_APPLIED` | Server version applied via LWW |
| `CONFLICT_FLAGGED` | LWW timestamp tie detected |
| `MERGE_RESOLVED` | User resolved a conflict via ConflictModal |

Every audit entry is written **inside the same `withTransactionAsync`** as the
work order mutation, guaranteeing they are always consistent.

---

### `sync_queue`

Durable outbox for operations waiting to be pushed to the server.

| Column | Type | Default | Description |
|--------|------|---------|-------------|
| `id` | `TEXT PK` | — | RFC-4122 UUID v4 |
| `entity_type` | `TEXT` | — | Currently always `'WORK_ORDER'` |
| `entity_id` | `TEXT` | — | Work order ID the operation targets |
| `operation` | `TEXT` | — | `CREATE \| UPDATE \| DELETE` |
| `payload` | `TEXT` | `'{}'` | JSON body to send to the API |
| `attempt_count` | `INTEGER` | `0` | Number of times this item has been attempted |
| `next_retry_at` | `TEXT` | — | ISO-8601; item is skipped until this time passes |
| `last_error` | `TEXT` | `NULL` | Error message from the last failure |
| `in_flight` | `INTEGER` | `0` | `1` = currently being sent; cleared on app restart |
| `created_at` | `TEXT` | — | ISO-8601 |

**Queue item lifecycle:**

```
INSERT (in_flight=0, attempt_count=0)
    │
    ▼
markInFlight()  →  in_flight=1
    │
    ├─ success → remove(id)
    │
    └─ failure → markFailed(id, error, nextRetryAt)
                     in_flight=0, attempt_count++, next_retry_at=future
                     (retry up to MAX_ATTEMPTS=5 times)
```

Stale `in_flight=1` rows (app killed mid-request) are reset to `in_flight=0`
via `resetStaleInFlight()` on every app launch.

---

## 3. Indexes

Six composite indexes are created in `SQL_CREATE_INDEXES` (schema.ts):

| Index | Columns | Purpose |
|-------|---------|---------|
| `idx_wo_listing` | `work_orders(is_deleted, updated_at)` | Default list query sort |
| `idx_wo_status` | `work_orders(is_deleted, status, updated_at)` | Status filter |
| `idx_wo_dirty` | `work_orders(is_deleted, is_dirty)` | Dirty-only queries |
| `idx_wo_conflict` | `work_orders(is_deleted, has_conflict)` | Conflict badge queries |
| `idx_audit_wo` | `audit_logs(work_order_id, created_at)` | Paginated audit log |
| `idx_syncq_entity` | `sync_queue(entity_id, in_flight)` | Queue deduplication lookup |

---

## 4. TypeScript Interfaces

File: `src/models/types.ts`

### `WorkOrder`

```typescript
interface WorkOrder {
  id: string;
  title: string;
  description: string;
  notes: string;
  status: WorkOrderStatus;        // 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
  assignedTo: string;
  location: string;
  priority: WorkOrderPriority;    // 'LOW' | 'MEDIUM' | 'HIGH'
  createdAt: string;              // ISO-8601
  updatedAt: string;              // ISO-8601
  serverUpdatedAt: string | null; // ISO-8601 from last server response
  lastSyncedAt: string | null;    // ISO-8601
  isPersisted: number;            // 0 or 1
  isDirty: number;                // 0 or 1
  isDeleted: number;              // 0 or 1
  hasConflict: number;            // 0 or 1
  imagesPending: string;          // JSON-encoded string[]
}
```

> All timestamp fields are ISO-8601 strings (UTC). The app never uses `Date`
> objects in stored state — only in display formatting via `dateUtils.ts`.

### `AuditLog`

```typescript
interface AuditLog {
  id: string;
  workOrderId: string;
  actorUserId: string;
  actorUsername: string;
  actionType: AuditActionType;
  changedFields: string;          // JSON string[]
  before: string | null;          // JSON WorkOrder snapshot
  after: string | null;           // JSON WorkOrder snapshot
  createdAt: string;
  serverCreatedAt: string | null;
  isPersisted: number;
  isDirty: number;
}
```

### `SyncQueueItem`

```typescript
interface SyncQueueItem {
  id: string;
  entityType: 'WORK_ORDER';
  entityId: string;
  operation: SyncOperation;       // 'CREATE' | 'UPDATE' | 'DELETE'
  payload: string;                // JSON body
  attemptCount: number;
  nextRetryAt: string;            // ISO-8601
  lastError: string | null;
  inFlight: number;               // 0 or 1
  createdAt: string;
}
```

### `Session`

```typescript
interface Session {
  userId: string;
  username: string;
  displayName: string;
  role: UserRole;                 // 'Technician' | 'Supervisor' | 'Admin'
  loggedInAt: string;
}
```

---

## 5. Migration System

File: `src/db/migrations.ts`

### How it works

1. On app launch, `runMigrations(db)` reads the max version from
   `schema_migrations`.
2. It iterates through the `MIGRATIONS` array in order, skipping versions
   already applied.
3. Each migration runs its `up(db)` function inside `db.withTransactionAsync`.
4. If `up()` throws, the transaction rolls back and the version is **not**
   recorded — the migration will be retried on the next launch.
5. On success, the version number is inserted into `schema_migrations`.

### Current migrations

| Version | Description |
|---------|-------------|
| 1 | *(baseline — tables are created in schema.ts before migrations run)* |
| 2 | Add 6 composite indexes for query performance |

### Adding a new migration

```typescript
// src/db/migrations.ts
const MIGRATIONS: Migration[] = [
  { version: 2, description: 'Add indexes', up: async (db) => { ... } },

  // Add here — version must be strictly greater than the previous entry
  {
    version: 3,
    description: 'Add estimated_hours column',
    up: async (db) => {
      await db.execAsync(
        'ALTER TABLE work_orders ADD COLUMN estimated_hours REAL DEFAULT 0;'
      );
    },
  },
];
```

**Rules:**
- Versions must be sequential integers.
- Prefer **additive** changes (`ADD COLUMN … DEFAULT`) — safe and non-destructive.
- **Destructive changes** (rename/drop column, change type) require a
  data-copy migration: create new table → copy rows → drop old table → rename.
- Never edit or reorder an existing migration — always add a new one.

---

## 6. Column Naming Convention

SQLite columns use `snake_case`. TypeScript interfaces use `camelCase`.
The `mapRow` helper function in each repository converts between them:

```typescript
// In WorkOrderRepository
function mapRow(row: Record<string, unknown>): WorkOrder {
  return {
    id:              row.id as string,
    title:           row.title as string,
    isPersisted:     row.is_persisted as number,
    isDirty:         row.is_dirty as number,
    serverUpdatedAt: row.server_updated_at as string | null,
    // ...
  };
}
```

No ORM magic — the mapping is explicit and easy to audit.

---

## 7. Soft Deletes

Work orders are never hard-deleted from SQLite. `WorkOrderRepository.delete()`
sets `is_deleted = 1` and enqueues a `DELETE` operation. The list query
filters with `WHERE is_deleted = 0`.

Benefits:
- Audit log remains intact even after deletion.
- The queue can push the delete to the server without losing the row.
- Recovery is trivial — flip `is_deleted` back to 0.

---

## 8. Image Queue

The `images_pending` column stores a JSON array of local file paths for images
that have been captured on-device but not yet uploaded to the server:

```json
["/var/mobile/Containers/.../photo_1.jpg", "/var/mobile/Containers/.../photo_2.jpg"]
```

**`queueImage(id, localPath)`** — appends a path to the array (inside
`runSerialDbOp` to prevent Android race).

**`clearImageFromQueue(id, localPath)`** — removes a single path after the
server confirms the upload.

During sync, the `payload` sent to the API includes the `images_pending` list.
The server uploads each image to object storage and returns permanent URLs.
The client calls `clearImageFromQueue` per URL once the server ACKs.

This keeps the image queue durable across app restarts with no additional table.
