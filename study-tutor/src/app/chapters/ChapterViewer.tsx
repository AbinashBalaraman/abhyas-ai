"use client";

import { useState, useEffect } from 'react';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import { CheckIcon, XIcon } from '@/components/icons';

interface Chapter {
  id: string;
  title: string;
  subject: string;
  path: string;
  contentPath: string;
}

interface ChapterViewerProps {
  chapters: Chapter[];
  subjects: string[];
}

const READ_KEY = 'abhyas_read_chapters';

function loadReadIds(): string[] {
  try {
    const raw = localStorage.getItem(READ_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function ChapterViewer({ chapters, subjects }: ChapterViewerProps) {
  const [activeSubject, setActiveSubject] = useState('All');
  const [selectedChapter, setSelectedChapter] = useState<Chapter | null>(null);
  const [content, setContent] = useState('');
  const [loadError, setLoadError] = useState('');
  const [isLoadingContent, setIsLoadingContent] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [readIds, setReadIds] = useState<string[]>([]);

  useEffect(() => {
    // localStorage is an external store: defer hydration by a microtask so
    // the effect body does not trigger a synchronous cascading render.
    queueMicrotask(() => setReadIds(loadReadIds()));
  }, []);

  // Close modal on Escape
  useEffect(() => {
    if (!selectedChapter) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedChapter(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedChapter]);

  const filteredChapters = chapters.filter(ch => {
    const matchesSubject = activeSubject === 'All' || ch.subject === activeSubject;
    const matchesSearch = !searchQuery ||
      ch.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ch.subject.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesSubject && matchesSearch;
  });

  const handleChapterClick = async (chapter: Chapter) => {
    setSelectedChapter(chapter);
    setIsLoadingContent(true);
    setContent('');
    setLoadError('');

    try {
      const res = await fetch(`/api/chapters/${encodeURIComponent(chapter.id)}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.content) {
        setContent(data.content);
        // Mark as read (drives dashboard progress)
        setReadIds((prev) => {
          if (prev.includes(chapter.id)) return prev;
          const next = [...prev, chapter.id];
          try { localStorage.setItem(READ_KEY, JSON.stringify(next)); } catch {}
          return next;
        });
      } else {
        setLoadError(data.error || 'Failed to load chapter content.');
      }
    } catch {
      setLoadError('Error loading chapter content. Is the dev server running?');
    } finally {
      setIsLoadingContent(false);
    }
  };

  return (
    <>
      {/* Subject Filter + Search */}
      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveSubject('All')}
            className={`px-3 py-2 sm:py-1.5 min-h-[44px] sm:min-h-0 inline-flex items-center rounded-full text-xs font-semibold border transition-all cursor-pointer ${
              activeSubject === 'All'
                ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg shadow-indigo-500/20'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            All Subjects
          </button>
          {subjects.map(subject => (
            <button
              key={subject}
              onClick={() => setActiveSubject(subject)}
              className={`px-3 py-2 sm:py-1.5 min-h-[44px] sm:min-h-0 inline-flex items-center rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                activeSubject === subject
                  ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg shadow-indigo-500/20'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              {subject}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="Search chapters..."
          aria-label="Search chapters"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
        />
        <p className="text-xs text-slate-500">
          {readIds.length} of {chapters.length} chapters read
        </p>
      </div>

      {/* Chapter Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredChapters.map(chapter => {
          const isRead = readIds.includes(chapter.id);
          const isSelected = selectedChapter?.id === chapter.id;
          return (
            <div
              key={chapter.id}
              onClick={() => handleChapterClick(chapter)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleChapterClick(chapter); } }}
              className={`bg-slate-900/60 border rounded-xl p-4 cursor-pointer transition-all hover:shadow-lg hover:border-indigo-500/30 ${
                isSelected
                  ? 'border-indigo-500/50 shadow-lg shadow-indigo-500/10'
                  : 'border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold text-sm text-slate-100 mb-1 line-clamp-2">{chapter.title}</h3>
                {isRead && (
                  <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">
                    <CheckIcon className="w-3 h-3" /> Read
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">{chapter.subject}</p>
            </div>
          );
        })}
      </div>

      {filteredChapters.length === 0 && (
        <div className="text-center py-20 text-slate-500">
          <p>{chapters.length === 0 ? 'No chapters found on disk (books/ directory missing).' : 'No chapters found matching your search.'}</p>
        </div>
      )}

      {/* Chapter Content Modal */}
      {selectedChapter && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setSelectedChapter(null)}
          role="dialog"
          aria-modal="true"
          aria-label={selectedChapter.title}
        >
          <div
            className="bg-slate-950 border border-slate-800 rounded-2xl max-w-4xl w-full max-h-[85vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-slate-800 shrink-0">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-slate-100 truncate">{selectedChapter.title}</h2>
                <p className="text-xs text-indigo-400 mt-0.5">{selectedChapter.subject}</p>
              </div>
              <button
                onClick={() => setSelectedChapter(null)}
                aria-label="Close chapter"
                className="text-slate-500 hover:text-white w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                <XIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="overflow-y-auto p-6 flex-1">
              {isLoadingContent ? (
                <div className="flex items-center justify-center py-20" role="status" aria-label="Loading chapter">
                  <div className="w-8 h-8 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin"></div>
                </div>
              ) : loadError ? (
                <div className="text-center py-16 text-slate-400">
                  <p className="font-semibold text-slate-200">Could not load this chapter</p>
                  <p className="text-sm mt-1">{loadError}</p>
                  <button
                    onClick={() => handleChapterClick(selectedChapter)}
                    className="mt-4 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4 py-2 rounded-lg transition-all cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div className="w-full text-slate-300 leading-relaxed">
                  <MarkdownRenderer content={content} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
