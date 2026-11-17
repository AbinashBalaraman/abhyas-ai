/**
 * Server-only SQLite client.
 *
 * Uses Node 22's built-in `node:sqlite` (`DatabaseSync`) — no native npm package,
 * no external service. The database file lives at `<app>/.data/abhyas.sqlite`.
 *
 * All SQL for the users / credits / orders domain lives in this folder so the
 * storage engine can later be replaced (e.g. Neon/Supabase over DATABASE_URL)
 * without touching the API routes or business logic.
 */
import 'server-only';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.join(process.cwd(), '.data');
export const DATABASE_PATH = path.join(DATA_DIR, 'abhyas.sqlite');

let _db: DatabaseSync | undefined;

function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      balance INTEGER NOT NULL DEFAULT 0,
      last_daily_claim TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS credit_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      balance_after INTEGER NOT NULL,
      metadata TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_credit_ledger_user
      ON credit_ledger (user_id, id DESC);

    CREATE TABLE IF NOT EXISTS checkout_orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pack_id TEXT NOT NULL,
      credits INTEGER NOT NULL,
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      mode TEXT NOT NULL DEFAULT 'dev',
      provider_session_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      confirmed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_checkout_orders_session
      ON checkout_orders (provider_session_id);
  `);
}

/**
 * Lazily open the singleton connection. Schema creation is idempotent, so it
 * is safe for Next.js dev hot-reloads to call this more than once per process.
 */
export function getDb(): DatabaseSync {
  if (_db) return _db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DATABASE_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  initializeSchema(db);
  _db = db;
  return db;
}

/**
 * Run `fn` inside an IMMEDIATE transaction so balance reads/writes are
 * serialized across concurrent chat requests. BEGIN IMMEDIATE acquires the
 * write lock up front, which is what makes "check then charge" atomic.
 */
export function transaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure (e.g. transaction already aborted)
    }
    throw error;
  }
}

/** Test helper: close the connection so a fresh file/schema can be reopened. */
export function closeDb(): void {
  if (_db) {
    try {
      _db.close();
    } catch {
      // ignore
    }
    _db = undefined;
  }
}
