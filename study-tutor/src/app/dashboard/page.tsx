"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { BookIcon, LayersIcon, TargetIcon, ChartIcon } from '@/components/icons';

const READ_KEY = 'abhyas_read_chapters';
const MASTERED_KEY = 'mastered_flashcards';

function loadCount(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export default function Dashboard() {
  const [weakAreas, setWeakAreas] = useState<string[]>([]);
  const [storage, setStorage] = useState<'database' | 'in-memory' | ''>('');
  const [newWeakArea, setNewWeakArea] = useState('');
  const [readCount, setReadCount] = useState(0);
  const [masteredCount, setMasteredCount] = useState(0);
  const [totalChapters, setTotalChapters] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadDashboardData = async () => {
      setIsLoading(true);
      setReadCount(loadCount(READ_KEY));
      setMasteredCount(loadCount(MASTERED_KEY));
      try {
        const [progressRes, chaptersRes] = await Promise.all([
          fetch('/api/progress').catch(() => null),
          fetch('/api/chapters').catch(() => null),
        ]);
        if (progressRes && progressRes.ok) {
          const data = await progressRes.json();
          setWeakAreas(data.weakAreas || []);
          setStorage(data.storage || '');
        }
        if (chaptersRes && chaptersRes.ok) {
          const data = await chaptersRes.json();
          setTotalChapters(data.total || 0);
        }
      } catch (error) {
        console.error('Failed to fetch dashboard data:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadDashboardData();
  }, []);

  const saveWeakAreas = async (updatedAreas: string[]) => {
    setWeakAreas(updatedAreas);
    try {
      const res = await fetch('/api/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'weak_areas', value: updatedAreas })
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.storage) setStorage(data.storage);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('abhyas:weak-areas-updated'));
      }
    } catch (error) {
      console.error('Failed to save weak area:', error);
    }
  };

  const handleAddWeakArea = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = newWeakArea.trim();
    if (!value || weakAreas.includes(value)) return;
    setNewWeakArea('');
    await saveWeakAreas([...weakAreas, value]);
  };

  const handleRemoveWeakArea = async (areaToRemove: string) => {
    await saveWeakAreas(weakAreas.filter(a => a !== areaToRemove));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] bg-slate-950 text-slate-100">
        <div className="w-10 h-10 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" role="status" aria-label="Loading"></div>
      </div>
    );
  }

  const completionPercentage = totalChapters > 0
    ? Math.round((readCount / totalChapters) * 100)
    : 0;

  return (
    <div className="w-full bg-slate-950 text-slate-100 p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="pb-4 border-b border-slate-800">
          <h1 className="text-2xl sm:text-3xl font-extrabold bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
            Your Learning Dashboard
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Your real progress: chapters read, cards mastered and weak areas you track.
            {storage && (
              <span className="text-xs text-slate-500">
                {' '}(weak areas stored: {storage === 'database' ? 'PostgreSQL' : 'in-memory, resets on server restart'})
              </span>
            )}
          </p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col justify-between">
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <BookIcon className="w-4 h-4 text-blue-400" /> Chapters Read
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-4xl font-extrabold text-blue-400">{readCount}</span>
              <span className="text-xs text-slate-500">out of {totalChapters || '—'}</span>
            </div>
            <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden">
              <div
                className="bg-blue-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, completionPercentage)}%` }}
              ></div>
            </div>
            <Link href="/chapters" className="text-[11px] text-indigo-300 hover:text-indigo-200 mt-2">Read chapters →</Link>
          </div>

          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col justify-between">
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <LayersIcon className="w-4 h-4 text-purple-400" /> Cards Mastered
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-4xl font-extrabold text-purple-400">{masteredCount}</span>
              <span className="text-xs text-slate-500">flashcards</span>
            </div>
            <Link href="/flashcards" className="text-[11px] text-indigo-300 hover:text-indigo-200 mt-3">Practice flashcards →</Link>
          </div>

          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col justify-between">
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <TargetIcon className="w-4 h-4 text-emerald-400" /> Syllabus Completion
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-4xl font-extrabold text-emerald-400">{completionPercentage}%</span>
              <span className="text-xs text-slate-500">of chapters read</span>
            </div>
            <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden">
              <div
                className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${completionPercentage}%` }}
              ></div>
            </div>
          </div>

          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col justify-between">
            <div className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <ChartIcon className="w-4 h-4 text-rose-400" /> Weak Areas Tracked
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-4xl font-extrabold text-rose-400">{weakAreas.length}</span>
              <span className="text-xs text-slate-500">topics</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-3">Use them to focus your study plan →</p>
          </div>
        </div>

        {/* Lower panels */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Activity panel — honest empty state (no quiz tracking exists yet) */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <h2 className="font-bold text-lg text-slate-200">Study Activity</h2>
            <div className="flex items-center justify-center p-6 bg-slate-950/40 rounded-xl border border-slate-800/50 text-center">
              <div>
                <p className="text-sm text-slate-400">
                  {readCount === 0 && masteredCount === 0
                    ? 'No activity yet. Read a chapter or master a flashcard and it will show up here.'
                    : `${readCount} chapter${readCount === 1 ? '' : 's'} read · ${masteredCount} flashcard${masteredCount === 1 ? '' : 's'} mastered. Keep going!`}
                </p>
                <p className="text-xs text-slate-500 mt-2">
                  Quiz / mock-test scoring is not implemented yet, so there is no accuracy chart.
                </p>
                <div className="flex flex-wrap justify-center gap-2 mt-4">
                  <Link href="/chapters" className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg transition-colors">Browse chapters</Link>
                  <Link href="/chat" className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg transition-colors">Ask the tutor</Link>
                </div>
              </div>
            </div>
          </div>

          {/* Weak Areas Panel */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col justify-between space-y-4">
            <div>
              <h2 className="font-bold text-lg text-slate-200 mb-1">Active Gaps & Weak Areas</h2>
              <p className="text-xs text-slate-500">Add topics you struggle with, then use them as focus in the Study Planner.</p>
            </div>

            <div className="flex-1 min-h-24 max-h-40 overflow-y-auto space-y-1.5 pr-1 py-1">
              {weakAreas.length === 0 ? (
                <div className="text-xs text-slate-500 text-center py-6">
                  No weak areas tracked yet.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {weakAreas.map((area, index) => (
                    <span
                      key={index}
                      className="bg-rose-500/10 border border-rose-500/20 text-rose-300 px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm"
                    >
                      <span>{area}</span>
                      <button
                        onClick={() => handleRemoveWeakArea(area)}
                        className="text-rose-500 hover:text-rose-300 transition-colors font-bold select-none cursor-pointer"
                        title={`Remove ${area}`}
                        aria-label={`Remove ${area}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleAddWeakArea} className="flex gap-2">
              <input
                type="text"
                placeholder="e.g. Percentage Shortcuts, Modern History"
                aria-label="New weak area"
                value={newWeakArea}
                onChange={(e) => setNewWeakArea(e.target.value)}
                className="flex-1 min-w-0 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors"
              />
              <button
                type="submit"
                disabled={!newWeakArea.trim()}
                className="bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 text-white font-semibold text-xs px-4 py-2 rounded-xl transition-all cursor-pointer min-h-[44px] sm:min-h-0"
              >
                Add Gap
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
