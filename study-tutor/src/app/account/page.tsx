"use client";

import { useCallback, useEffect, useState, type FormEvent } from 'react';

interface User {
  id: string;
  email: string;
  name: string;
}

interface LedgerEntry {
  id: number;
  delta: number;
  reason: string;
  balance_after: number;
  created_at: string;
}

interface Pack {
  id: string;
  credits: number;
  priceLabel: string;
  usdApprox: string;
  description: string;
}

interface AccountState {
  user: User | null;
  balance: number;
  ledger: LedgerEntry[];
  packs: Pack[];
  dailyGrant: number;
  dailyClaimed: boolean;
  paywallEnabled: boolean;
}

const INITIAL: AccountState = {
  user: null,
  balance: 0,
  ledger: [],
  packs: [],
  dailyGrant: 20,
  dailyClaimed: false,
  paywallEnabled: false,
};

async function api<T>(path: string, options?: RequestInit): Promise<{ status: number; data: T }> {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}) as T);
  return { status: res.status, data };
}

/** Pure fetch of everything the page needs — no component state involved. */
async function fetchAccountState(): Promise<AccountState> {
  const account = await api<Partial<AccountState> & { user: User | null }>('/api/account');
  const base: AccountState = {
    ...INITIAL,
    user: account.data.user ?? null,
    packs: account.data.packs ?? [],
    dailyGrant: account.data.dailyGrant ?? 20,
    paywallEnabled: account.data.paywallEnabled ?? false,
  };
  if (base.user) {
    const credits = await api<Partial<AccountState>>('/api/credits');
    if (credits.status === 200) {
      base.balance = credits.data.balance ?? 0;
      base.ledger = credits.data.ledger ?? [];
      base.dailyClaimed = credits.data.dailyClaimed ?? false;
    }
  }
  return base;
}

export default function AccountPage() {
  const [state, setState] = useState<AccountState>(INITIAL);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      let next = await fetchAccountState();
      setState(next);

      // Stripe returns to /account?checkout=<session id>; confirm once.
      const ref = new URLSearchParams(window.location.search).get('checkout');
      if (next.user && ref && ref !== 'cancelled') {
        const result = await api<{ ok: boolean; credits?: number; error?: string }>(
          '/api/billing/checkout',
          {
            method: 'POST',
            body: JSON.stringify({ action: 'confirm', sessionId: ref }),
          },
        );
        setNotice(
          result.data.ok
            ? `Payment confirmed — ${result.data.credits} credits added.`
            : result.data.error || 'Could not confirm checkout.',
        );
        window.history.replaceState({}, '', '/account');
        next = await fetchAccountState();
        setState(next);
      }
    } catch {
      setNotice('Could not reach the account API.');
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount, state updates in the async callback
    void load();
  }, [load]);

  async function signIn(e: FormEvent) {
    e.preventDefault();
    setBusy('signin');
    setNotice('');
    const result = await api<{ error?: string }>('/api/account', {
      method: 'POST',
      body: JSON.stringify({ action: 'signin', email, name }),
    });
    setBusy('');
    if (result.status >= 400) {
      setNotice(result.data.error || 'Sign in failed.');
      return;
    }
    setEmail('');
    setName('');
    await load();
  }

  async function signOut() {
    setBusy('signout');
    await api('/api/account', { method: 'POST', body: JSON.stringify({ action: 'signout' }) });
    setBusy('');
    setState(INITIAL);
  }

  async function claimDaily() {
    setBusy('claim');
    const result = await api<{ balance?: number; granted?: boolean; error?: string }>('/api/credits', {
      method: 'POST',
      body: JSON.stringify({ action: 'claim-daily' }),
    });
    setBusy('');
    setNotice(result.data.granted ? `Daily ${state.dailyGrant} credits added.` : 'Already claimed today.');
    await load();
  }

  async function buy(pack: Pack) {
    setBusy(pack.id);
    setNotice('');
    const created = await api<{
      orderId?: string;
      mode?: 'dev' | 'stripe';
      url?: string;
      error?: string;
    }>('/api/billing/checkout', {
      method: 'POST',
      body: JSON.stringify({ action: 'create', packId: pack.id }),
    });
    if (created.status >= 400 || !created.data.orderId) {
      setBusy('');
      setNotice(created.data.error || 'Could not start checkout.');
      return;
    }
    if (created.data.mode === 'stripe' && created.data.url) {
      window.location.assign(created.data.url);
      return;
    }
    // DEV MOCK: confirm immediately, no payment credentials required.
    const confirmed = await api<{ ok: boolean; credits?: number; error?: string }>(
      '/api/billing/checkout',
      {
        method: 'POST',
        body: JSON.stringify({ action: 'confirm', orderId: created.data.orderId }),
      },
    );
    setBusy('');
    setNotice(
      confirmed.data.ok
        ? `DEV checkout: ${confirmed.data.credits} credits added (no real payment).`
        : confirmed.data.error || 'Could not confirm checkout.',
    );
    await load();
  }

  return (
    <div className="w-full text-slate-100">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <header className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">Account</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Credits &amp; billing</h1>
          <p className="text-sm text-slate-400">
            Sign in with an email and name — no password, no external service. You get{' '}
            <span className="text-slate-200 font-semibold">{state.dailyGrant} free credits every day</span>.
          </p>
        </header>

        {notice && (
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-200 text-sm px-4 py-3">
            {notice}
          </div>
        )}

        {!loaded ? (
          <div className="text-sm text-slate-500">Loading account…</div>
        ) : !state.user ? (
          <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="font-bold">Sign in to get started</h2>
              <p className="text-sm text-slate-400 mt-1">
                A local account is created on first sign-in. In development this uses a fixed
                signing key; set <code className="text-indigo-300">AUTH_SECRET</code> in production.
              </p>
            </div>
            <form onSubmit={signIn} className="grid sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs text-slate-400">Email</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-indigo-500"
                />
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Display name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-indigo-500"
                />
              </label>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={busy === 'signin'}
                  className="inline-flex min-h-[44px] items-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold text-sm px-5 py-2.5 rounded-xl transition-all"
                >
                  {busy === 'signin' ? 'Signing in…' : 'Sign in'}
                </button>
              </div>
            </form>
          </section>
        ) : (
          <>
            {/* Balance */}
            <section className="grid sm:grid-cols-[1fr_auto] gap-4 items-center bg-slate-900/60 border border-slate-800 rounded-2xl p-6">
              <div>
                <p className="text-sm text-slate-400">Signed in as {state.user.name}</p>
                <p className="text-xs text-slate-500">{state.user.email}</p>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-4xl font-extrabold text-indigo-300">{state.balance}</span>
                  <span className="text-sm text-slate-400">credits</span>
                </div>
              </div>
              <div className="flex flex-col gap-2 sm:items-end">
                <button
                  onClick={claimDaily}
                  disabled={state.dailyClaimed || busy === 'claim'}
                  className="inline-flex min-h-[44px] items-center justify-center bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:hover:bg-emerald-600 text-white font-semibold text-sm px-5 py-2.5 rounded-xl transition-all"
                >
                  {state.dailyClaimed
                    ? `Daily ${state.dailyGrant} claimed ✓`
                    : busy === 'claim'
                      ? 'Claiming…'
                      : `Claim ${state.dailyGrant} daily credits`}
                </button>
                <button
                  onClick={signOut}
                  disabled={busy === 'signout'}
                  className="text-xs text-slate-400 hover:text-slate-200 underline underline-offset-2 disabled:opacity-50"
                >
                  Sign out
                </button>
              </div>
            </section>

            {/* Packs */}
            <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="font-bold">Buy credits</h2>
                <p className="text-xs text-slate-500 mt-1">
                  {state.paywallEnabled
                    ? 'Paywall is ON. Chat = 1 credit, study plan = 1, search-heavy answers = 2.'
                    : 'Paywall is OFF — all features are currently free. Packs are ready for when it is enabled.'}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-800">
                      <th className="py-2 pr-3">Pack</th>
                      <th className="py-2 pr-3">Price</th>
                      <th className="py-2 pr-3">Description</th>
                      <th className="py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {state.packs.map((pack) => (
                      <tr key={pack.id} className="border-b border-slate-800/60 last:border-0">
                        <td className="py-3 pr-3 font-semibold text-slate-100">{pack.credits} credits</td>
                        <td className="py-3 pr-3">
                          <span className="text-indigo-300 font-semibold">{pack.priceLabel}</span>
                          <span className="text-slate-500 text-xs"> {pack.usdApprox}</span>
                        </td>
                        <td className="py-3 pr-3 text-slate-400 text-xs">{pack.description}</td>
                        <td className="py-3 text-right">
                          <button
                            onClick={() => buy(pack)}
                            disabled={busy === pack.id}
                            className="inline-flex min-h-[36px] items-center bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold text-xs px-4 py-2 rounded-lg transition-all"
                          >
                            {busy === pack.id ? 'Working…' : 'Buy'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-slate-500">
                Without <code className="text-indigo-300">STRIPE_SECRET_KEY</code> the Buy button uses a
                DEV MOCK checkout that grants credits on confirm — no real payment is taken.
              </p>
            </section>

            {/* Ledger */}
            <section className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 space-y-3">
              <h2 className="font-bold">Credit history</h2>
              {state.ledger.length === 0 ? (
                <p className="text-sm text-slate-500">No activity yet.</p>
              ) : (
                <ul className="divide-y divide-slate-800/70">
                  {state.ledger.map((entry) => (
                    <li key={entry.id} className="flex items-center justify-between py-2.5 gap-3">
                      <div className="min-w-0">
                        <p className="text-sm text-slate-200 truncate">{entry.reason}</p>
                        <p className="text-[11px] text-slate-500">{entry.created_at}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-sm font-semibold ${entry.delta >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {entry.delta >= 0 ? '+' : ''}{entry.delta}
                        </p>
                        <p className="text-[11px] text-slate-500">→ {entry.balance_after}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <p className="text-xs text-slate-500 leading-relaxed">
              Data is stored locally in SQLite (<code className="text-indigo-300">.data/abhyas.sqlite</code>).
              The storage layer is isolated behind <code className="text-indigo-300">src/lib/db</code>, so it
              can be swapped for Neon/Supabase via <code className="text-indigo-300">DATABASE_URL</code> later.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
