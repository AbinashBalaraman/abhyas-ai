"use client";

/**
 * Small balance badge. Drop it anywhere in the chat UI:
 *   import CreditsBadge from '@/components/CreditsBadge';
 *   <CreditsBadge />
 * It fetches the current balance on mount and after `credits:updated` events,
 * so a purchase or daily claim elsewhere refreshes it without a page reload.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

interface Props {
  className?: string;
}

export default function CreditsBadge({ className = '' }: Props) {
  const [balance, setBalance] = useState<number | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/credits', { cache: 'no-store' });
      if (res.status === 401) {
        setSignedIn(false);
        setBalance(null);
        return;
      }
      const data = (await res.json()) as { balance?: number };
      setSignedIn(true);
      setBalance(typeof data.balance === 'number' ? data.balance : null);
    } catch {
      setBalance(null);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch on mount, state updates in the async callback
    void load();
    const onUpdate = () => void load();
    window.addEventListener('credits:updated', onUpdate);
    return () => window.removeEventListener('credits:updated', onUpdate);
  }, [load]);

  if (!signedIn) {
    return (
      <Link
        href="/account"
        className={`inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-xs font-medium text-slate-300 hover:border-indigo-500/50 hover:text-indigo-200 transition-colors ${className}`}
        title="Sign in to get daily free credits"
      >
        <span aria-hidden>◈</span> Sign in for credits
      </Link>
    );
  }

  return (
    <Link
      href="/account"
      className={`inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-200 hover:border-indigo-400/60 transition-colors ${className}`}
      title="Your credit balance — manage credits on the account page"
    >
      <span aria-hidden>◈</span>
      {balance === null ? '…' : balance}
      <span className="font-normal text-indigo-300/70">credits</span>
    </Link>
  );
}
