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

  // 4. Ensure headings have a preceding blank line
  clean = clean.replace(/([^\n])\n(#{1,6}\s+[^\n]+)/g, '$1\n\n$2');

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

console.log(failures === 0 ? 'NORMALIZE OK' : 'NORMALIZE FAIL');
process.exit(failures === 0 ? 0 : 1);
