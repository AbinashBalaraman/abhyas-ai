import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth/session';
import { confirmCheckout, createCheckout } from '@/lib/billing/checkout';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: 'Sign in required', code: 'AUTH_REQUIRED' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    // fall back to query params below
  }

  const action = String(body.action || 'create');

  try {
    if (action === 'create') {
      const packId = String(body.packId || '');
      if (!packId) {
        return NextResponse.json({ error: 'packId is required' }, { status: 400 });
      }
      const result = await createCheckout(session.id, packId);
      return NextResponse.json(result);
    }

    if (action === 'confirm') {
      const { searchParams } = new URL(request.url);
      const ref = String(
        body.orderId || body.sessionId || searchParams.get('checkout') || ''
      );
      const result = await confirmCheckout(session.id, ref);
      if (!result.ok) {
        return NextResponse.json(result, { status: 402 });
      }
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 },
    );
  }
}
