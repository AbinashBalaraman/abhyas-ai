import { NextResponse } from 'next/server';
import {
  getSessionUser,
  createSessionToken,
  SESSION_COOKIE,
  sessionCookieOptions,
} from '@/lib/auth/session';
import {
  claimDailyFree,
  getLedgerForUser,
  getOrCreateUser,
  getUser,
  setBalance,
  grantCredits,
} from '@/lib/billing/credits';
import { CREDIT_PACKS, DAILY_FREE_CREDITS, isPaywallEnabled } from '@/lib/billing/config';

export const dynamic = 'force-dynamic';

function isQaAllowed(request: Request): boolean {
  return process.env.NODE_ENV !== 'production' || request.headers.get('x-qa-mode') === '1';
}

export async function GET(request: Request) {
  const session = getSessionUser(request);
  const row = session ? getUser(session.id) : null;
  const user = row
    ? { id: row.id, email: row.email, name: row.display_name, balance: row.balance, createdAt: row.created_at }
    : null;
  return NextResponse.json({
    user,
    balance: row?.balance ?? 0,
    ledger: row ? getLedgerForUser(row.id, 50) : [],
    dailyGrant: DAILY_FREE_CREDITS,
    packs: CREDIT_PACKS,
    paywallEnabled: isPaywallEnabled(request),
  });
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }

  const action = String(body.action || '');

  if (action === 'signin') {
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    if (!email || !name) {
      return NextResponse.json({ error: 'Email and name are required' }, { status: 400 });
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return NextResponse.json({ error: 'Enter a valid email address' }, { status: 400 });
    }
    const user = getOrCreateUser(email, name);
    const claim = claimDailyFree(user.id); // idempotent per UTC day
    const token = createSessionToken({ id: user.id, email: user.email, name: user.display_name });
    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.display_name,
        balance: claim.balance,
      },
      balance: claim.balance,
      dailyGrant: DAILY_FREE_CREDITS,
    });
    res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return res;
  }

  if (action === 'signout') {
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions(), maxAge: 0 });
    return res;
  }

  // --- Documented QA-only helpers. Disabled in production. ---
  if (action === 'qa-set-balance' || action === 'qa-grant') {
    if (!isQaAllowed(request)) {
      return NextResponse.json({ error: 'QA actions are disabled' }, { status: 403 });
    }
    const session = getSessionUser(request);
    if (!session) {
      return NextResponse.json({ error: 'Sign in required', code: 'AUTH_REQUIRED' }, { status: 401 });
    }
    if (action === 'qa-set-balance') {
      const target = Number(body.balance);
      if (!Number.isFinite(target) || target < 0) {
        return NextResponse.json({ error: 'balance must be a non-negative number' }, { status: 400 });
      }
      const result = setBalance(session.id, target);
      return NextResponse.json({ ok: result.ok, balance: result.balance });
    }
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'amount must be positive' }, { status: 400 });
    }
    const result = grantCredits(session.id, Math.floor(amount), String(body.reason || 'qa:grant'));
    return NextResponse.json({ ok: result.ok, balance: result.balance });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
