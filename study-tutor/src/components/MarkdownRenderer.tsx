"use client";

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

/**
 * Normalizes common LLM markdown formatting glitches (e.g. smashed table rows, LaTeX delimiters)
 */
function normalizeMarkdown(text: string): string {
  if (!text) return '';

  let clean = text;

  // 1. Fix crushed/smashed table lines (e.g. "| col1 | col2 | | col3 | col4 |" or "|| col1 |").
  // Only bridge spaces/tabs on the SAME line: \s* would also match the blank
  // line before an orphaned separator and glue it to the previous table.
  clean = clean.replace(/\|[ \t]*\|[ \t]*([^\n|]+)/g, '|\n| $1');

  // 2. Fix table header separator if glued to rows. Only bridge a single
  // newline (or none) — using \s* here would swallow a blank line and glue an
  // orphaned separator to the previous table, producing a spurious "---" row.
  clean = clean.replace(/(\|[^\n]+\|)[ \t]*\n?[ \t]*(\|[-:\s|]+\|)/g, '$1\n$2');
  clean = clean.replace(/(\|[-:\s|]+\|)[ \t]*\n?[ \t]*(\|[^\n]+\|)/g, '$1\n$2');

  // 2b. Repair or drop orphaned GFM table separator rows. A free-model plan
  // occasionally emits a separator whose column count differs from its header
  // (e.g. "| -----|---------|-----------|--------|" after a 2-cell header), so
  // remark-gfm refuses the table and the separator leaks as raw pipe text.
  // Rebuild the separator to match the preceding header's cell count; if there
  // is no header above it, the row carries no content and is simply dropped.
  const separatorRe = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;
  clean = clean.split('\n').map((line, i, arr) => {
    if (!separatorRe.test(line)) return line;
    // GFM requires the separator to be the line immediately after the header.
    const prev = i > 0 ? arr[i - 1].trim() : '';
    const isHeader = /\|/.test(prev) && !separatorRe.test(prev);
    if (!isHeader) return ''; // no header directly above: orphaned separator, drop it
    const cells = prev.replace(/^\|/, '').replace(/\|$/, '').split('|').length;
    return '|' + Array(cells).fill('---').join('|') + '|';
  }).join('\n');

  // 3. Normalize LaTeX display math \[ ... \] to $$ ... $$ and \( ... \) to $ ... $
  clean = clean.replace(/\\\[\s*([\s\S]*?)\s*\\\]/g, (_m, g) => `$$\n${g}\n$$`);
  clean = clean.replace(/\\\(\s*([\s\S]*?)\s*\\\)/g, (_m, g) => `$${g}$`);
  // Any \[ or \( left now is unmatched — drop the stray opener so it cannot
  // start a math node that swallows the rest of the answer.
  clean = clean.replace(/\\\[|\\\(/g, '');

  // 3b. Balance $$ display delimiters: an odd count means one unclosed $$,
  // which remark-math would treat as math spanning everything after it
  // (rendered as a red KaTeX error wall). Drop the last stray $$ instead.
  const ddCount = (clean.match(/\$\$/g) || []).length;
  if (ddCount % 2 === 1) {
    const last = clean.lastIndexOf('$$');
    clean = clean.slice(0, last) + clean.slice(last + 2);
  }

  // 3c. Fix common bold-delimiter glitches so "**" never renders literally
  // (seen in a generated study plan as a literal "**Monday" list item):
  //  - "**Monday:**Algebra" — a closing ** glued to the next word cannot close
  //  - "** Monday**" / "**Monday **" — a space inside a delimiter cannot open/close
  //  - "**Monday - ..." — a stray unmatched opener stays literal
  // A spaced exponent operator ("x ** 2") is left alone: the space fixes only
  // run on lines with a plausible bold pair, and balancing only drops a "**"
  // glued to a word. LLM markdown is one block per line, so per-line is the
  // right unit (a legitimate multi-line bold degrades to plain, never leaks).
  clean = clean.split('\n').map((line) => {
    if ((line.match(/\*\*/g) || []).length >= 2) {
      // Closing-space fix first: a closing "**" preceded by a space looks
      // like an opener to the opening-space fix below.
      line = line.replace(/([A-Za-z0-9:.%\)\]])\s+(\*\*)(?=[\s.,;:!?)\\]|$)/g, '$1$2');
      line = line.replace(/(^|[^A-Za-z0-9:.%\)\]])(\*\*)\s+(?=[A-Za-z0-9])/g, '$1$2');
    }
    if ((line.match(/\*\*/g) || []).length % 2 === 1) {
      let idx = line.lastIndexOf('**');
      while (idx !== -1) {
        const before = idx > 0 ? line[idx - 1] : ' ';
        const after = idx + 2 < line.length ? line[idx + 2] : ' ';
        if (before.trim() !== '' || after.trim() !== '') break;
        idx = idx === 0 ? -1 : line.lastIndexOf('**', idx - 1);
      }
      if (idx !== -1) line = line.slice(0, idx) + line.slice(idx + 2);
    }
    // Pair delimiters in order and put a space after each closing "**"
    // that is glued to the next word.
    const idxs: number[] = [];
    let from = 0;
    while (true) {
      const i = line.indexOf('**', from);
      if (i === -1) break;
      idxs.push(i);
      from = i + 2;
    }
    for (let k = idxs.length - 1; k >= 0; k--) {
      if (k % 2 === 1 && /[A-Za-z0-9]/.test(line[idxs[k] + 2] || '')) {
        line = line.slice(0, idxs[k] + 2) + ' ' + line.slice(idxs[k] + 2);
      }
    }
    return line;
  }).join('\n');

  // 4. Ensure headings have a preceding blank line
  clean = clean.replace(/([^\n])\n(#{1,6}\s+[^\n]+)/g, '$1\n\n$2');

  // 5. Drop decorative emoji/pictographs. environments without an emoji font
  // (headless Chromium, some Linux desktops) render them as tofu boxes; they
  // carry no meaning in an exam answer. Arrows (U+2190–21FF) are kept.
  clean = clean.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '');

  // 6. Unwrap a whole-answer markdown fence. The free model occasionally
  // wraps a fully formatted answer in ```markdown ... ```; leaving the fence
  // makes the UI show headings/bold/tables as raw text. Real code answers
  // (python/js/...) keep their fence, and unlabelled fences are unwrapped
  // only when they actually contain markdown headings.
  const fenced = clean.trim().match(/^```([a-zA-Z0-9_-]*)\s*\n([\s\S]*?)\n```\s*$/);
  if (fenced) {
    const lang = fenced[1].toLowerCase();
    if ((lang === '' || lang === 'markdown' || lang === 'md') && /^#{1,6}\s/m.test(fenced[2])) {
      clean = fenced[2];
    }
  }

  return clean;
}

export default function MarkdownRenderer({ content, className = '' }: MarkdownRendererProps) {
  const normalized = normalizeMarkdown(content);

  return (
    <div className={`prose-container ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        // errorColor: invalid LaTeX renders in the normal text colour instead
        // of KaTeX's red error wall (still shows the raw expression).
        rehypePlugins={[[rehypeKatex, { errorColor: '#cbd5e1' }]]}
        components={{
          // Tables
          table: ({ children }) => (
            <div className="overflow-x-auto my-4 rounded-xl border border-slate-800 shadow-lg bg-slate-900/40">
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
          ol: ({ children }) => (
            <ol className="my-3 pl-5 space-y-1.5 list-decimal text-slate-300 text-sm font-medium">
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
