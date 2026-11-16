// Test for MarkdownRenderer normalizeMarkdown (MarkdownRenderer.tsx).
// normalizeMarkdown is not exported (TSX + "use client"), so this file
// mirrors its body exactly; keep the two in sync when editing either.
function normalizeMarkdown(text) {
  if (!text) return '';

  let clean = text;

  // 1. Fix crushed/smashed table lines
  clean = clean.replace(/\|\s*\|\s*([^\n|]+)/g, '|\n| $1');

  // 2. Fix table header separator if glued to rows
  clean = clean.replace(/(\|[^\n]+\|)\s*(\|[-:\s|]+\|)/g, '$1\n$2');
  clean = clean.replace(/(\|[-:\s|]+\|)\s*(\|[^\n]+\|)/g, '$1\n$2');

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

  // 3c. Bold-delimiter glitches (mirrors MarkdownRenderer.tsx step 3c).
  clean = clean.split('\n').map((line) => {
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

let failures = 0;
function check(name, input, pred) {
  const out = normalizeMarkdown(input);
  let ok = false;
  try { ok = pred(out); } catch { ok = false; }
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  console.log('  in : ' + JSON.stringify(input));
  console.log('  out: ' + JSON.stringify(out));
  if (!ok) failures++;
}

const countDD = (s) => (s.match(/\$\$/g) || []).length;

// 1. matched delimiters (existing behaviour)
check('matched \\( \\) and \\[ \\]',
  'Inline \\(x^2 + y^2\\) and display \\[ a^2 + b^2 = c^2 \\]',
  (o) => o.includes('$x^2 + y^2$') && o.includes('$$\na^2 + b^2 = c^2\n$$'));

// 2. unmatched "\[": stray opener dropped, rest survives as plain text,
//    no $$ opened, no \[ left behind
check('unmatched \\[ dropped, rest kept as text',
  'Before \\[ this is not math, just text after.',
  (o) => !o.includes('\\[') && countDD(o) === 0 && o.includes('Before') && o.includes('this is not math'));

// 3. unmatched "\(": stray opener dropped, no $...$ pair opened
check('unmatched \\( dropped, rest kept as text',
  'Before \\( this is not math, just text after.',
  (o) => !o.includes('\\(') && countDD(o) === 0 && !o.includes('$') && o.includes('this is not math'));

// 4. odd number of "$$": last stray $$ dropped so count is even
check('odd $$ (single opener) dropped',
  'Before $$ x^2 + y^2 and text after.',
  (o) => countDD(o) % 2 === 0 && !o.includes('$$') && o.includes('x^2 + y^2'));

check('odd $$ (3x $$, one unclosed) drops last only, balanced pair kept',
  '$$ a^2 $$ and $$ b^2 trailing text',
  (o) => countDD(o) === 2 && o.includes('$$ a^2 $$') && o.includes('b^2 trailing text'));

// balanced $$ must be untouched
check('even $$ untouched',
  '$$ a^2 + b^2 $$',
  (o) => o === '$$ a^2 + b^2 $$');

// --- bold glitches (step 3c) ---
check('bold: closing ** glued to next word gets a space',
  '- **Monday:**Algebra, **Tuesday:**Reasoning',
  (o) => o === '- **Monday:** Algebra, **Tuesday:** Reasoning');

check('bold: space inside opening/closing delimiter removed',
  '- ** Monday** and **Tuesday ** done',
  (o) => o === '- **Monday** and **Tuesday** done');

check('bold: stray unmatched opener dropped, text kept',
  '- **Monday - Algebra (no close)',
  (o) => !o.includes('**') && o.includes('Monday - Algebra'));

check('bold: spaced exponent operator left alone',
  'result = x ** 2',
  (o) => o === 'result = x ** 2');

check('bold: normal bold untouched',
  'The **quick brown fox** jumps',
  (o) => o === 'The **quick brown fox** jumps');

// --- decorative emoji (step 5) ---
check('emoji stripped but arrow and text kept',
  'Done 🙂 → next step',
  (o) => !o.includes('🙂') && o.includes('→') && o.includes('next step'));

// --- whole-answer markdown fence (step 6) ---
check('markdown fence around whole answer unwrapped',
  '```markdown\n# Heading\n**bold** text\n```',
  (o) => o === '# Heading\n**bold** text');

check('real code fence kept',
  '```python\nprint("hi")\n```',
  (o) => o.includes('```python'));

console.log(failures === 0 ? 'NORMALIZE OK' : 'NORMALIZE FAIL');
process.exit(failures === 0 ? 0 : 1);
