"use client";

import { useState, useEffect, useRef } from 'react';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import { getStoredModel } from '@/lib/ai/models';
import { PlusIcon } from '@/components/icons';

interface WebSourceLink {
  title: string;
  url: string;
  snippet?: string;
  provider?: string;
  publishedDate?: string;
  citation?: number;
}

function sourceDomain(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'link'; }
}

interface ChatMessage {
  role: 'user' | 'ai';
  content: string;
  sources?: Array<{title: string; subject: string; path: string}>;
  webSources?: WebSourceLink[];
  model?: string;
  isError?: boolean;
}

const EXAMPLE_PROMPTS = [
  'Derive the compound interest formula and solve: Rs 10,000 at 10% p.a. for 2 years.',
  'If 6 workers can finish a job in 12 days, in how many days can 8 workers finish it? Show reasoning.',
  'Who is known as the Father of the Indian Constitution, and why?',
];

export default function ChatPage() {
  const [question, setQuestion] = useState('');
  const [sessionId, setSessionId] = useState<string>('');
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Model choice lives ONLY in the shared ModelPicker (sidebar / mobile
  // drawer) — read the stored value fresh at submit time; no duplicate picker here.

  // Initialize unique browser session ID and load session chat history
  useEffect(() => {
    let sid = '';
    try {
      sid = localStorage.getItem('abhyas_session_id') || '';
      if (!sid) {
        sid = 'sess_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now();
        localStorage.setItem('abhyas_session_id', sid);
      }
    } catch {
      sid = 'sess_' + Date.now();
    }
    setSessionId(sid);

    // AbortController: on navigation/unmount/reload the in-flight history
    // fetch is cancelled deliberately. That abort is harmless (server still
    // returned 200 in dev.log) and must not surface as a failed request /
    // console error — ignore AbortError, only log real failures.
    const controller = new AbortController();
    const fetchHistory = async () => {
      try {
        const response = await fetch(`/api/chat?sessionId=${encodeURIComponent(sid)}`, { signal: controller.signal });
        if (response.ok) {
          const data = await response.json();
          if (typeof data.aiConfigured === 'boolean') setAiConfigured(data.aiConfigured);
          if (data.history && data.history.length > 0) {
            setMessages(data.history);
          }
        }
      } catch (error) {
        const e = error as { name?: string; code?: number } | null;
        if (e?.name === 'AbortError' || e?.code === 20) return;
        console.error('Failed to load chat history:', error);
      }
    };
    fetchHistory();
    return () => controller.abort();
  }, []);

  // Scroll to bottom on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    await sendQuestion(question);
  };

  // Shared by the form and by the "Try again" button on an error bubble.
  const sendQuestion = async (rawQuestion: string) => {
    if (!rawQuestion.trim()) return;
    const userQuestion = rawQuestion;
    setIsLoading(true);
    setMessages(prev => [...prev, { role: 'user', content: userQuestion }]);
    setQuestion('');

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: userQuestion, model: getStoredModel(), sessionId, history: messages }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        setMessages(prev => [...prev, {
          role: 'ai',
          content: data.response,
          sources: data.sources,
          webSources: data.webSources || [],
          model: data.model,
        }]);
      } else {
        throw new Error(data.error || `Server error (HTTP ${response.status})`);
      }
    } catch (error) {
      setMessages(prev => [...prev, {
        role: 'ai',
        content: `Sorry — ${error instanceof Error ? error.message : String(error)}. Please try again in a moment.`,
        isError: true,
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearHistory = () => {
    try {
      const newSid = 'sess_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now();
      localStorage.setItem('abhyas_session_id', newSid);
      setSessionId(newSid);
    } catch {}
    setMessages([]);
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-slate-950 text-slate-100 p-4 sm:p-6">
      {/* Header Panel — single compact row on mobile: title + New-chat icon
          button. Subtitle collapses on small screens and the model picker
          lives in the mobile drawer (shared ModelPicker), so the chat is
          not pushed down by stacked rows. */}
      <div className="w-full max-w-4xl mx-auto flex flex-row items-center justify-between gap-3 pb-3 sm:pb-4 border-b border-slate-800 mb-3 sm:mb-4 shrink-0">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-2xl md:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent truncate">
            AI Study Tutor
          </h1>
          <p className="hidden sm:block text-sm text-slate-400 mt-1">Exam prep powered by OpenRouter, grounded in the chapter library</p>
        </div>

        <button
          onClick={handleClearHistory}
          aria-label="New chat"
          className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-300 transition-colors border border-slate-800 rounded-lg px-2.5 py-1.5 shrink-0"
          title="Start a new chat session"
        >
          <PlusIcon className="w-4 h-4" />
          <span className="hidden sm:inline">New chat</span>
        </button>
      </div>

      {aiConfigured === false && (
        <div className="shrink-0 mb-4 bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm rounded-xl px-4 py-3">
          The AI tutor is not configured on this server (OPENROUTER_API_KEY is missing).
          Chapters, flashcards and the dashboard still work; chat will show an error until a key is added.
        </div>
      )}

      {/* Chat Messages — same max-w-4xl centered column as header + input,
          so answer cards and the input bar align at a comfortable reading width. */}
      <div className="w-full min-w-0 max-w-4xl mx-auto flex-1 min-h-0 overflow-y-auto overflow-x-hidden mb-4 pr-1 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center max-w-md mx-auto py-10">
            <div className="w-16 h-16 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center mb-4 shadow-lg">
              <span className="text-2xl font-extrabold text-indigo-400">AI</span>
            </div>
            <h3 className="text-lg font-bold text-slate-300">Ready to Assist</h3>
            <p className="text-sm text-slate-500 mt-2">
              Ask about formulas, concepts, reasoning puzzles or GK. Math renders with LaTeX.
            </p>
            <div className="mt-5 space-y-2 w-full">
              {EXAMPLE_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => setQuestion(p)}
                  className="block w-full text-left text-xs text-slate-400 hover:text-indigo-300 bg-slate-900/60 hover:bg-slate-900 border border-slate-800 hover:border-indigo-500/30 rounded-xl px-4 py-2.5 transition-all"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, index) => (
          <div
            key={index}
            className={`flex flex-col w-full min-w-0 max-w-full rounded-2xl p-4 shadow-md transition-all ${
              msg.role === 'user'
                ? 'bg-blue-600/10 border border-blue-500/20 ml-auto'
                : msg.isError
                  ? 'bg-rose-500/10 border border-rose-500/30'
                  : 'bg-slate-900/60 border border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between mb-2 pb-1 border-b border-slate-800/40 text-xs">
              <span className={`font-bold ${msg.role === 'user' ? 'text-blue-400' : msg.isError ? 'text-rose-300' : 'text-indigo-400'}`}>
                {msg.role === 'user' ? 'You' : 'AI Tutor'}
              </span>
              <span className="text-slate-500">
                {msg.role === 'user' ? 'User question' : msg.isError ? 'Unavailable' : msg.model ? `via ${msg.model}` : 'OpenRouter'}
              </span>
            </div>

            <div className="w-full min-w-0 text-slate-200 leading-relaxed">
              <MarkdownRenderer content={msg.content} />
            </div>

            {msg.isError && (() => {
              // Re-send the question that produced this error.
              const lastUser = [...messages.slice(0, index)].reverse().find(m => m.role === 'user');
              if (!lastUser) return null;
              return (
                <button
                  type="button"
                  onClick={() => sendQuestion(lastUser.content)}
                  disabled={isLoading}
                  className="mt-3 self-start min-h-[44px] px-4 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 text-white text-xs font-semibold transition-all cursor-pointer"
                >
                  Try again
                </button>
              );
            })()}

            {msg.sources && msg.sources.length > 0 && (
              <div className="mt-3 pt-2 border-t border-slate-800/30 text-xs">
                <div className="font-semibold text-slate-400 mb-1">Cited chapters:</div>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {msg.sources.map((source, i) => (
                    <span
                      key={i}
                      className="bg-slate-800/80 border border-slate-700/50 text-indigo-300 px-2 py-0.5 rounded text-[10px] shadow-sm font-medium"
                      title={source.path}
                    >
                      {source.title.replace('Chapter ', 'Ch.')} ({source.subject})
                    </span>
                  ))}
                </div>
              </div>
            )}

            {msg.webSources && msg.webSources.length > 0 && (
              <div className="mt-3 pt-2 border-t border-slate-800/30 text-xs">
                <div className="font-semibold text-slate-400 mb-1 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true"></span>
                  Searched the web
                </div>
                <ul className="flex flex-wrap gap-1.5 mt-1">
                  {msg.webSources.slice(0, 3).map((s, i) => (
                    <li key={i} className="max-w-full">
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`${sourceDomain(s.url)} — ${s.snippet || s.title}`}
                        className="inline-flex items-center gap-1 max-w-full bg-slate-800/80 border border-slate-700/50 hover:border-indigo-500/40 px-2 py-0.5 rounded text-[10px] font-medium"
                      >
                        {typeof s.citation === 'number' && (
                          <span className="shrink-0 text-indigo-300 font-bold" aria-label={`Source ${s.citation}`}>[{s.citation}]</span>
                        )}
                        <span className="shrink-0 text-emerald-300 font-semibold">{sourceDomain(s.url)}</span>
                        <span className="text-slate-500 shrink-0" aria-hidden="true">·</span>
                        <span className="text-indigo-300 hover:text-indigo-200 truncate min-w-0">{s.title}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}

        {isLoading && (
          <div className="flex flex-col w-full rounded-2xl p-4 bg-slate-900/40 border border-slate-800/60">
            <div className="flex items-center justify-between mb-2 text-xs">
              <span className="font-bold text-indigo-400">AI Tutor</span>
              <span className="text-slate-500 animate-pulse">Thinking…</span>
            </div>
            <div className="flex items-center gap-1.5 py-2" role="status" aria-label="Loading">
              <div className="w-2.5 h-2.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
              <div className="w-2.5 h-2.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
              <div className="w-2.5 h-2.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Box */}
      <form onSubmit={handleSubmit} className="relative w-full max-w-4xl mx-auto mt-auto shrink-0">
        <div className="flex items-center bg-slate-900 border border-slate-800 focus-within:border-indigo-500/50 rounded-xl p-2 shadow-2xl transition-all">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about syllabus, formulas, or concepts..."
            aria-label="Your question"
            className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
            disabled={isLoading}
          />
          <button
            type="submit"
            disabled={isLoading || !question.trim()}
            className="bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 text-white font-semibold text-xs px-4 py-2.5 rounded-lg shadow-lg transition-all cursor-pointer shrink-0 min-h-[44px]"
          >
            {isLoading ? 'Asking…' : 'Ask Tutor'}
          </button>
        </div>
      </form>
    </div>
  );
}
