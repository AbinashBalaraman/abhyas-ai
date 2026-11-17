"use client";

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ChatIcon, BookIcon, CalendarIcon, LayersIcon, ChartIcon,
  MenuIcon, XIcon, GraduationCapIcon,
} from './icons';
import ModelPicker from './ModelPicker';
import CreditsBadge from './CreditsBadge';

const NAV_ITEMS = [
  { href: '/', label: 'Home', icon: GraduationCapIcon },
  { href: '/chat', label: 'Ask Tutor', icon: ChatIcon },
  { href: '/chapters', label: 'Chapters', icon: BookIcon },
  { href: '/study-plan', label: 'Study Plan', icon: CalendarIcon },
  { href: '/flashcards', label: 'Flashcards', icon: LayersIcon },
  { href: '/dashboard', label: 'Progress', icon: ChartIcon },
];

export default function Sidebar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const wasOpenRef = useRef(false);

  // Close mobile menu on route change
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional reset on navigation
    setMobileOpen(false);
  }, [pathname]);

  // Focus management, Escape close, and focus trap for mobile menu
  useEffect(() => {
    if (mobileOpen) {
      wasOpenRef.current = true;
      const panel = panelRef.current;
      const focusable = panel?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
      );
      (focusable && focusable.length > 0 ? focusable[0] : panel)?.focus();
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      menuButtonRef.current?.focus();
    }
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileOpen(false);
        return;
      }
      if (e.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => !el.hasAttribute('disabled') && el.tabIndex !== -1);
      if (focusable.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (active === first || !panel.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="mb-8">
        <Link href="/" className="flex items-center gap-2.5 mb-1" onClick={() => setMobileOpen(false)}>
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
            <GraduationCapIcon className="w-4 h-4" />
          </div>
          <span className="font-bold text-slate-100">Abhyas AI Tutor</span>
        </Link>
        <p className="text-[11px] text-slate-500 mt-1.5 pl-1">Your AI study companion</p>
      </div>

      <nav className="flex flex-col gap-0.5 flex-1">
        {NAV_ITEMS.map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                active
                  ? 'bg-indigo-600/15 text-white shadow-inner shadow-indigo-500/5'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Icon className={`w-[18px] h-[18px] ${active ? 'text-indigo-400' : 'text-slate-500'}`} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-800/60 pt-4 mt-4 space-y-3">
        <div className="space-y-1.5 px-1">
          <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
            Credits
          </label>
          <CreditsBadge className="w-full justify-start" />
          <p className="text-[10px] text-slate-600 px-1">20 free credits daily · top up on the account page</p>
        </div>

        <div className="space-y-1.5 px-1">
          <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
            AI Model
          </label>
          <ModelPicker id="sidebar-model" />
        </div>

        <div className="border-t border-slate-800/60 pt-3 text-[10px] text-slate-600 px-2 space-y-0.5">
          <p>AI via OpenRouter</p>
          <p>Next.js 16 + React 19</p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-40 bg-slate-900/95 border-b border-slate-800 backdrop-blur-md flex items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
            <GraduationCapIcon className="w-4 h-4" />
          </div>
          <span className="font-bold text-slate-100">Abhyas AI Tutor</span>
        </Link>
        <button
          ref={menuButtonRef}
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          aria-expanded={mobileOpen}
          className="text-slate-300 hover:text-white p-2 rounded-lg hover:bg-slate-800 transition-colors min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
        >
          <MenuIcon className="w-6 h-6" />
        </button>
      </div>

      {/* Mobile menu overlay */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside
            ref={panelRef}
            tabIndex={-1}
            className="absolute left-0 top-0 bottom-0 w-72 bg-slate-900 border-r border-slate-800 p-5 shadow-2xl animate-slide-in overflow-y-auto outline-none"
          >
            <div className="flex justify-end mb-2">
              <button
                onClick={() => setMobileOpen(false)}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition-colors min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
                aria-label="Close menu"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>
            {navContent}
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-64 shrink-0 bg-slate-900/90 border-r border-slate-800/80 p-5 flex-col justify-between shadow-2xl">
        {navContent}
      </aside>
    </>
  );
}
