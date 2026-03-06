import { type SQLiteDatabase } from 'expo-sqlite';

interface Migration {
  version: number;
  description: string;
  up: (db: SQLiteDatabase) => Promise<void>;
}

const MIGRATIONS: Migration[] = [
  {
    version: 2,
    description: 'Add performance indexes on work_orders, audit_logs and sync_queue',
    up: async (db) => {
      await db.execAsync(`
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
      `);
    },
  },
];

export async function runMigrations(db: SQLiteDatabase): Promise<void> {
  const applied = await db.getAllAsync<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC',
  );
  const appliedVersions = new Set(applied.map((r) => r.version));

  for (const migration of MIGRATIONS) {
    if (appliedVersions.has(migration.version)) continue;

    await db.withTransactionAsync(async () => {
      await migration.up(db);
      await db.runAsync(
        'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [migration.version, new Date().toISOString()],
      );
    });

    if (__DEV__) {
      console.log(
        `[DB] Applied migration v${migration.version}: ${migration.description}`,
      );
    }
  }
}
