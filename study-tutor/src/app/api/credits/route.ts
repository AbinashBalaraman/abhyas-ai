import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth/session';
import {
  claimDailyFree,
  getLedgerForUser,
  getUser,
  todayUTC,
} from '@/lib/billing/credits';
import { CREDIT_PACKS, DAILY_FREE_CREDITS, isPaywallEnabled } from '@/lib/billing/config';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: 'Sign in required', code: 'AUTH_REQUIRED' }, { status: 401 });
  }

  // Idempotent: grants today's free credits at most once per UTC day.
  const claim = claimDailyFree(session.id);
  const row = getUser(session.id);
  const balance = row?.balance ?? claim.balance;

  return NextResponse.json({
    user: {
      id: session.id,
      email: session.email,
      name: session.name,
    },
    balance,
    dailyGrant: DAILY_FREE_CREDITS,
    dailyClaimed: row?.last_daily_claim === todayUTC(),
    ledger: getLedgerForUser(session.id, 50),
    packs: CREDIT_PACKS,
    paywallEnabled: isPaywallEnabled(request),
  });
}

export async function POST(request: Request) {
  const session = getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: 'Sign in required', code: 'AUTH_REQUIRED' }, { status: 401 });
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    // empty body is fine for claim-daily
  }
  if (String(body.action || 'claim-daily') === 'claim-daily') {
    const result = claimDailyFree(session.id);
    const row = getUser(session.id);
    return NextResponse.json({
      ok: true,
      granted: result.granted,
      amount: result.amount,
      balance: row?.balance ?? result.balance,
      dailyClaimed: row?.last_daily_claim === todayUTC(),
    });
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
