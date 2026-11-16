"use client";

import React, { useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
// Single source of truth shared with .qa/normalize-test.mjs.
import { normalizeMarkdown } from '@/lib/markdown/normalize.mjs';

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

export default function MarkdownRenderer({ content, className = '' }: MarkdownRendererProps) {
  const normalized = normalizeMarkdown(content);
  const rootRef = useRef<HTMLDivElement>(null);

  // A display equation or a wide table on a phone scrolls horizontally. With
  // overlay scrollbars there is no visible cue, so flag the ones that actually
  // overflow; CSS then adds a fixed right-edge fade + brighter scrollbar.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>('.katex-display, .qa-table-scroll').forEach((el) => {
      el.dataset.scrollable = el.scrollWidth > el.clientWidth + 2 ? 'true' : 'false';
    });
  }, [normalized]);

  return (
    <div ref={rootRef} className={`prose-container ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        // errorColor: invalid LaTeX renders in the normal text colour instead
        // of KaTeX's red error wall (still shows the raw expression).
        rehypePlugins={[[rehypeKatex, { errorColor: '#cbd5e1' }]]}
        components={{
          // Tables
          table: ({ children }) => (
            <div className="qa-table-scroll overflow-x-auto my-4 rounded-xl border border-slate-800 shadow-lg bg-slate-900/40">
              <table className="min-w-full divide-y divide-slate-800 text-sm">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-slate-800/90 text-indigo-300 font-semibold text-xs uppercase tracking-wider">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-2 py-3 text-left font-bold text-slate-200 border-b border-slate-700/80 sm:px-4">
              {children}
            </th>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-slate-800/60 bg-slate-900/20">
              {children}
            </tbody>
          ),
          tr: ({ children }) => (
            <tr className="hover:bg-slate-800/40 transition-colors">
              {children}
            </tr>
          ),
          td: ({ children }) => (
            <td className="px-2 py-2.5 text-slate-300 text-sm whitespace-normal leading-relaxed sm:px-4">
              {children}
            </td>
          ),

          // Headings
          h1: ({ children }) => (
            <h1 className="text-xl md:text-2xl font-extrabold text-white mt-5 mb-3 pb-2 border-b border-slate-800">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-lg md:text-xl font-bold text-indigo-300 mt-4 mb-2">
              {children}
            </h2>
          ),
          // NOTE: headings must NOT be flex/grid — a flex container turns the
          // text node and each inline .katex span into separate flex items,
          // which shoves math into a narrow column and splits it mid-expression.
          h3: ({ children }) => (
            <h3 className="text-base md:text-lg font-semibold text-slate-200 mt-3 mb-1.5">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-sm md:text-base font-semibold text-slate-300 mt-2 mb-1">
              {children}
            </h4>
          ),

          // Paragraphs & Text
          p: ({ children }) => (
            <p className="my-2.5 leading-relaxed text-slate-200 text-sm">
              {children}
            </p>
          ),
          strong: ({ children }) => (
            <strong className="font-bold text-white">
              {children}
            </strong>
          ),
          em: ({ children }) => (
            <em className="text-indigo-200 italic">
              {children}
            </em>
          ),

          // Lists
          ul: ({ children }) => (
            <ul className="my-3 pl-5 space-y-1.5 list-disc text-slate-300 text-sm">
              {children}
            </ul>
          ),
          // A math block between list items splits one Markdown list into
          // several; forward `start` so "2." does not restart as "1.".
          ol: ({ children, start }) => (
            <ol start={start} className="my-3 pl-5 space-y-1.5 list-decimal text-slate-300 text-sm font-medium">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="leading-relaxed text-slate-200">
              {children}
            </li>
          ),

          // Code: react-markdown wraps block code in <pre>; style <pre> here and
          // keep <code> as a plain inline element to avoid <div> inside <pre>.
          pre: ({ children }) => (
            <pre className="my-3 rounded-xl overflow-x-auto border border-slate-800 bg-slate-950 p-4 text-xs font-mono text-slate-200">
              {children}
            </pre>
          ),
          code: ({ className, children, ...props }) => {
            const isBlock = typeof className === 'string' && className.includes('language-');
            if (isBlock) {
              return (
                <code className="block whitespace-pre" {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code
                className="bg-slate-800/80 text-indigo-300 px-1.5 py-0.5 rounded text-xs font-mono border border-slate-700/50"
                {...props}
              >
                {children}
              </code>
            );
          },

          // Blockquote
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-indigo-500 bg-indigo-950/20 pl-4 py-2 my-3 rounded-r-xl text-slate-300 text-sm italic">
              {children}
            </blockquote>
          ),

          // Horizontal rule
          hr: () => (
            <hr className="my-4 border-slate-800" />
          ),
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
