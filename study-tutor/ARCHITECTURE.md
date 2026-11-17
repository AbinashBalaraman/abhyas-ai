# Abhyas AI — Architecture

## Layers

```
UI (app/*, components/*)
  │  fetch()
  ▼
API route handlers (app/api/*)        ← auth guard, paywall pre-check
  │
  ▼
Supervisor / gateway (lib/ai/core/*, lib/ai/rag.ts, openrouter.ts)
  │
  ▼
Providers (OpenRouter models, TinyFish web search, Dots fallback, local chapters)
```

Cross-cutting, server-only libraries sit beside these layers:

- `src/lib/auth/session.ts` — signed session cookies (HMAC-SHA256).
- `src/lib/billing/*` — credit costs, packs, paywall flag, checkout.
- `src/lib/db/*` — all persistence SQL, behind one client.

The AI pipeline (supervisor, workers, gateway, providers) is untouched by billing. Charges happen in the route handlers before/after the existing pipeline, so a provider failure never costs the user.

## Data model (SQLite, `study-tutor/.data/abhyas.sqlite`)

Node 22's built-in `node:sqlite` (`DatabaseSync`) is used — no native npm install, no external service. WAL mode + `BEGIN IMMEDIATE` transactions make balance updates atomic under concurrent requests.

- **users** — `id` (UUID), `email` (unique, normalised), `display_name`, `balance`, `last_daily_claim` (UTC `YYYY-MM-DD`), `created_at`.
- **credit_ledger** — append-only `delta`, `reason`, `balance_after`, `metadata`, `created_at`. The `users.balance` column is a cached total kept in lockstep with the ledger inside the same transaction.
- **checkout_orders** — `pack_id`, `credits`, `amount` (minor units), `currency`, `status`, `mode` (`dev`/`stripe`), `provider_session_id`, timestamps.

Chat history and progress still use the pre-existing store in `src/lib/db/index.ts` (Postgres when `DATABASE_URL` is set, otherwise in-memory). Chapters are always read from the books directory on disk.

## Credits flow

1. Sign-in (`POST /api/account`, `action: signin`) creates/loads a local user and grants the daily free credits (idempotent per UTC day). A signed HttpOnly cookie is returned.
2. `GET /api/credits` returns balance, daily-claim status and ledger; it also attempts the (idempotent) daily claim. `GET /api/account` returns identity, packs and paywall state.
3. With the paywall on, `/api/chat` and `/api/study-plan` check the balance **before** calling the AI. If short they return HTTP 402 `{error:'Insufficient credits', code:'INSUFFICIENT_CREDITS', balance, required}`.
4. Credits are charged **after** a successful answer/plan, so 502s and other failures cost nothing. Chat = 1, study plan = 1, search-heavy chat = 2 (keyword heuristic in `billing/config.ts`, single source of truth).
5. Daily free = 20 credits/day. Packs: 100 for ₹49 (≈ $1), 500 for ₹199.
6. Checkout (`POST /api/billing/checkout`): `create` then `confirm`. `confirm` grants credits atomically and is idempotent.

## Paywall modes

- **Off (default)** — `PAYWALL_ENABLED` unset/false. No balance checks or charges; behaviour is identical to the pre-paywall app. QA can force it on for one request with header `x-qa-paywall: 1`.
- **Daily-free only** — paywall on, `STRIPE_SECRET_KEY` unset. Users run on the 20/day grant; Buy uses a **DEV MOCK** that grants credits on confirm with no real payment. This is the zero-credential mode.
- **Stripe** — set `STRIPE_SECRET_KEY`. `create` opens a real Stripe Checkout session; `confirm` retrieves the session and only grants when `payment_status === 'paid'`. Set `APP_URL` (or `NEXT_PUBLIC_APP_URL`) to the public origin for return URLs. A production deployment should also register a Stripe webhook that calls `confirmCheckout` to cover abandoned-return cases.

### QA-only helpers (development only)

`POST /api/account` with `action: qa-set-balance` (`{balance: 0}`) or `qa-grant` (`{amount, reason}`) adjusts a signed-in test user's balance for verification. These return 403 when `NODE_ENV === 'production'`. They are not a payment path.

## Swapping SQLite for Neon/Supabase

All SQL lives in `src/lib/db/billing-store.ts`, and transactions in `src/lib/db/client.ts`. Business logic (`src/lib/billing/*`) and API routes call only these function signatures. To port:

1. Point `DATABASE_URL` at Postgres/Neon/Supabase.
2. Reimplement `client.ts` (`getDb`/`transaction`) and `billing-store.ts` with `pg` (available as a dependency), keeping the same exported types/functions. Use `SELECT … FOR UPDATE` for the atomic balance update.
3. Move `users`, `credit_ledger`, `checkout_orders` to the managed database and backfill from the SQLite file if needed.

No route or UI change is required. Until that port is done, `DATABASE_URL` affects only the legacy chat/progress store, **not** credits — the credit database is always local SQLite.

## Security notes

- Session cookies are HMAC-SHA256 signed, `HttpOnly`, `SameSite=Lax`, `Secure` in production, 30-day expiry. `AUTH_SECRET` must be set to a long random value in production; the fallback constant is clearly labelled dev-only and a warning is logged (never the secret itself).
- This is **passwordless by design**: anyone who knows an email can sign in as that identity. That is acceptable for a local/dev tool, but production needs a real identity provider (magic link, OAuth, etc.) or the email-claim step becomes an account-takeover vector.
- No secrets are logged or committed. `.env.local` and `.data/` are gitignored.
- `chargeCredits` refuses negative balances inside a single transaction; `confirmOrderAndGrant` is idempotent so a retried webhook/callback cannot double-grant.

## Going live — ordered steps

1. Set `AUTH_SECRET`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, and optionally `TINYFISH_API_KEY`.
2. Replace dev sign-in with a real identity provider (see Security notes).
3. Set `PAYWALL_ENABLED=1`.
4. Set `STRIPE_SECRET_KEY` and `APP_URL`; run Stripe in live mode and add a webhook that calls `confirmCheckout`.
5. Port `src/lib/db` to Neon/Supabase via `DATABASE_URL` and run the schema there; migrate/retire the local SQLite file.
6. Add rate limiting and per-IP quotas at the edge — credit checks are application-level, not a DDoS defence.

Honest status: local users, credits, daily grant, idempotent checkout and the dev-mock paywall are fully functional with **zero credentials**. Real payments, real identity and managed-database persistence require the production items above.
