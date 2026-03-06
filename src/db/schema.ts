export const SQL_CREATE_MIGRATIONS_TABLE = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version   INTEGER PRIMARY KEY NOT NULL,
    applied_at TEXT    NOT NULL
  );
`;

export const SQL_CREATE_WORK_ORDERS_TABLE = `
  CREATE TABLE IF NOT EXISTS work_orders (
    id                TEXT    PRIMARY KEY NOT NULL,
    title             TEXT    NOT NULL DEFAULT '',
    description       TEXT    NOT NULL DEFAULT '',
    notes             TEXT    NOT NULL DEFAULT '',
    status            TEXT    NOT NULL DEFAULT 'PENDING',
    assigned_to       TEXT    NOT NULL DEFAULT '',
    location          TEXT    NOT NULL DEFAULT '',
    priority          TEXT    NOT NULL DEFAULT 'MEDIUM',
    created_at        TEXT    NOT NULL,
    updated_at        TEXT    NOT NULL,
    server_updated_at TEXT,
    last_synced_at    TEXT,
    is_persisted      INTEGER NOT NULL DEFAULT 0,
    is_dirty          INTEGER NOT NULL DEFAULT 1,
    is_deleted        INTEGER NOT NULL DEFAULT 0,
    has_conflict      INTEGER NOT NULL DEFAULT 0,
    images_pending    TEXT    NOT NULL DEFAULT '[]'
  );
`;

export const SQL_CREATE_AUDIT_LOGS_TABLE = `
  CREATE TABLE IF NOT EXISTS audit_logs (
    id               TEXT    PRIMARY KEY NOT NULL,
    work_order_id    TEXT    NOT NULL,
    actor_user_id    TEXT    NOT NULL,
    actor_username   TEXT    NOT NULL,
    action_type      TEXT    NOT NULL,
    changed_fields   TEXT    NOT NULL DEFAULT '[]',
    before_snapshot  TEXT,
    after_snapshot   TEXT,
    created_at       TEXT    NOT NULL,
    server_created_at TEXT,
    is_persisted     INTEGER NOT NULL DEFAULT 0,
    is_dirty         INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (work_order_id) REFERENCES work_orders (id)
  );
`;

export const SQL_CREATE_SYNC_QUEUE_TABLE = `
  CREATE TABLE IF NOT EXISTS sync_queue (
    id            TEXT    PRIMARY KEY NOT NULL,
    entity_type   TEXT    NOT NULL,
    entity_id     TEXT    NOT NULL,
    operation     TEXT    NOT NULL,
    payload       TEXT    NOT NULL DEFAULT '{}',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    next_retry_at TEXT    NOT NULL,
    last_error    TEXT,
    in_flight     INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT    NOT NULL
  );
`;

export const SQL_CREATE_INDEXES = `
  CREATE INDEX IF NOT EXISTS idx_wo_listing
    ON work_orders (is_deleted, updated_at);
  CREATE INDEX IF NOT EXISTS idx_wo_status
    ON work_orders (is_deleted, status, updated_at);
  CREATE INDEX IF NOT EXISTS idx_wo_dirty
    ON work_orders (is_deleted, is_dirty);
  CREATE INDEX IF NOT EXISTS idx_wo_conflict
    ON work_orders (is_deleted, has_conflict);
  CREATE INDEX IF NOT EXISTS idx_audit_wo
    ON audit_logs (work_order_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_syncq_entity
    ON sync_queue (entity_id, in_flight);
`;
