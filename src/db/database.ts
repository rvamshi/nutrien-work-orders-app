import * as SQLite from 'expo-sqlite';
import {
  SQL_CREATE_MIGRATIONS_TABLE,
  SQL_CREATE_WORK_ORDERS_TABLE,
  SQL_CREATE_AUDIT_LOGS_TABLE,
  SQL_CREATE_SYNC_QUEUE_TABLE,
  SQL_CREATE_INDEXES,
} from './schema';
import { runMigrations } from './migrations';

let _db: SQLite.SQLiteDatabase | null = null;
let _initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

// Serialises every DB op through a single promise chain to prevent the
// expo-sqlite Android "shared object already released" race on prepared-statement handles.
let _opQueue: Promise<unknown> = Promise.resolve();

export function runSerialDbOp<T>(op: () => Promise<T>): Promise<T> {
  const next = _opQueue.then(op, op);
  _opQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (_db) return _db;
  if (_initPromise) return _initPromise;

  _initPromise = (async () => {
    const db = await SQLite.openDatabaseAsync('workorder_pro.db');
    await db.execAsync('PRAGMA journal_mode = WAL;');
    await db.execAsync('PRAGMA foreign_keys = ON;');
    await db.execAsync(SQL_CREATE_MIGRATIONS_TABLE);
    await db.execAsync(SQL_CREATE_WORK_ORDERS_TABLE);
    await db.execAsync(SQL_CREATE_AUDIT_LOGS_TABLE);
    await db.execAsync(SQL_CREATE_SYNC_QUEUE_TABLE);
    await db.execAsync(SQL_CREATE_INDEXES);
    await runMigrations(db);
    _db = db;
    return db;
  })();

  return _initPromise;
}

export async function closeDatabase(): Promise<void> {
  if (_db) {
    await _db.closeAsync();
    _db = null;
    _initPromise = null;
  }
}
