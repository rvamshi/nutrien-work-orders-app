/**
 * @jest-environment node
 *
 * workOrderRepository.test.ts
 *
 * Tests all WorkOrderRepository methods using an in-memory SQLite database
 * provided by expo-sqlite's in-process implementation.
 *
 * expo-sqlite is mocked with a lightweight in-memory store that supports
 * the exact API surface used by the repository.
 */

// ─── In-memory SQLite mock ────────────────────────────────────────────────────
//
// We simulate the SQLite API with a simple Map-based store. Each test starts
// with a fresh database.

type Row = Record<string, any>;

function createInMemoryDb() {
  const tables: Record<string, Row[]> = {
    work_orders: [],
    audit_logs: [],
    sync_queue: [],
  };

  // Minimal SQL parser: handles the subset used by the repository
  const db = {
    runAsync: jest.fn(async (sql: string, params: any[] = []) => {
      executeSql(tables, sql, params);
    }),
    getFirstAsync: jest.fn(async (sql: string, params: any[] = []) => {
      const rows = querySql(tables, sql, params);
      return rows[0] ?? null;
    }),
    getAllAsync: jest.fn(async (sql: string, params: any[] = []) => {
      return querySql(tables, sql, params);
    }),
    withTransactionAsync: jest.fn(async (fn: () => Promise<void>) => {
      await fn();
    }),
    execAsync: jest.fn(async () => {}),
  };
  return { db, tables };
}

/**
 * Ultra-minimal SQL interpreter – handles only the patterns used in the repo.
 * Not a real SQL engine; covers exactly what's needed for these tests.
 *
 * Handles:
 *  - INSERT (OR REPLACE)? INTO table (cols) VALUES (mixed ? and literals)
 *  - UPDATE table SET col = ?|literal, ... WHERE col = ?|literal (AND col = ?)*
 *  - DELETE FROM table WHERE col = ?
 *  - SELECT * FROM table WHERE col = ?
 *  - SELECT * FROM table (ORDER BY ...)
 *  - SELECT COUNT(*) as count FROM table WHERE ...
 *  - SELECT id FROM table WHERE col = ? AND col = ? AND col = ?
 *  - SELECT status, COUNT(*) AS count FROM table WHERE ... GROUP BY status
 */

/**
 * Parse a VALUES/SET token list that mixes `?` placeholders and inline literals
 * (quoted strings, integers, NULL). Returns the resolved value array in order,
 * consuming from `params` as needed.
 */
function parseValueTokens(tokenStr: string, params: any[]): any[] {
  // Split by comma but respect parentheses (none here) and quoted strings
  const tokens = tokenStr.split(',').map((t) => t.trim());
  let pIdx = 0;
  return tokens.map((token) => {
    if (token === '?') {
      return params[pIdx++];
    }
    // NULL literal
    if (/^NULL$/i.test(token)) return null;
    // Quoted string literal: 'value'
    if (/^'([^']*)'$/.test(token)) return token.slice(1, -1);
    // Integer / numeric literal
    if (/^-?\d+$/.test(token)) return Number(token);
    // Fallback: treat as string
    return token;
  });
}

/**
 * Parse a SET clause: "col1 = ?, col2 = 1, col3 = ?"
 * Returns { setCols, setVals, paramOffset } where paramOffset is how many
 * `?` were consumed.
 */
function parseSetClause(setPart: string, params: any[]): { setCols: string[]; setVals: any[] } {
  // Split by comma that is NOT inside quotes (simple approach: split and re-join)
  const assignments = setPart.split(',').map((a) => a.trim());
  const setCols: string[] = [];
  const setVals: any[] = [];
  let pIdx = 0;
  for (const assignment of assignments) {
    const eqIdx = assignment.indexOf('=');
    const col = assignment.slice(0, eqIdx).trim();
    const valToken = assignment.slice(eqIdx + 1).trim();
    setCols.push(col);
    if (valToken === '?') {
      setVals.push(params[pIdx++]);
    } else if (/^NULL$/i.test(valToken)) {
      setVals.push(null);
    } else if (/^'([^']*)'$/.test(valToken)) {
      setVals.push(valToken.slice(1, -1));
    } else if (/^-?\d+$/.test(valToken)) {
      setVals.push(Number(valToken));
    } else {
      setVals.push(valToken);
    }
  }
  return { setCols, setVals };
}

/**
 * Parse a WHERE clause: "col = ? AND col2 = 0 AND col3 = ?"
 * Returns a predicate function that tests a row. Consumes params starting at
 * offset `pOffset`.
 */
function parseWhere(wherePart: string, params: any[], pOffset: number): (row: Row) => boolean {
  // Split by AND
  const conditions = wherePart.split(/\bAND\b/i).map((c) => c.trim());
  let pIdx = pOffset;
  const checks: Array<(row: Row) => boolean> = conditions.map((cond) => {
    const m = cond.match(/^(\w+)\s*=\s*(.+)$/i);
    if (!m) return () => true;
    const col = m[1];
    const valToken = m[2].trim();
    let val: any;
    if (valToken === '?') {
      val = params[pIdx++];
    } else if (/^NULL$/i.test(valToken)) {
      val = null;
    } else if (/^'([^']*)'$/.test(valToken)) {
      val = valToken.slice(1, -1);
    } else if (/^-?\d+$/.test(valToken)) {
      val = Number(valToken);
    } else {
      val = valToken;
    }
    return (row: Row) => row[col] === val;
  });
  return (row: Row) => checks.every((fn) => fn(row));
}

function executeSql(tables: Record<string, Row[]>, sql: string, params: any[]) {
  const s = sql.replace(/\s+/g, ' ').trim();

  // ── INSERT (OR REPLACE)? INTO table (cols) VALUES (tokens) ─────────────────
  if (/^INSERT (OR REPLACE )?INTO \w+/i.test(s)) {
    const match = s.match(/^INSERT (OR REPLACE )?INTO (\w+)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i);
    if (!match) return;
    const isReplace = /OR REPLACE/i.test(s);
    const table = match[2];
    const cols  = match[3].split(',').map((c) => c.trim());
    const vals  = parseValueTokens(match[4], params);
    const row: Row = {};
    cols.forEach((col, i) => { row[col] = vals[i]; });
    if (isReplace && row.id) {
      tables[table] = tables[table].filter((r) => r.id !== row.id);
    }
    if (!tables[table]) tables[table] = [];
    tables[table].push(row);
    return;
  }

  // ── UPDATE table SET ... WHERE ... ─────────────────────────────────────────
  if (/^UPDATE \w+ SET/i.test(s)) {
    const tableMatch = s.match(/^UPDATE (\w+) SET (.+?) WHERE (.+)$/i);
    if (!tableMatch) return;
    const table    = tableMatch[1];
    const setPart  = tableMatch[2];
    const wherePart = tableMatch[3];
    const { setCols, setVals } = parseSetClause(setPart, params);
    const pOffset  = setVals.filter((_, i) => {
      // count how many params were consumed by SET (i.e., non-literal)
      const assignment = setPart.split(',')[i]?.trim() ?? '';
      return assignment.endsWith('= ?') || assignment.endsWith('=?');
    }).length;
    // Simpler: count ? tokens in SET part
    const setParamCount = (setPart.match(/\?/g) ?? []).length;
    const whereParams = params.slice(setParamCount);
    const predicate = parseWhere(wherePart, whereParams, 0);
    tables[table] = (tables[table] ?? []).map((row) => {
      if (!predicate(row)) return row;
      const updated = { ...row };
      setCols.forEach((col, i) => { updated[col] = setVals[i]; });
      return updated;
    });
    return;
  }

  // ── DELETE FROM table WHERE ... ────────────────────────────────────────────
  if (/^DELETE FROM \w+/i.test(s)) {
    const match = s.match(/^DELETE FROM (\w+)\s*WHERE\s*(.+)$/i);
    if (!match) return;
    const table = match[1];
    const predicate = parseWhere(match[2], params, 0);
    tables[table] = (tables[table] ?? []).filter((row) => !predicate(row));
    return;
  }
}

function querySql(tables: Record<string, Row[]>, sql: string, params: any[]): Row[] {
  const s = sql.replace(/\s+/g, ' ').trim();

  // SELECT id FROM table WHERE col = ? AND col = ? ...  (used by _enqueueSync)
  const selectCols = s.match(/^SELECT (\w+(?:,\s*\w+)*) FROM (\w+)\s+WHERE\s+(.+?)(?:\s+ORDER BY.*)?$/i);
  if (selectCols && !/COUNT/i.test(selectCols[1])) {
    const table = selectCols[2];
    const predicate = parseWhere(selectCols[3], params, 0);
    const rows = (tables[table] ?? []).filter(predicate);
    return rows;
  }

  // SELECT * FROM table WHERE col = ?  (single-condition fast path)
  const selectWhere = s.match(/^SELECT \* FROM (\w+)\s+WHERE\s+(.+?)(?:\s+ORDER BY.*)?$/i);
  if (selectWhere) {
    const table = selectWhere[1];
    const predicate = parseWhere(selectWhere[2], params, 0);
    return (tables[table] ?? []).filter(predicate);
  }

  // SELECT * FROM table (ORDER BY ...)
  const selectAll = s.match(/^SELECT \* FROM (\w+)/i);
  if (selectAll) {
    return [...(tables[selectAll[1]] ?? [])];
  }

  // SELECT COUNT(*) as count FROM table WHERE ...
  const countWhere = s.match(/^SELECT COUNT\(\*\)\s+(?:as|AS)\s+count FROM (\w+)\s+WHERE\s+(.+)$/i);
  if (countWhere) {
    const table = countWhere[1];
    const predicate = parseWhere(countWhere[2], params, 0);
    return [{ count: (tables[table] ?? []).filter(predicate).length }];
  }

  // SELECT COUNT(*) as count FROM table (no WHERE)
  const countAll = s.match(/^SELECT COUNT\(\*\)\s+(?:as|AS)\s+count FROM (\w+)$/i);
  if (countAll) {
    return [{ count: (tables[countAll[1]] ?? []).length }];
  }

  // GROUP BY status
  const groupBy = s.match(/^SELECT status, COUNT\(\*\) AS count FROM (\w+)\s+WHERE (.+?) GROUP BY status/i);
  if (groupBy) {
    const table = groupBy[1];
    const predicate = parseWhere(groupBy[2], params, 0);
    const map: Record<string, number> = {};
    (tables[table] ?? []).filter(predicate).forEach((r) => {
      map[r.status] = (map[r.status] ?? 0) + 1;
    });
    return Object.entries(map).map(([status, count]) => ({ status, count }));
  }

  return [];
}

// ─── Mock expo-sqlite ─────────────────────────────────────────────────────────

let mockCurrentDb: ReturnType<typeof createInMemoryDb>;

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(async () => mockCurrentDb.db),
}));

// ─── Mock database.ts ─────────────────────────────────────────────────────────
// We bypass the singleton and serial queue to keep tests synchronous enough.

jest.mock('../db/database', () => ({
  getDatabase: jest.fn(async () => mockCurrentDb.db),
  runSerialDbOp: jest.fn((op: () => Promise<any>) => op()),
}));

// ─── Mock eventBus ────────────────────────────────────────────────────────────

jest.mock('../utils/eventBus', () => ({
  AppEventBus: { emit: jest.fn() },
  Events: { WORK_ORDERS_CHANGED: 'workorders:changed' },
}));

// ─── Import after mocks ───────────────────────────────────────────────────────

import { WorkOrderRepository } from '../repositories/workOrderRepository';
import { AppEventBus } from '../utils/eventBus';

// Typed alias so tests can call mockEmit.mock.calls etc.
const mockEmit = AppEventBus.emit as jest.Mock;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function seedWorkOrder(tables: Record<string, Row[]>, overrides: Partial<Row> = {}): Row {
  const row: Row = {
    id: 'wo-test-001',
    title: 'Test Order',
    description: 'Description',
    notes: '',
    status: 'PENDING',
    assigned_to: 'john.smith',
    location: 'Building A',
    priority: 'MEDIUM',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    server_updated_at: '2026-01-01T00:00:00.000Z',
    last_synced_at: '2026-01-01T00:00:00.000Z',
    is_persisted: 1,
    is_dirty: 0,
    is_deleted: 0,
    has_conflict: 0,
    images_pending: '[]',
    ...overrides,
  };
  tables.work_orders.push(row);
  return row;
}

// ─── Setup / Teardown ─────────────────────────────────────────────────────────

beforeEach(() => {
  mockCurrentDb = createInMemoryDb();
  mockEmit.mockClear();
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('WorkOrderRepository.getById()', () => {
  it('returns null for unknown id', async () => {
    const result = await WorkOrderRepository.getById('nonexistent');
    expect(result).toBeNull();
  });

  it('returns a mapped WorkOrder for a known id', async () => {
    seedWorkOrder(mockCurrentDb.tables);
    const result = await WorkOrderRepository.getById('wo-test-001');
    expect(result).not.toBeNull();
    expect(result!.id).toBe('wo-test-001');
    expect(result!.title).toBe('Test Order');
    expect(result!.assignedTo).toBe('john.smith');
    expect(result!.isPersisted).toBe(1);
    expect(result!.isDirty).toBe(0);
  });
});

describe('WorkOrderRepository.create()', () => {
  it('inserts a new work order and emits WORK_ORDERS_CHANGED', async () => {
    const wo = await WorkOrderRepository.create(
      { title: 'New WO', description: 'Desc', assignedTo: 'mike.davis', location: 'Floor 2', priority: 'HIGH' },
      'user-001', 'john.smith',
    );

    expect(wo.title).toBe('New WO');
    expect(wo.isDirty).toBe(1);
    expect(wo.isPersisted).toBe(0);
    expect(typeof wo.id).toBe('string');
    expect(wo.id).toHaveLength(36); // UUID

    // DB has the row
    expect(mockCurrentDb.tables.work_orders).toHaveLength(1);
    // Audit log written
    expect(mockCurrentDb.tables.audit_logs).toHaveLength(1);
    expect(mockCurrentDb.tables.audit_logs[0].action_type).toBe('CREATE');
    // Sync queue item enqueued
    expect(mockCurrentDb.tables.sync_queue).toHaveLength(1);
    expect(mockCurrentDb.tables.sync_queue[0].operation).toBe('CREATE');
    // Event emitted
    expect(mockEmit).toHaveBeenCalledWith('workorders:changed');
  });
});

describe('WorkOrderRepository.update()', () => {
  it('returns null for unknown id', async () => {
    const result = await WorkOrderRepository.update('no-such-id', { title: 'x' }, 'u1', 'user1');
    expect(result).toBeNull();
  });

  it('updates fields, marks dirty, writes audit log and sync queue', async () => {
    seedWorkOrder(mockCurrentDb.tables);

    const result = await WorkOrderRepository.update(
      'wo-test-001',
      { title: 'Updated Title', status: 'IN_PROGRESS' },
      'user-001', 'john.smith',
    );

    expect(result).not.toBeNull();
    expect(result!.title).toBe('Updated Title');
    expect(result!.status).toBe('IN_PROGRESS');
    expect(result!.isDirty).toBe(1);

    const dbRow = mockCurrentDb.tables.work_orders.find((r) => r.id === 'wo-test-001');
    expect(dbRow?.title).toBe('Updated Title');
    expect(dbRow?.status).toBe('IN_PROGRESS');
    expect(dbRow?.is_dirty).toBe(1);

    expect(mockCurrentDb.tables.audit_logs).toHaveLength(1);
    expect(mockCurrentDb.tables.audit_logs[0].action_type).toBe('UPDATE');
    expect(mockCurrentDb.tables.sync_queue).toHaveLength(1);
    expect(mockEmit).toHaveBeenCalledWith('workorders:changed');
  });
});

describe('WorkOrderRepository.softDelete()', () => {
  it('marks is_deleted=1, writes audit log with reason, enqueues DELETE', async () => {
    seedWorkOrder(mockCurrentDb.tables);

    await WorkOrderRepository.softDelete('wo-test-001', 'user-001', 'john.smith', 'Duplicate entry');

    const dbRow = mockCurrentDb.tables.work_orders.find((r) => r.id === 'wo-test-001');
    expect(dbRow?.is_deleted).toBe(1);
    expect(dbRow?.is_dirty).toBe(1);

    expect(mockCurrentDb.tables.audit_logs).toHaveLength(1);
    const auditAfter = JSON.parse(mockCurrentDb.tables.audit_logs[0].after_snapshot);
    expect(auditAfter.deleteReason).toBe('Duplicate entry');

    expect(mockCurrentDb.tables.sync_queue).toHaveLength(1);
    expect(mockCurrentDb.tables.sync_queue[0].operation).toBe('DELETE');
    const payload = JSON.parse(mockCurrentDb.tables.sync_queue[0].payload);
    expect(payload.reason).toBe('Duplicate entry');

    expect(mockEmit).toHaveBeenCalledWith('workorders:changed');
  });

  it('works without a reason (reason is optional)', async () => {
    seedWorkOrder(mockCurrentDb.tables);
    await WorkOrderRepository.softDelete('wo-test-001', 'user-001', 'john.smith');
    const auditAfter = JSON.parse(mockCurrentDb.tables.audit_logs[0].after_snapshot);
    expect(auditAfter.deleteReason).toBeNull();
  });

  it('does nothing for unknown id', async () => {
    await WorkOrderRepository.softDelete('unknown-id', 'u', 'u');
    expect(mockCurrentDb.tables.audit_logs).toHaveLength(0);
    expect(mockEmit).not.toHaveBeenCalled();
  });
});

describe('WorkOrderRepository.markAsSynced()', () => {
  it('sets is_dirty=0 and is_persisted=1 and emits event', async () => {
    seedWorkOrder(mockCurrentDb.tables, { is_dirty: 1, is_persisted: 0 });

    await WorkOrderRepository.markAsSynced('wo-test-001', '2026-03-01T12:00:00.000Z');

    const dbRow = mockCurrentDb.tables.work_orders.find((r) => r.id === 'wo-test-001');
    expect(dbRow?.is_dirty).toBe(0);
    expect(dbRow?.is_persisted).toBe(1);
    expect(dbRow?.server_updated_at).toBe('2026-03-01T12:00:00.000Z');
    expect(mockEmit).toHaveBeenCalledWith('workorders:changed');
  });
});

describe('WorkOrderRepository.applySyncedUpdate()', () => {
  it('inserts a new record when not present locally', async () => {
    await WorkOrderRepository.applySyncedUpdate({
      id: 'server-wo-new',
      title: 'Server Order',
      description: '',
      notes: '',
      status: 'PENDING',
      assignedTo: 'sarah.johnson',
      location: 'Roof',
      priority: 'HIGH',
      createdAt: '2026-01-01T00:00:00.000Z',
      serverUpdatedAt: '2026-01-15T00:00:00.000Z',
    });

    expect(mockCurrentDb.tables.work_orders).toHaveLength(1);
    expect(mockCurrentDb.tables.work_orders[0].id).toBe('server-wo-new');
    expect(mockCurrentDb.tables.work_orders[0].is_persisted).toBe(1);
    expect(mockCurrentDb.tables.work_orders[0].is_dirty).toBe(0);
    expect(mockEmit).toHaveBeenCalledWith('workorders:changed');
  });

  it('is a no-op when serverUpdatedAt and dirty flag are unchanged (idempotency)', async () => {
    seedWorkOrder(mockCurrentDb.tables, {
      server_updated_at: '2026-01-15T00:00:00.000Z',
      is_dirty: 0,
    });

    await WorkOrderRepository.applySyncedUpdate({
      id: 'wo-test-001',
      serverUpdatedAt: '2026-01-15T00:00:00.000Z',
    });

    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('applies server changes when server is newer than a clean local record', async () => {
    seedWorkOrder(mockCurrentDb.tables, {
      title: 'Old Title',
      server_updated_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      is_dirty: 0,
    });

    await WorkOrderRepository.applySyncedUpdate({
      id: 'wo-test-001',
      title: 'Server Title',
      serverUpdatedAt: '2026-02-01T00:00:00.000Z',
    });

    const dbRow = mockCurrentDb.tables.work_orders.find((r) => r.id === 'wo-test-001');
    expect(dbRow?.title).toBe('Server Title');
    expect(dbRow?.is_dirty).toBe(0);
    expect(mockEmit).toHaveBeenCalledWith('workorders:changed');
  });

  it('keeps local changes when local is newer (LWW – local wins)', async () => {
    seedWorkOrder(mockCurrentDb.tables, {
      title: 'Local Newer',
      updated_at: '2026-03-01T00:00:00.000Z',
      is_dirty: 1,
    });

    await WorkOrderRepository.applySyncedUpdate({
      id: 'wo-test-001',
      title: 'Stale Server Title',
      serverUpdatedAt: '2026-01-01T00:00:00.000Z', // older
    });

    const dbRow = mockCurrentDb.tables.work_orders.find((r) => r.id === 'wo-test-001');
    expect(dbRow?.title).toBe('Local Newer');
    expect(mockEmit).not.toHaveBeenCalled();
  });
});

describe('WorkOrderRepository.resolveConflict()', () => {
  it('ACCEPT_SERVER clears conflict and sets is_dirty=0', async () => {
    seedWorkOrder(mockCurrentDb.tables, { has_conflict: 1, is_dirty: 1 });

    await WorkOrderRepository.resolveConflict('wo-test-001', 'ACCEPT_SERVER', 'user-001', 'john.smith');

    const dbRow = mockCurrentDb.tables.work_orders.find((r) => r.id === 'wo-test-001');
    expect(dbRow?.has_conflict).toBe(0);
    expect(dbRow?.is_dirty).toBe(0);
    expect(mockEmit).toHaveBeenCalledWith('workorders:changed');
  });

  it('KEEP_LOCAL clears conflict and keeps is_dirty=1', async () => {
    seedWorkOrder(mockCurrentDb.tables, { has_conflict: 1, is_dirty: 1 });

    await WorkOrderRepository.resolveConflict('wo-test-001', 'KEEP_LOCAL', 'user-001', 'john.smith');

    const dbRow = mockCurrentDb.tables.work_orders.find((r) => r.id === 'wo-test-001');
    expect(dbRow?.has_conflict).toBe(0);
    expect(dbRow?.is_dirty).toBe(1);
    expect(mockEmit).toHaveBeenCalledWith('workorders:changed');
  });

  it('does nothing for unknown id', async () => {
    await WorkOrderRepository.resolveConflict('unknown', 'ACCEPT_SERVER', 'u', 'u');
    expect(mockEmit).not.toHaveBeenCalled();
  });
});
