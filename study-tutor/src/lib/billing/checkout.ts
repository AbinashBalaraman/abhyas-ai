/**
 * Checkout orchestration: real Stripe Checkout when STRIPE_SECRET_KEY is set,
 * otherwise a DEV MOCK that grants credits on confirm. Importing Stripe is
 * safe without a key — the client is only constructed when a key exists, so
 * neither boot nor tests need any external credential.
 */
import 'server-only';
import Stripe from 'stripe';
import {
  confirmOrderAndGrant,
  createOrder as storeCreateOrder,
  getOrderById,
  getOrderBySessionId,
  type OrderRow,
} from '@/lib/db/billing-store';
import { CREDIT_PACKS } from './config';

export interface CheckoutCreated {
  orderId: string;
  mode: 'dev' | 'stripe';
  url: string;
  credits: number;
  amount: number;
  currency: string;
}

export interface CheckoutConfirmed {
  ok: boolean;
  balance: number;
  credits: number;
  mode: 'dev' | 'stripe';
  alreadyConfirmed: boolean;
  code?: string;
  error?: string;
}

function stripeClient(): Stripe | null {
  const key = (process.env.STRIPE_SECRET_KEY || '').trim();
  return key ? new Stripe(key) : null;
}

function appUrl(): string {
  return (process.env.APP_URL || '').trim() || 'http://localhost:3100';
}

export async function createCheckout(userId: string, packId: string): Promise<CheckoutCreated> {
  const pack = CREDIT_PACKS.find((p) => p.id === packId);
  if (!pack) throw new Error('Unknown credit pack');

  const stripe = stripeClient();
  let mode: 'dev' | 'stripe' = 'dev';
  let providerSessionId: string | null = null;
  let url = '';

  if (stripe) {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: userId,
      line_items: [
        {
          price_data: {
            currency: pack.currency,
            unit_amount: pack.amount,
            product_data: { name: `${pack.credits} Abhyas AI credits` },
          },
          quantity: 1,
        },
      ],
      success_url: `${appUrl()}/account?checkout={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl()}/account?checkout=cancelled`,
      metadata: { userId, packId: pack.id, credits: String(pack.credits) },
    });
    mode = 'stripe';
    providerSessionId = session.id;
    url = session.url || `${appUrl()}/account`;
  }

  const order = storeCreateOrder(userId, pack, mode, providerSessionId);
  if (mode === 'dev') url = `/account?checkout=${order.id}`;

  return {
    orderId: order.id,
    mode,
    url,
    credits: pack.credits,
    amount: pack.amount,
    currency: pack.currency,
  };
}

function findOrder(ref: string, userId: string): OrderRow | null {
  const byId = getOrderById(ref);
  if (byId && byId.user_id === userId) return byId;
  const bySession = getOrderBySessionId(ref);
  if (bySession && bySession.user_id === userId) return bySession;
  return null;
}

/**
 * Confirm a checkout and grant credits atomically (idempotent).
 * `ref` may be an internal order id or a Stripe Checkout Session id.
 */
export async function confirmCheckout(userId: string, ref: string): Promise<CheckoutConfirmed> {
  if (!ref) throw new Error('orderId is required');
  const order = findOrder(ref, userId);
  if (!order) throw new Error('Order not found');

  if (order.status === 'confirmed') {
    const result = confirmOrderAndGrant(order.id, userId, `purchase:${order.pack_id}`);
    return {
      ok: true,
      balance: result.balance,
      credits: order.credits,
      mode: order.mode,
      alreadyConfirmed: true,
    };
  }

  if (order.mode === 'stripe') {
    const stripe = stripeClient();
    if (!stripe) {
      return {
        ok: false,
        balance: 0,
        credits: order.credits,
        mode: order.mode,
        alreadyConfirmed: false,
        code: 'STRIPE_NOT_CONFIGURED',
        error: 'Stripe is not configured',
      };
    }
    const session = await stripe.checkout.sessions.retrieve(
      order.provider_session_id as string,
    );
    if (session.payment_status !== 'paid') {
      return {
        ok: false,
        balance: 0,
        credits: order.credits,
        mode: order.mode,
        alreadyConfirmed: false,
        code: 'PAYMENT_PENDING',
        error: 'Payment not completed',
      };
    }
  }

  const result = confirmOrderAndGrant(order.id, userId, `purchase:${order.pack_id}`);
  return {
    ok: true,
    balance: result.balance,
    credits: order.credits,
    mode: order.mode,
    alreadyConfirmed: result.alreadyConfirmed,
  };
}
