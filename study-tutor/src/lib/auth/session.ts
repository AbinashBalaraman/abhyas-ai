/**
 * Dev-friendly, credential-free user identity.
 *
 * An email + display name are exchanged for a signed, HttpOnly session cookie.
 * There is no external identity provider and no email sending. In production,
 * set AUTH_SECRET to a long random value; when unset we use a clearly-labelled
 * fixed development secret so the app still boots with ZERO configuration.
 */
import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

const DEV_SECRET = 'ABHYAS-DEV-ONLY-INSECURE-AUTH-SECRET-change-me-before-production';
export const SESSION_COOKIE = 'abhyas_session';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days, seconds

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

interface SessionPayload extends SessionUser {
  iat: number;
  exp: number;
}

let warned = false;
function getAuthSecret(): string {
  const configured = (process.env.AUTH_SECRET || '').trim();
  if (configured) return configured;
  if (!warned && process.env.NODE_ENV !== 'test') {
    warned = true;
    // Never log the secret itself — only that the fallback is in use.
    console.warn('[auth] AUTH_SECRET is not set; using the fixed DEVELOPMENT fallback. Set a long random AUTH_SECRET in production.');
  }
  return DEV_SECRET;
}

function sign(body: string): string {
  return createHmac('sha256', getAuthSecret()).update(body).digest('base64url');
}

export function createSessionToken(user: SessionUser): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    id: user.id,
    email: user.email,
    name: user.name,
    iat: now,
    exp: now + SESSION_MAX_AGE,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifySessionToken(token: string | undefined | null): SessionUser | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.id || !payload.email || typeof payload.exp !== 'number') return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return { id: payload.id, email: payload.email, name: payload.name || payload.email };
  } catch {
    return null;
  }
}

function parseCookieHeader(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx < 0) continue;
    const key = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }
  return out;
}

/** Read and verify the session from a Request's Cookie header. */
export function getSessionUser(request: Request): SessionUser | null {
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  return verifySessionToken(cookies[SESSION_COOKIE]);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_MAX_AGE,
    secure: process.env.NODE_ENV === 'production',
  };
}
