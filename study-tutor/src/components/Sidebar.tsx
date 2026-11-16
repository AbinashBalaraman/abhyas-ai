"use client";

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import {
  ChatIcon, BookIcon, CalendarIcon, LayersIcon, ChartIcon,
  MenuIcon, XIcon, GraduationCapIcon,
} from './icons';
import { MODEL_OPTIONS, getStoredModel, storeModel, MODEL_CHANGED_EVENT } from '@/lib/ai/models';

const NAV_ITEMS = [
  { href: '/', icon: GraduationCapIcon, label: 'Home' },
  { href: '/chat', icon: ChatIcon, label: 'Chat Tutor' },
  { href: '/chapters', icon: BookIcon, label: 'Chapter Browser' },
  { href: '/study-plan', icon: CalendarIcon, label: 'Study Plan' },
  { href: '/flashcards', icon: LayersIcon, label: 'Flashcards' },
  { href: '/dashboard', icon: ChartIcon, label: 'Dashboard' },
];

const READ_CHAPTERS_KEY = 'abhyas_read_chapters';

export default function Sidebar() {
  const [model, setModel] = useState('openrouter/free');
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setModel(getStoredModel());
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail) setModel(detail);
    };
    window.addEventListener(MODEL_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(MODEL_CHANGED_EVENT, onChange);
  }, []);

  // Close mobile drawer on navigation
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleModelChange = (val: string) => {
    setModel(val);
    storeModel(val);
  };

  const navContent = (
    <>
      <div>
        <a href="/" className="flex items-center gap-2 mb-8 px-2">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/20">
            <GraduationCapIcon className="w-5 h-5" />
          </div>
          <span className="text-lg font-bold bg-gradient-to-r from-white via-slate-100 to-indigo-300 bg-clip-text text-transparent">
            Abhyas AI Tutor
          </span>
        </a>

        <nav className="space-y-1" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <a
                key={item.href}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-indigo-600/15 text-white shadow-inner border border-indigo-500/20'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-indigo-400' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>
      </div>

      <div className="space-y-4 mt-6">
        <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-3 space-y-1.5">
          <label htmlFor="sidebar-model" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">
            AI model (OpenRouter)
          </label>
          <select
            id="sidebar-model"
            value={model}
            onChange={(e) => handleModelChange(e.target.value)}
            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-indigo-300 font-medium focus:outline-none cursor-pointer"
          >
            {MODEL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value} className="bg-slate-950 text-slate-100">
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div className="border-t border-slate-800/60 pt-3 text-[10px] text-slate-600 px-2 space-y-0.5">
          <p>AI via OpenRouter</p>
          <p>Next.js 16 + React 19</p>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="md:hidden flex items-center justify-between px-4 py-3 bg-slate-900/90 border-b border-slate-800/80 shrink-0">
        <a href="/" className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
            <GraduationCapIcon className="w-4 h-4" />
          </div>
          <span className="font-bold text-slate-100">Abhyas AI Tutor</span>
        </a>
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          aria-expanded={mobileOpen}
          className="text-slate-300 hover:text-white p-2 rounded-lg hover:bg-slate-800 transition-colors"
        >
          <MenuIcon className="w-6 h-6" />
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-slate-900 border-r border-slate-800 p-5 flex flex-col justify-between overflow-y-auto">
            <div className="flex justify-end -mt-1 -mr-1">
              <button
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="text-slate-500 hover:text-white p-2 rounded-lg hover:bg-slate-800 transition-colors"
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
