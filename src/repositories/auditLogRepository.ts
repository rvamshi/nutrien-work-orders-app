import { getDatabase } from '../db/database';
import { type AuditLog } from '../models/types';

function mapRow(row: Record<string, any>): AuditLog {
  return {
    id: row.id,
    workOrderId: row.work_order_id,
    actorUserId: row.actor_user_id,
    actorUsername: row.actor_username,
    actionType: row.action_type,
    changedFields: row.changed_fields,
    before: row.before_snapshot ?? null,
    after: row.after_snapshot ?? null,
    createdAt: row.created_at,
    serverCreatedAt: row.server_created_at ?? null,
    isPersisted: row.is_persisted,
    isDirty: row.is_dirty,
  };
}

export const AuditLogRepository = {
  // SYNC_APPLIED excluded — fires on every poll and is noise for audit viewers.
  async getByWorkOrderId(workOrderId: string, limit = 50): Promise<AuditLog[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<Record<string, any>>(
      `SELECT * FROM audit_logs
       WHERE work_order_id = ?
         AND action_type != 'SYNC_APPLIED'
       ORDER BY created_at DESC
       LIMIT ?`,
      [workOrderId, limit],
    );
    return rows.map(mapRow);
  },

  async getAll(limit = 200): Promise<AuditLog[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<Record<string, any>>(
      `SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?`,
      [limit],
    );
    return rows.map(mapRow);
  },
};
