/**
 * Credit business logic. Thin orchestration over the SQL store in
 * `src/lib/db/billing-store.ts`. Server-only.
 */
import 'server-only';
import {
  applyDelta,
  claimDaily,
  getLedger,
  getUserById,
  getOrCreateUser as storeGetOrCreateUser,
  setBalance as storeSetBalance,
  type DeltaResult,
  type DailyResult,
  type LedgerRow,
  type UserRow,
} from '@/lib/db/billing-store';
import { DAILY_FREE_CREDITS } from './config';

export type { DeltaResult, DailyResult, LedgerRow, UserRow };

function todayUTC(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getOrCreateUser(email: string, displayName: string): UserRow {
  return storeGetOrCreateUser(email, displayName);
}

export function getUser(userId: string): UserRow | null {
  return getUserById(userId);
}

export function getBalance(userId: string): number {
  return getUserById(userId)?.balance ?? 0;
}

export function chargeCredits(userId: string, amount: number, reason = 'charge:chat'): DeltaResult {
  return applyDelta(userId, -Math.abs(amount), reason);
}

export function grantCredits(
  userId: string,
  amount: number,
  reason = 'grant:manual',
  metadata: unknown = null,
): DeltaResult {
  return applyDelta(userId, Math.abs(amount), reason, metadata);
}

export function claimDailyFree(userId: string): DailyResult {
  return claimDaily(userId, DAILY_FREE_CREDITS, todayUTC());
}

export function getLedgerForUser(userId: string, limit = 50): LedgerRow[] {
  return getLedger(userId, limit);
}

export function setBalance(userId: string, target: number): DeltaResult {
  return storeSetBalance(userId, Math.max(0, Math.floor(target)));
}

export { todayUTC, DAILY_FREE_CREDITS };
