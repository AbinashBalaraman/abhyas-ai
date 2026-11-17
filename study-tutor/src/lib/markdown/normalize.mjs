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
  // [^\n#] keeps a real heading like "## 1. Foundation Theory" intact — the
  // old [^\n] split it into "##\n1. Foundation Theory" (plain text + a list).
  s = s.replace(/([^\n#])[ \t]+(\d+[.)][ \t]+(?=[A-Za-z*“]))/g, '$1\n$2');
  // A horizontal rule needs breathing room on both sides, even when it was
  // glued to the previous line by a dropped math delimiter.
  s = s.replace(/([^\n])\n(---[ \t]*)$/gm, '$1\n\n$2');
  s = s.replace(/^(---[ \t]*)\n([^\n])/gm, '$1\n\n$2');
  return s;
}

/**
 * Promote a plain, standalone, Title-Case line to a markdown heading.
 * Free models often emit "Simple Interest Explained" / "Core Formula" as bare
 * prose instead of "## Simple Interest Explained", so without this it renders
 * as an ordinary paragraph. Deliberately conservative: sentence lines (ending
 * in . , ; ! ?), numbered/bulleted lines, lines with maths or bold, and long
 * prose are left alone (those are handled as steps/paragraphs elsewhere).
 */
function looksLikeStandaloneHeading(line) {
  const t = line.trim();
  if (!t || t.length > 70 || t.includes('\u0000')) return false;
  if (LIST.test(t) || HEADING.test(t) || HR.test(t) || BLOCK_PREFIX.test(t)) return false;
  if (t.includes('**') || t.includes('$') || LATEX.test(t)) return false;
  // A full sentence (including Hindi's "।"), a question/exclamation, or any
  // numbered source citation [1] is prose — never a heading.
  if (/[.!?,;!?।]$/.test(t)) return false; // a trailing ':' (label) is allowed
  if (/\[\d{1,2}\]/.test(t)) return false;
  // Connectors are commonly lower-cased in heading-like lines ("Speed and
  // Velocity", "Profit and Loss"), so allow them as long as every substantive
  // word is Capitalised (which still rejects ordinary sentences like
  // "Note down the given values").
  const stop = new Set(['and', 'or', 'the', 'of', 'for', 'to', 'in', 'on', 'at', 'by',
    'vs', 'per', 'ka', 'ke', 'ki', 'se', 'pe', 'aur', 'a', 'an', 'is', 'with']);
  const words = t.replace(/[^A-Za-z ]/g, ' ').toLowerCase().split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w));
  const originals = t.replace(/[^A-Za-z ]/g, ' ').split(/\s+/).filter((w) => w.length >= 3);
  return words.length > 0 && originals.some((w) => /^[A-Z]/.test(w)) &&
    originals.filter((w) => !stop.has(w.toLowerCase())).every((w) => /^[A-Z]/.test(w));
}

function promotePlainHeadings(text) {
  const lines = text.split('\n');
  // A one-line answer IS the answer, not a heading for something else.
  if (lines.filter((l) => l.trim()).length <= 1) return text;
  return lines.map((line, i) => {
    if (!looksLikeStandaloneHeading(line)) return line;
    const prev = i > 0 ? lines[i - 1].trim() : '';
    const next = i + 1 < lines.length ? lines[i + 1].trim() : '';
    const surrounded = (i === 0 || prev === '') && (i === lines.length - 1 || next === '');
    return surrounded ? '## ' + line.trim() : line;
  }).join('\n');
}

/**
 * A worked example often looks like:
 *   "Identify the variables" -> math -> "Plug into the formula" -> math ->
 *   "3. **Calculate**" -> math. The first two steps are bare prose (the model
 *   dropped their numbers) so the list visibly starts at "3.". Number any bare
 *   short line that directly precedes a display-math block and sits before the
 *   first explicit N. item, using 1..(N-1). MathRenderer forwards <ol start>.
 */
function numberMathSteps(text) {
  const lines = text.split('\n');

  // Track parity of $$ delimiters so the content of a display equation can
  // never be mistaken for a prose step (its last line also precedes a $$).
  const inside = new Array(lines.length).fill(false);
  const opener = new Array(lines.length).fill(false);
  let inMath = false;
  lines.forEach((line, i) => {
    if (line.trim() !== '$$') { inside[i] = inMath; return; }
    opener[i] = !inMath;
    inside[i] = inMath;
    inMath = !inMath;
  });

  let firstExplicit = -1;
  let firstNum = 0;
  for (let i = 0; i < lines.length; i++) {
    if (inside[i]) continue;
    const m = lines[i].match(/^\s*(\d+)[.)]\s+(?=[A-Za-z*“₹])/);
    if (m) { firstExplicit = i; firstNum = Number(m[1]); break; }
  }
  if (firstExplicit <= 0 || firstNum <= 2) return text;

  const candidates = [];
  for (let i = 0; i < firstExplicit; i++) {
    const t = lines[i].trim();
    if (inside[i] || !t || LIST.test(t) || HEADING.test(t) || HR.test(t) || BLOCK_PREFIX.test(t) ||
        t.includes('**') || t.includes('$') || t.length > 60 || /[.!?,;:]$/.test(t)) continue;
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    if (j < lines.length && opener[j]) candidates.push(i);
  }
  const take = candidates.slice(0, firstNum - 1);
  if (take.length < firstNum - 1) return text;
  take.forEach((idx, k) => { lines[idx] = `${k + 1}. ${lines[idx].trim()}`; });
  return lines.join('\n');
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

/**
 * Free models sometimes run out of tokens inside a trailing "Sources:" footer
 * ("*Sources: Economic Times (published Mon,"). The chat UI already renders
 * source chips, so such a footer is redundant and a truncated one looks broken.
 * Drop a trailing sources/citation line, then any dangling unmatched * or [
 * left at the very end by a cut-off generation.
 */
function stripTrailingSources(text) {
  const keepNewline = /\n\s*$/.test(text);
  let lines = text.split('\n');
  const isSourceLine = (l) => /^\s*(?:[-*+]\s*)?(?:sources?|references?|citations?|cited\s+sources?)\s*:/i.test(l);
  let end = lines.length - 1;
  while (end >= 0 && !lines[end].trim()) end--;
  if (end >= 0 && isSourceLine(lines[end])) lines = lines.slice(0, end);

  let out = lines.join('\n').replace(/[ \t]+$/gm, '').replace(/\s+$/, '');
  if (out.endsWith('*')) {
    const singles = (out.match(/(?<!\*)\*(?!\*)/g) || []).length;
    if (singles % 2 === 1) out = out.slice(0, -1).replace(/\s+$/, '');
  }
  if (out.endsWith('[')) {
    const opens = (out.match(/\[/g) || []).length;
    const closes = (out.match(/\]/g) || []).length;
    if (opens > closes) out = out.slice(0, -1).replace(/\s+$/, '');
  }
  return keepNewline ? out + '\n' : out;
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

  // Some models emit fullwidth/CJK citation brackets (【3】, 〔2〕). Turn them
  // into plain [n] so the numbered source chips match what the answer cites.
  clean = clean.replace(/[【〔](\d{1,2})[】〕]/g, '[$1]');

  // Protect real fenced code from every math/markdown transform.
  const code = [];
  clean = clean.replace(/```[\s\S]*?(?:```|$)/g, (m) => {
    code.push(m);
    return `\u0000CODE${code.length - 1}\u0000`;
  });

  // Models sometimes emit HTML instead of markdown: "<br>" inside cells and
  // bullet lists, occasionally <b>/<i>. React shows raw HTML as literal text,
  // so a student was reading "current affairs<br>• Deep Quant". Convert the
  // common inline tags. A "<br>" inside a table row must NOT become a newline —
  // that would split the row — so it becomes a separator there instead.
  clean = clean
    .split('\n')
    .map((line) =>
      line.includes('|')
        ? line.replace(/<\s*br\s*\/?\s*>/gi, ' · ')
        : line.replace(/<\s*br\s*\/?\s*>/gi, '  \n')
    )
    .join('\n');
  clean = clean
    .replace(/<\s*(b|strong)\s*>/gi, '**')
    .replace(/<\s*\/\s*(b|strong)\s*>/gi, '**')
    .replace(/<\s*(i|em)\s*>/gi, '*')
    .replace(/<\s*\/\s*(i|em)\s*>/gi, '*')
    .replace(/<\/?\s*(?:u|span|div|p|font|tbody|thead)(?:\s[^>]*)?>/gi, '');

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
  clean = promotePlainHeadings(clean);
  clean = numberMathSteps(clean);
  clean = wrapBareMath(clean);

  // Blank line before headings, but never before a protected code placeholder.
  clean = clean.replace(/([^\n])\n(#{1,6}\s+[^\n]+)/g, '$1\n\n$2');

  // Tofu-proof: pictographs carry no meaning in an exam answer; arrows stay.
  // Cover notice emoji that live OUTSIDE the old ranges (⏰ U+23F0, ℹ U+2139,
  // ➕ U+2B00 block) plus variation selectors and the U+20E3 keycap — any of
  // these renders as an empty box on devices without an emoji font.
  clean = clean.replace(/[\u{1F000}-\u{1FAFF}\u{2139}\u{231B}\u{23E9}-\u{23F3}\u{23F8}-\u{23FA}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{3030}\u{303D}\u{FE00}-\u{FE0F}\u{20D0}-\u{20FF}]/gu, '');

  const restored = clean.replace(/\u0000CODE(\d+)\u0000/g, (_m, i) => code[Number(i)]);
  return stripTrailingSources(restored);
}
