import { type SQLiteDatabase } from 'expo-sqlite';
import { getDatabase, runSerialDbOp } from '../db/database';
import {
  type WorkOrder,
  type AuditActionType,
  type WorkOrderStatus,
  type WorkOrderPriority,
} from '../models/types';
import { generateUUID } from '../utils/uuid';
import { now } from '../utils/dateUtils';
import { computeDiff } from '../utils/diff';
import { AppEventBus, Events } from '../utils/eventBus';

function mapRow(row: Record<string, any>): WorkOrder {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    notes: row.notes,
    status: row.status,
    assignedTo: row.assigned_to,
    location: row.location,
    priority: row.priority,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    serverUpdatedAt: row.server_updated_at ?? null,
    lastSyncedAt: row.last_synced_at ?? null,
    isPersisted: row.is_persisted,
    isDirty: row.is_dirty,
    isDeleted: row.is_deleted,
    hasConflict: row.has_conflict,
    imagesPending: row.images_pending ?? '[]',
  };
}


/** Writes an audit log entry. Must be called INSIDE a transaction. */
async function _writeAuditLog(
  db: SQLiteDatabase,
  params: {
    workOrderId: string;
    actorUserId: string;
    actorUsername: string;
    actionType: AuditActionType;
    changedFields: string[];
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  },
): Promise<void> {
  await db.runAsync(
    `INSERT INTO audit_logs (
       id, work_order_id, actor_user_id, actor_username, action_type,
       changed_fields, before_snapshot, after_snapshot,
       created_at, server_created_at, is_persisted, is_dirty
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 1)`,
    [
      generateUUID(),
      params.workOrderId,
      params.actorUserId,
      params.actorUsername,
      params.actionType,
      JSON.stringify(params.changedFields),
      params.before != null ? JSON.stringify(params.before) : null,
      params.after != null ? JSON.stringify(params.after) : null,
      now(),
    ],
  );
}

// Must be called INSIDE a transaction.
async function _enqueueSync(
  db: SQLiteDatabase,
  entityId: string,
  operation: 'CREATE' | 'UPDATE' | 'DELETE',
  payload: Record<string, unknown>,
): Promise<void> {
  const ts = now();

  if (operation === 'DELETE') {
    await db.runAsync(
      `DELETE FROM sync_queue WHERE entity_id = ? AND in_flight = 0`,
      [entityId],
    );
    await db.runAsync(
      `INSERT INTO sync_queue
         (id, entity_type, entity_id, operation, payload,
          attempt_count, next_retry_at, last_error, in_flight, created_at)
       VALUES (?, 'WORK_ORDER', ?, 'DELETE', ?, 0, ?, NULL, 0, ?)`,
      [generateUUID(), entityId, JSON.stringify(payload), ts, ts],
    );
    return;
  }

  const pendingCreate = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM sync_queue
     WHERE entity_id = ? AND operation = 'CREATE' AND in_flight = 0`,
    [entityId],
  );
  if (pendingCreate) {
    await db.runAsync(
      `UPDATE sync_queue SET payload = ?, attempt_count = 0, next_retry_at = ? WHERE id = ?`,
      [JSON.stringify(payload), ts, pendingCreate.id],
    );
    return;
  }

  if (operation === 'UPDATE') {
    const pendingUpdate = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM sync_queue
       WHERE entity_id = ? AND operation = 'UPDATE' AND in_flight = 0`,
      [entityId],
    );
    if (pendingUpdate) {
      await db.runAsync(
        `UPDATE sync_queue SET payload = ?, attempt_count = 0, next_retry_at = ? WHERE id = ?`,
        [JSON.stringify(payload), ts, pendingUpdate.id],
      );
      return;
    }
  }

  await db.runAsync(
    `INSERT INTO sync_queue
       (id, entity_type, entity_id, operation, payload,
        attempt_count, next_retry_at, last_error, in_flight, created_at)
     VALUES (?, 'WORK_ORDER', ?, ?, ?, 0, ?, NULL, 0, ?)`,
    [generateUUID(), entityId, operation, JSON.stringify(payload), ts, ts],
  );
}


export type CreateWorkOrderInput = {
  title: string;
  description: string;
  notes?: string;
  status?: WorkOrderStatus;
  assignedTo: string;
  location: string;
  priority?: WorkOrderPriority;
};

export const WorkOrderRepository = {

  async getAll(): Promise<WorkOrder[]> {
    return runSerialDbOp(async () => {
      const db = await getDatabase();
      const rows = await db.getAllAsync<Record<string, any>>(
        `SELECT * FROM work_orders WHERE is_deleted = 0 ORDER BY updated_at DESC`,
      );
      return rows.map(mapRow);
    });
  },

  async getById(id: string): Promise<WorkOrder | null> {
    return runSerialDbOp(async () => {
      const db = await getDatabase();
      const row = await db.getFirstAsync<Record<string, any>>(
        `SELECT * FROM work_orders WHERE id = ?`,
        [id],
      );
      return row ? mapRow(row) : null;
    });
  },

  async getFiltered(params: {
    status?: WorkOrderStatus | 'ALL';
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ rows: WorkOrder[]; total: number }> {
    return runSerialDbOp(async () => {
      const db = await getDatabase();
      const { status, search = '', limit = 50, offset = 0 } = params;

      const conditions: string[] = ['is_deleted = 0'];
      const args: (string | number | null)[] = [];

      if (status && status !== 'ALL') {
        conditions.push('status = ?');
        args.push(status);
      }

      const q = search.trim();
      if (q) {
        const like = `%${q}%`;
        conditions.push('(title LIKE ? OR location LIKE ? OR assigned_to LIKE ?)');
        args.push(like, like, like);
      }

      const where = `WHERE ${conditions.join(' AND ')}`;

      const countRow = await db.getFirstAsync<{ count: number }>(
        `SELECT COUNT(*) AS count FROM work_orders ${where}`,
        args,
      );
      const rows = await db.getAllAsync<Record<string, any>>(
        `SELECT * FROM work_orders ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
        [...args, limit, offset],
      );

      return { rows: rows.map(mapRow), total: countRow?.count ?? 0 };
    });
  },

  async getSyncStats(): Promise<{ unsyncedCount: number; conflictCount: number }> {
    return runSerialDbOp(async () => {
      const db = await getDatabase();
      const dirty = await db.getFirstAsync<{ count: number }>(
        `SELECT COUNT(*) AS count FROM work_orders
         WHERE is_deleted = 0 AND (is_dirty = 1 OR is_persisted = 0)`,
      );
      const conflict = await db.getFirstAsync<{ count: number }>(
        `SELECT COUNT(*) AS count FROM work_orders
         WHERE is_deleted = 0 AND has_conflict = 1`,
      );
      return {
        unsyncedCount: dirty?.count ?? 0,
        conflictCount: conflict?.count ?? 0,
      };
    });
  },

  async getStatusCounts(): Promise<Record<string, number>> {
    return runSerialDbOp(async () => {
      const db = await getDatabase();
      const rows = await db.getAllAsync<{ status: string; count: number }>(
        `SELECT status, COUNT(*) AS count FROM work_orders
         WHERE is_deleted = 0 GROUP BY status`,
      );
      const map: Record<string, number> = {};
      let total = 0;
      for (const r of rows) {
        map[r.status] = r.count;
        total += r.count;
      }
      map['ALL'] = total;
      return map;
    });
  },

  async create(
    input: CreateWorkOrderInput,
    actorUserId: string,
    actorUsername: string,
  ): Promise<WorkOrder> {
    const id = generateUUID();
    const ts = now();

    const wo: WorkOrder = {
      id,
      title: input.title,
      description: input.description,
      notes: input.notes ?? '',
      status: input.status ?? 'PENDING',
      assignedTo: input.assignedTo,
      location: input.location,
      priority: input.priority ?? 'MEDIUM',
      createdAt: ts,
      updatedAt: ts,
      serverUpdatedAt: null,
      lastSyncedAt: null,
      isPersisted: 0,
      isDirty: 1,
      isDeleted: 0,
      hasConflict: 0,
      imagesPending: '[]',
    };

    await runSerialDbOp(async () => {
      const db = await getDatabase();
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `INSERT INTO work_orders (
             id, title, description, notes, status, assigned_to, location, priority,
             created_at, updated_at, server_updated_at, last_synced_at,
             is_persisted, is_dirty, is_deleted, has_conflict, images_pending
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, 1, 0, 0, '[]')`,
          [
            id, wo.title, wo.description, wo.notes, wo.status,
            wo.assignedTo, wo.location, wo.priority, ts, ts,
          ],
        );

        await _writeAuditLog(db, {
          workOrderId: id,
          actorUserId,
          actorUsername,
          actionType: 'CREATE',
          changedFields: Object.keys(input),
          before: null,
          after: wo as unknown as Record<string, unknown>,
        });

        await _enqueueSync(db, id, 'CREATE', wo as unknown as Record<string, unknown>);
      });
    });

    AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
    return wo;
  },

  async update(
    id: string,
    changes: Partial<
      Pick<WorkOrder, 'title' | 'description' | 'notes' | 'status' | 'assignedTo' | 'location' | 'priority'>
    >,
    actorUserId: string,
    actorUsername: string,
    actionType: AuditActionType = 'UPDATE',
  ): Promise<WorkOrder | null> {
    let updated: WorkOrder | null = null;

    await runSerialDbOp(async () => {
      const db = await getDatabase();
      const row = await db.getFirstAsync<Record<string, any>>(
        `SELECT * FROM work_orders WHERE id = ?`, [id],
      );
      const before = row ? mapRow(row) : null;
      if (!before) return;

      const ts = now();
      const up: WorkOrder = { ...before, ...changes, updatedAt: ts, isDirty: 1 };

      const changedFields = computeDiff(
        before as unknown as Record<string, unknown>,
        up as unknown as Record<string, unknown>,
      ).filter((k) => !['updatedAt', 'isDirty', 'lastSyncedAt'].includes(k));

      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE work_orders SET
             title = ?, description = ?, notes = ?, status = ?,
             assigned_to = ?, location = ?, priority = ?,
             updated_at = ?, is_dirty = 1
           WHERE id = ?`,
          [
            up.title, up.description, up.notes, up.status,
            up.assignedTo, up.location, up.priority,
            ts, id,
          ],
        );

        await _writeAuditLog(db, {
          workOrderId: id,
          actorUserId,
          actorUsername,
          actionType,
          changedFields,
          before: before as unknown as Record<string, unknown>,
          after: up as unknown as Record<string, unknown>,
        });

        await _enqueueSync(db, id, 'UPDATE', up as unknown as Record<string, unknown>);
      });

      updated = up;
    });

    if (updated) AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
    return updated;
  },

  async changeStatus(
    id: string,
    status: WorkOrderStatus,
    actorUserId: string,
    actorUsername: string,
  ): Promise<WorkOrder | null> {
    return this.update(id, { status }, actorUserId, actorUsername, 'STATUS_CHANGE');
  },

  async addNote(
    id: string,
    note: string,
    actorUserId: string,
    actorUsername: string,
  ): Promise<WorkOrder | null> {
    const before = await this.getById(id);
    if (!before) return null;
    const newNotes = before.notes ? `${before.notes}\n\n${note}` : note;
    return this.update(id, { notes: newNotes }, actorUserId, actorUsername, 'NOTE_ADD');
  },

  async softDelete(
    id: string,
    actorUserId: string,
    actorUsername: string,
    reason?: string,
  ): Promise<void> {
    let changed = false;

    await runSerialDbOp(async () => {
      const db = await getDatabase();
      const row = await db.getFirstAsync<Record<string, any>>(
        `SELECT * FROM work_orders WHERE id = ?`, [id],
      );
      const before = row ? mapRow(row) : null;
      if (!before) return;

      const ts = now();
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE work_orders SET is_deleted = 1, is_dirty = 1, updated_at = ? WHERE id = ?`,
          [ts, id],
        );
        await _writeAuditLog(db, {
          workOrderId: id,
          actorUserId,
          actorUsername,
          actionType: 'DELETE',
          changedFields: ['isDeleted'],
          before: before as unknown as Record<string, unknown>,
          after: { ...before, isDeleted: 1, deleteReason: reason ?? null } as unknown as Record<string, unknown>,
        });
        await _enqueueSync(db, id, 'DELETE', { id, reason: reason ?? null });
      });
      changed = true;
    });

    if (changed) AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
  },


  async applySyncedUpdate(
    serverData: {
      id: string;
      title?: string;
      description?: string;
      notes?: string;
      status?: WorkOrderStatus;
      assignedTo?: string;
      location?: string;
      priority?: WorkOrderPriority;
      createdAt?: string;
      serverUpdatedAt: string;
    },
  ): Promise<void> {
    // IMPORTANT: use db.getFirstAsync + mapRow directly — nested runSerialDbOp calls deadlock.
    let changed = false;

    await runSerialDbOp(async () => {
      const db  = await getDatabase();
      const row = await db.getFirstAsync<Record<string, any>>(
        `SELECT * FROM work_orders WHERE id = ?`,
        [serverData.id],
      );
      const local = row ? mapRow(row) : null;
      const ts = now();

      if (!local) {
        await db.withTransactionAsync(async () => {
          await db.runAsync(
            `INSERT OR REPLACE INTO work_orders (
               id, title, description, notes, status, assigned_to, location, priority,
               created_at, updated_at, server_updated_at, last_synced_at,
               is_persisted, is_dirty, is_deleted, has_conflict, images_pending
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 0, 0, '[]')`,
            [
              serverData.id,
              serverData.title ?? '',
              serverData.description ?? '',
              serverData.notes ?? '',
              serverData.status ?? 'PENDING',
              serverData.assignedTo ?? '',
              serverData.location ?? '',
              serverData.priority ?? 'MEDIUM',
              serverData.createdAt ?? ts,
              serverData.serverUpdatedAt,
              serverData.serverUpdatedAt,
              ts,
            ],
          );
          await _writeAuditLog(db, {
            workOrderId: serverData.id,
            actorUserId: 'server',
            actorUsername: 'server',
            actionType: 'SYNC_APPLIED',
            changedFields: Object.keys(serverData),
            before: null,
            after: serverData as unknown as Record<string, unknown>,
          });
        });
        changed = true;
        return;
      }

      const localTs  = new Date(local.updatedAt).getTime();
      const serverTs = new Date(serverData.serverUpdatedAt).getTime();


      if (
        local.serverUpdatedAt === serverData.serverUpdatedAt &&
        local.isDirty === 0
      ) return;

      if (local.isDirty && localTs > serverTs) {
        return;
      }

      if (local.isDirty && localTs === serverTs) {
        await db.withTransactionAsync(async () => {
          await db.runAsync(
            `UPDATE work_orders SET has_conflict = 1, server_updated_at = ?, last_synced_at = ? WHERE id = ?`,
            [serverData.serverUpdatedAt, ts, serverData.id],
          );
          await _writeAuditLog(db, {
            workOrderId: serverData.id,
            actorUserId: 'server',
            actorUsername: 'server',
            actionType: 'CONFLICT_FLAGGED',
            changedFields: Object.keys(serverData),
            before: local as unknown as Record<string, unknown>,
            after: serverData as unknown as Record<string, unknown>,
          });
        });
        changed = true;
        return;
      }

      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE work_orders SET
             title = ?, description = ?, notes = ?, status = ?,
             assigned_to = ?, location = ?, priority = ?,
             updated_at = ?, server_updated_at = ?, last_synced_at = ?,
             is_persisted = 1, is_dirty = 0, has_conflict = 0
           WHERE id = ?`,
          [
            serverData.title ?? local.title,
            serverData.description ?? local.description,
            serverData.notes ?? local.notes,
            serverData.status ?? local.status,
            serverData.assignedTo ?? local.assignedTo,
            serverData.location ?? local.location,
            serverData.priority ?? local.priority,
            serverData.serverUpdatedAt,
            serverData.serverUpdatedAt,
            ts,
            serverData.id,
          ],
        );
        await _writeAuditLog(db, {
          workOrderId: serverData.id,
          actorUserId: 'server',
          actorUsername: 'server',
          actionType: 'SYNC_APPLIED',
          changedFields: Object.keys(serverData),
          before: local as unknown as Record<string, unknown>,
          after: serverData as unknown as Record<string, unknown>,
        });
      });
      changed = true;
    });

    if (changed) AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
  },

  async markAsSynced(id: string, serverUpdatedAt: string): Promise<void> {
    await runSerialDbOp(async () => {
      const db = await getDatabase();
      const ts = now();
      await db.runAsync(
        `UPDATE work_orders SET
           is_persisted = 1, is_dirty = 0,
           server_updated_at = ?, last_synced_at = ?
         WHERE id = ?`,
        [serverUpdatedAt, ts, id],
      );
    });
    AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
  },

  async resolveConflict(
    id: string,
    resolution: 'KEEP_LOCAL' | 'ACCEPT_SERVER',
    actorUserId: string,
    actorUsername: string,
  ): Promise<void> {
    let changed = false;

    await runSerialDbOp(async () => {
      const db = await getDatabase();
      const row = await db.getFirstAsync<Record<string, any>>(
        `SELECT * FROM work_orders WHERE id = ?`, [id],
      );
      if (!row) return;
      const ts = now();

      await db.withTransactionAsync(async () => {
        await db.runAsync(
          resolution === 'ACCEPT_SERVER'
            ? `UPDATE work_orders SET has_conflict = 0, is_dirty = 0 WHERE id = ?`
            : `UPDATE work_orders SET has_conflict = 0, is_dirty = 1 WHERE id = ?`,
          [id],
        );

        await db.runAsync(
          `INSERT INTO audit_logs (
             id, work_order_id, actor_user_id, actor_username, action_type,
             changed_fields, before_snapshot, after_snapshot,
             created_at, server_created_at, is_persisted, is_dirty
           ) VALUES (?, ?, ?, ?, 'MERGE_RESOLVED', ?, ?, NULL, ?, NULL, 0, 1)`,
          [
            generateUUID(),
            id,
            actorUserId,
            actorUsername,
            JSON.stringify(['hasConflict']),
            JSON.stringify({ hasConflict: 1, resolution }),
            ts,
          ],
        );
      });
      changed = true;
    });

    if (changed) AppEventBus.emit(Events.WORK_ORDERS_CHANGED);
  },

  async queueImage(id: string, localPath: string): Promise<void> {
    await runSerialDbOp(async () => {
      const db = await getDatabase();
      const row = await db.getFirstAsync<{ images_pending: string }>(
        `SELECT images_pending FROM work_orders WHERE id = ?`, [id],
      );
      if (!row) return;
      const images: string[] = JSON.parse(row.images_pending ?? '[]');
      if (!images.includes(localPath)) {
        images.push(localPath);
        await db.runAsync(
          `UPDATE work_orders SET images_pending = ? WHERE id = ?`,
          [JSON.stringify(images), id],
        );
      }
    });
  },

  async clearImageFromQueue(id: string, localPath: string): Promise<void> {
    await runSerialDbOp(async () => {
      const db = await getDatabase();
      const row = await db.getFirstAsync<{ images_pending: string }>(
        `SELECT images_pending FROM work_orders WHERE id = ?`, [id],
      );
      if (!row) return;
      const images: string[] = JSON.parse(row.images_pending ?? '[]');
      const updated = images.filter((p) => p !== localPath);
      await db.runAsync(
        `UPDATE work_orders SET images_pending = ? WHERE id = ?`,
        [JSON.stringify(updated), id],
      );
    });
  },
};
