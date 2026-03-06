import { getDatabase } from '../db/database';
import { type SyncQueueItem } from '../models/types';

function mapRow(row: Record<string, any>): SyncQueueItem {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    operation: row.operation,
    payload: row.payload,
    attemptCount: row.attempt_count,
    nextRetryAt: row.next_retry_at,
    lastError: row.last_error ?? null,
    inFlight: row.in_flight,
    createdAt: row.created_at,
  };
}

export const SyncQueueRepository = {
  async getPending(): Promise<SyncQueueItem[]> {
    const db = await getDatabase();
    const ts = new Date().toISOString();
    const rows = await db.getAllAsync<Record<string, any>>(
      `SELECT * FROM sync_queue
       WHERE in_flight = 0 AND next_retry_at <= ?
       ORDER BY created_at ASC`,
      [ts],
    );
    return rows.map(mapRow);
  },

  async markInFlight(id: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(`UPDATE sync_queue SET in_flight = 1 WHERE id = ?`, [id]);
  },

  async markFailed(id: string, error: string, nextRetryAt: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `UPDATE sync_queue SET
         in_flight = 0,
         attempt_count = attempt_count + 1,
         last_error = ?,
         next_retry_at = ?
       WHERE id = ?`,
      [error, nextRetryAt, id],
    );
  },

  async remove(id: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, [id]);
  },

  async getCount(): Promise<number> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ count: number }>(
      `SELECT COUNT(*) as count FROM sync_queue WHERE in_flight = 0`,
    );
    return row?.count ?? 0;
  },

  async resetStaleInFlight(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(`UPDATE sync_queue SET in_flight = 0 WHERE in_flight = 1`);
  },

  async getAll(): Promise<SyncQueueItem[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<Record<string, any>>(
      `SELECT * FROM sync_queue ORDER BY created_at ASC`,
    );
    return rows.map(mapRow);
  },
};
