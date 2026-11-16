// Canonical markdown normalizer for LLM answers.
// Imported by src/components/MarkdownRenderer.tsx AND by .qa/normalize-test.mjs
// so the unit test exercises the exact code the UI runs (no drifted mirror).
//
// The free models emit a moving target: \(...\), \[...\], lone $$ openers,
// duplicated $$ pairs, bare \frac lines, numbered items with ** bold glued to
// display math, and `--- ## Heading - **bullet**` all on one line. Every math
// transform below is line-aware: a display block may only contain math-looking
// lines, so a list item/heading/`**` word can never be swallowed into math.

const LIST = /^\s*(?:[-*+]|\d+[.)])\s+/;
const HEADING = /^\s*#{1,6}\s/;
const HR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const BLOCK_PREFIX = /^\s*(?:>|```|\|)/;
const LATEX = /\\[a-zA-Z]+/;
const MATH_CUE = /\\[a-zA-Z]|[=^_{}]|₹|\d/;
const PROSE = /[A-Za-z]{3,}\s+[A-Za-z]{3,}\s+[A-Za-z]{3,}/;

/** True when a line can safely live inside a display-math block. */
function isMathLine(line) {
  const t = line.trim();
  if (!t || LIST.test(t) || HEADING.test(t) || HR.test(t) || BLOCK_PREFIX.test(t) || t.includes('**')) return false;
  // Inline $...$ on the same line means prose with maths in it, not a display
  // equation (e.g. "Here, \(8\%\) of \(12000 = 960\) per year"). An escaped
  // \$ is a literal rupee/dollar sign INSIDE maths, not a delimiter.
  if (t.replace(/\\\$/g, '').includes('$')) return false;
  if (!MATH_CUE.test(t)) return false;
  // "this is not math, just text" is prose, even though it has a comma.
  // Words inside \text{...} are labels, not prose: strip them first so that
  // "\text{Interest per year} = \frac{P}{100}" is still recognised as maths.
  const noWords = t.replace(/\\[a-zA-Z]+\s*\{[^{}]*\}/g, ' ').replace(LATEX, ' ');
  return !PROSE.test(noWords);
}

/** Emit a display block, dropping empty blocks entirely. */
function emitDisplay(out, lines) {
  const content = lines.map((l) => l.trim()).filter(Boolean).join('\n');
  if (content) out.push('$$', content, '$$');
}

/** \[...\] and \(...\) on ONE line -> $$...$$ / $...$. */
function convertInlineBrackets(text) {
  return text
    .replace(/\\\[([^\n]*?)\\\]/g, (_m, g) => (g.trim() ? `$$\n${g.trim()}\n$$` : ''))
    .replace(/\\\(([^\n]*?)\\\)/g, (_m, g) => (g.trim() ? `$${g.trim()}$` : ''))
    .replace(/\\\]|\\\(|\\\)/g, '');
}

/** Multiline \[ ... \] pairs, with a hard stop at any non-math line. */
function convertMultilineBrackets(text) {
  const out = [];
  let pending = null;
  const flush = (accept) => {
    if (!pending) return;
    if (accept) emitDisplay(out, pending);
    else out.push(...pending);
    pending = null;
  };

  for (const line of text.split('\n')) {
    if (pending) {
      if (!line.trim()) { flush(true); out.push(line); continue; }
      if (!isMathLine(line)) { flush(true); /* fall through: process this line */ }
      else { pending.push(line); continue; }
    }
    const idx = line.indexOf('\\[');
    if (idx !== -1) {
      const before = line.slice(0, idx).trim();
      const rest = line.slice(idx + 2).trim();
      if (before) out.push(before);
      if (!rest) pending = []; // opener alone on its line: open a math block
      else if (isMathLine(rest)) pending = [rest];
      else {
        out.push(rest); // stray opener before prose: drop it, keep text
        pending = null;
      }
      continue;
    }
    out.push(line);
  }
  flush(true); // unmatched opener: keep the content as ordinary text/math lines
  return out.join('\n');
}

/** Pair $$ display delimiters in order, but never across a non-math line. */
function balanceDisplayMath(text) {
  const out = [];
  let open = null;

  // A queue lets the text AFTER a same-line delimiter be scanned again for
  // further $$ pairs (otherwise a third stray $$ would leak as literal text).
  const queue = text.split('\n');
  while (queue.length) {
    const line = queue.shift();
    const t = line.trim();
    if (open) {
      const close = t.indexOf('$$');
      if (close !== -1) {
        const before = t.slice(0, close).trim();
        if (before) open.push(before);
        emitDisplay(out, open);
        open = null;
        const after = t.slice(close + 2).trim();
        if (after) queue.unshift(after);
        continue;
      }
      if (!isMathLine(t)) { // list item, heading, `**`, prose: stop, drop opener
        out.push(...open);
        open = null;
        out.push(line);
        continue;
      }
      open.push(t);
      continue;
    }

    const first = t.indexOf('$$');
    if (first === -1) { out.push(line); continue; }
    const before = t.slice(0, first).trim();
    if (before) out.push(before);
    const rest = t.slice(first + 2);
    const second = rest.indexOf('$$');

    if (second !== -1) { // both delimiters on this line
      const math = rest.slice(0, second).trim();
      if (math && isMathLine(math)) emitDisplay(out, [math]);
      else if (math) out.push(math); // empty $$ $$ -> nothing
      const after = rest.slice(second + 2).trim();
      if (after) queue.unshift(after);
      continue;
    }
    const content = rest.trim();
    if (content && isMathLine(content)) open = [content];
    else if (content) out.push(content); // stray $$ dropped
    else open = [];
  }
  if (open) out.push(...open); // unbalanced opener dropped; bare lines wrapped below
  return out.join('\n');
}

/** Split `--- ## Heading - **bullet** 1. **next**` glued into one paragraph. */
function unglueMarkdown(text) {
  let s = text;
  s = s.replace(/([^\n])[ \t]*---[ \t]*(#{1,6}[ \t])/g, '$1\n\n---\n\n$2');
  s = s.replace(/([^\n])[ \t]*---[ \t]*([-*+][ \t]+\*\*)/g, '$1\n\n---\n\n$2');
  s = s.replace(/([^\n])[ \t]+(#{1,6}[ \t]+[^\n]+)/g, '$1\n\n$2');
  s = s.replace(/([^\n])[ \t]+([-*+][ \t]+\*\*)/g, '$1\n$2');
  s = s.replace(/([^\n])[ \t]+(\d+[.)][ \t]+(?=[A-Za-z*“]))/g, '$1\n$2');
  // A horizontal rule needs breathing room on both sides, even when it was
  // glued to the previous line by a dropped math delimiter.
  s = s.replace(/([^\n])\n(---[ \t]*)$/gm, '$1\n\n$2');
  s = s.replace(/^(---[ \t]*)\n([^\n])/gm, '$1\n\n$2');
  return s;
}

/** Repair common bold-delimiter glitches (a stray ** must never render raw). */
function fixBold(text) {
  return text.split('\n').map((line) => {
    if ((line.match(/\*\*/g) || []).length >= 2) {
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
    const idxs = [];
    let from = 0;
    while (true) {
      const i = line.indexOf('**', from);
      if (i === -1) break;
      idxs.push(i);
      from = i + 2;
    }
    for (let k = idxs.length - 1; k >= 0; k--) {
      const at = idxs[k];
      if (k % 2 === 1 && /[A-Za-z0-9$₹]/.test(line[at + 2] || '')) {
        line = line.slice(0, at + 2) + ' ' + line.slice(at + 2);
      } else if (k % 2 === 0 && /[A-Za-z0-9]/.test(line[at - 1] || '') &&
                 line[at + 2] && !/\s/.test(line[at + 2])) {
        // "gives you**₹10 more**" -> "gives you **₹10 more**"
        line = line.slice(0, at) + ' ' + line.slice(at);
      }
    }
    return line;
  }).join('\n');
}

/** A bare LaTeX line (no delimiters at all) becomes a display equation. */
function wrapBareMath(text) {
  const out = [];
  let inMath = false;
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (t === '$$') { inMath = !inMath; out.push(line); continue; }
    if (!inMath && LATEX.test(t) && isMathLine(t) && !/^[A-Za-z][A-Za-z ]{2,}[:.]/.test(t)) {
      out.push('$$', t, '$$');
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

export function normalizeMarkdown(text) {
  if (!text) return '';

  // Unwrap a whole-answer markdown fence before anything else.
  let clean = text;
  const whole = clean.trim().match(/^```([a-zA-Z0-9_-]*)\s*\n([\s\S]*?)\n```\s*$/);
  if (whole) {
    const lang = whole[1].toLowerCase();
    if ((lang === '' || lang === 'markdown' || lang === 'md') && /^#{1,6}\s/m.test(whole[2])) clean = whole[2];
  }

  // Protect real fenced code from every math/markdown transform.
  const code = [];
  clean = clean.replace(/```[\s\S]*?(?:```|$)/g, (m) => {
    code.push(m);
    return `\u0000CODE${code.length - 1}\u0000`;
  });

  // Smashed table fixes (same-line only; \s* would bridge blank lines).
  clean = clean.replace(/\|[ \t]*\|[ \t]*([^\n|]+)/g, '|\n| $1');
  clean = clean.replace(/(\|[^\n]+\|)[ \t]*\n?[ \t]*(\|[-:\s|]+\|)/g, '$1\n$2');
  clean = clean.replace(/(\|[-:\s|]+\|)[ \t]*\n?[ \t]*(\|[^\n]+\|)/g, '$1\n$2');
  const sepRe = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;
  clean = clean.split('\n').map((line, i, arr) => {
    if (!sepRe.test(line)) return line;
    const prev = i > 0 ? arr[i - 1].trim() : '';
    if (!/\|/.test(prev) || sepRe.test(prev)) return '';
    const cells = prev.replace(/^\|/, '').replace(/\|$/, '').split('|').length;
    return '|' + Array(cells).fill('---').join('|') + '|';
  }).join('\n');

  clean = convertInlineBrackets(clean);
  clean = convertMultilineBrackets(clean);
  clean = balanceDisplayMath(clean);
  clean = unglueMarkdown(clean);
  clean = fixBold(clean);
  clean = wrapBareMath(clean);

  // Blank line before headings, but never before a protected code placeholder.
  clean = clean.replace(/([^\n])\n(#{1,6}\s+[^\n]+)/g, '$1\n\n$2');

  // Tofu-proof: pictographs carry no meaning in an exam answer; arrows stay.
  // U+20E3 is the combining keycap that remains after stripping `1️⃣`'s
  // pictograph/variation selector; without it a heading shows a stray `‖`.
  clean = clean.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{20D0}-\u{20FF}]/gu, '');

  return clean.replace(/\u0000CODE(\d+)\u0000/g, (_m, i) => code[Number(i)]);
}
