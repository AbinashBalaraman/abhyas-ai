/**
 * SQL for the users / credit ledger / checkout orders domain.
 *
 * This is the ONLY module that knows about SQLite tables. Business logic in
 * `src/lib/billing/*` calls these functions; porting to Neon/Supabase means
 * reimplementing this file (and the `transaction` helper) behind the same
 * function signatures.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getDb, transaction } from './client';

export interface UserRow {
  id: string;
  email: string;
  display_name: string;
  balance: number;
  last_daily_claim: string | null;
  created_at: string;
}

export interface LedgerRow {
  id: number;
  user_id: string;
  delta: number;
  reason: string;
  balance_after: number;
  metadata: string | null;
  created_at: string;
}

export interface OrderRow {
  id: string;
  user_id: string;
  pack_id: string;
  credits: number;
  amount: number;
  currency: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  mode: 'dev' | 'stripe';
  provider_session_id: string | null;
  created_at: string;
  confirmed_at: string | null;
}

export interface DeltaResult {
  ok: boolean;
  balance: number;
  required?: number;
}

export interface DailyResult {
  granted: boolean;
  balance: number;
  amount: number;
}

interface PackInput {
  id: string;
  credits: number;
  amount: number;
  currency: string;
}

function asUser(row: unknown): UserRow | null {
  return (row as UserRow) ?? null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function findUserByEmail(email: string): UserRow | null {
  const row = getDb()
    .prepare('SELECT * FROM users WHERE email = ?')
    .get<UserRow>(normalizeEmail(email));
  return asUser(row);
}

export function getUserById(id: string): UserRow | null {
  const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get<UserRow>(id);
  return asUser(row);
}

export function getOrCreateUser(email: string, displayName: string): UserRow {
  const normalized = normalizeEmail(email);
  return transaction((db) => {
    const existing = db.prepare('SELECT * FROM users WHERE email = ?').get<UserRow>(normalized);
    if (existing) {
      // Keep the newest display name, but never touch the balance here.
      if (existing.display_name !== displayName) {
        db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName, existing.id);
        existing.display_name = displayName;
      }
      return existing;
    }
    const id = randomUUID();
    db.prepare(
      'INSERT INTO users (id, email, display_name, balance) VALUES (?, ?, ?, 0)'
    ).run(id, normalized, displayName);
    return db.prepare('SELECT * FROM users WHERE id = ?').get<UserRow>(id) as UserRow;
  });
}

/** Atomically apply a balance delta. Negative deltas fail if funds are short. */
function applyDeltaTx(
  db: DatabaseSync,
  userId: string,
  delta: number,
  reason: string,
  metadata: unknown = null,
): DeltaResult {
  const user = db.prepare('SELECT balance FROM users WHERE id = ?').get<{ balance: number }>(userId);
  if (!user) throw new Error('User not found');
  const next = user.balance + delta;
  if (next < 0) {
    return { ok: false, balance: user.balance, required: -delta };
  }
  db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(next, userId);
  db.prepare(
    `INSERT INTO credit_ledger (user_id, delta, reason, balance_after, metadata)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    userId,
    delta,
    reason,
    next,
    metadata == null ? null : JSON.stringify(metadata),
  );
  return { ok: true, balance: next };
}

export function applyDelta(
  userId: string,
  delta: number,
  reason: string,
  metadata: unknown = null,
): DeltaResult {
  return transaction((db) => applyDeltaTx(db, userId, delta, reason, metadata));
}

/** Set an exact balance (QA only) via a signed delta, keeping the ledger honest. */
export function setBalance(userId: string, target: number): DeltaResult {
  const current = getUserById(userId)?.balance ?? 0;
  return applyDelta(userId, target - current, 'qa:adjust', { target });
}

/**
 * Idempotent per UTC day. Grants `amount` credits at most once per calendar day.
 */
export function claimDaily(userId: string, amount: number, today: string): DailyResult {
  return transaction((db) => {
    const user = db
      .prepare('SELECT balance, last_daily_claim FROM users WHERE id = ?')
      .get<{ balance: number; last_daily_claim: string | null }>(userId);
    if (!user) throw new Error('User not found');
    if (user.last_daily_claim === today) {
      return { granted: false, balance: user.balance, amount };
    }
    db.prepare('UPDATE users SET last_daily_claim = ? WHERE id = ?').run(today, userId);
    applyDeltaTx(db, userId, amount, 'daily_free', { date: today });
    const balance = (db.prepare('SELECT balance FROM users WHERE id = ?').get<{ balance: number }>(userId) as { balance: number }).balance;
    return { granted: true, balance, amount };
  });
}

export function getLedger(userId: string, limit = 50): LedgerRow[] {
  return getDb()
    .prepare('SELECT * FROM credit_ledger WHERE user_id = ? ORDER BY id DESC LIMIT ?')
    .all<LedgerRow>(userId, limit);
}

export function createOrder(
  userId: string,
  pack: PackInput,
  mode: 'dev' | 'stripe',
  providerSessionId: string | null = null,
): OrderRow {
  const id = randomUUID();
  return transaction((db) => {
    db.prepare(
      `INSERT INTO checkout_orders
        (id, user_id, pack_id, credits, amount, currency, mode, provider_session_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, userId, pack.id, pack.credits, pack.amount, pack.currency, mode, providerSessionId);
    return db.prepare('SELECT * FROM checkout_orders WHERE id = ?').get<OrderRow>(id) as OrderRow;
  });
}

export function getOrderById(id: string): OrderRow | null {
  return asOrder(getDb().prepare('SELECT * FROM checkout_orders WHERE id = ?').get<OrderRow>(id));
}

export function getOrderBySessionId(sessionId: string): OrderRow | null {
  return asOrder(
    getDb()
      .prepare('SELECT * FROM checkout_orders WHERE provider_session_id = ?')
      .get<OrderRow>(sessionId),
  );
}

function asOrder(row: unknown): OrderRow | null {
  return (row as OrderRow) ?? null;
}

/**
 * Confirm an order and grant its credits in one atomic step. Idempotent: a
 * second call returns `alreadyConfirmed` without granting again.
 */
export function confirmOrderAndGrant(
  orderId: string,
  userId: string,
  reason: string,
): { alreadyConfirmed: boolean; balance: number; order: OrderRow } {
  return transaction((db) => {
    const order = db
      .prepare('SELECT * FROM checkout_orders WHERE id = ?')
      .get<OrderRow>(orderId);
    if (!order || order.user_id !== userId) throw new Error('Order not found');
    if (order.status === 'confirmed') {
      const user = db.prepare('SELECT balance FROM users WHERE id = ?').get<{ balance: number }>(userId) as { balance: number };
      return { alreadyConfirmed: true, balance: user.balance, order };
    }
    applyDeltaTx(db, userId, order.credits, reason, { orderId, packId: order.pack_id });
    db.prepare(
      "UPDATE checkout_orders SET status = 'confirmed', confirmed_at = datetime('now') WHERE id = ?"
    ).run(orderId);
    const user = db.prepare('SELECT balance FROM users WHERE id = ?').get<{ balance: number }>(userId) as { balance: number };
    return { alreadyConfirmed: false, balance: user.balance, order };

  });
}
