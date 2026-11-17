// Unit tests for the exact normalizeMarkdown implementation the chat UI uses.
// The function lives in study-tutor/src/lib/markdown/normalize.mjs and is
// imported by MarkdownRenderer.tsx; no copied/mirrored body that can drift.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeMarkdown } from '../study-tutor/src/lib/markdown/normalize.mjs';

const QA = path.dirname(fileURLToPath(import.meta.url));
let failures = 0;
function check(name, input, pred) {
  const out = normalizeMarkdown(input);
  let ok = false;
  try { ok = pred(out); } catch { ok = false; }
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) {
    console.log('  in : ' + JSON.stringify(input).slice(0, 400));
    console.log('  out: ' + JSON.stringify(out).slice(0, 800));
    failures++;
  }
}
const countDD = (s) => (s.match(/\$\$/g) || []).length;

// --- bracket delimiters -------------------------------------------------
check('matched \\( \\) and \\[ \\]',
  'Inline \\(x^2 + y^2\\) and display \\[ a^2 + b^2 = c^2 \\]',
  (o) => o.includes('$x^2 + y^2$') && o.includes('$$\na^2 + b^2 = c^2\n$$'));

check('unmatched \\[ dropped, rest kept as text',
  'Before \\[ this is not math, just text after.',
  (o) => !o.includes('\\[') && countDD(o) === 0 && o.includes('Before') && o.includes('this is not math'));

check('unmatched \\( dropped, rest kept as text',
  'Before \\( this is not math, just text after.',
  (o) => !o.includes('\\(') && countDD(o) === 0 && !o.includes('$') && o.includes('this is not math'));

// --- $$ balancing -------------------------------------------------------
check('odd $$ (single opener) dropped',
  'Before $$ x^2 + y^2 and text after.',
  (o) => countDD(o) % 2 === 0 && !o.includes('$$') && o.includes('x^2 + y^2'));

check('odd $$ (3x $$, one unclosed) drops last only, balanced pair kept',
  '$$ a^2 $$ and $$ b^2 trailing text',
  (o) => countDD(o) === 2 && o.includes('$$\na^2\n$$') &&
    o.includes('and') && o.includes('b^2 trailing text') && !/and[ \t]*\$\$/.test(o));

check('even $$ untouched',
  '$$ a^2 + b^2 $$',
  (o) => o === '$$\na^2 + b^2\n$$');

check('empty $$ $$ block removed',
  'Text\n\n$$\n$$\n\nAfter',
  (o) => !o.includes('$$\n$$') && countDD(o) === 0 && o.includes('Text') && o.includes('After'));

check('list/heading lines never become display math',
  '$$\n\\text{SI} = \\frac{100}{2}\n$$\n3. **Calculate**\n\n## Quick Check',
  (o) => o.includes('$$\n\\text{SI} = \\frac{100}{2}\n$$') && /\n3\. \*\*Calculate\*\*\n/.test(o) && o.includes('## Quick Check'));

check('bare \\frac line wrapped as display math',
  '\\text{SI} = \\frac{240,000}{100} = ₹2,400',
  (o) => o === '$$\n\\text{SI} = \\frac{240,000}{100} = ₹2,400\n$$');

check('prose with inline math not wrapped as a display block',
  'Here, \\(1\\%\\) of \\(12000 = 120\\). So \\(8\\% = 960\\) per year, and for 3 years:',
  (o) => !o.includes('$$') && o.includes('Here, $1\\%$'));

// --- bold glitches ------------------------------------------------------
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

// --- code fences --------------------------------------------------------
check('math inside a real code fence untouched',
  '```python\nx = $$y  # \\frac is code\n```',
  (o) => o.includes('```python\nx = $$y  # \\frac is code\n```'));

check('markdown fence around whole answer unwrapped',
  '```markdown\n# Heading\n**bold** text\n```',
  (o) => o === '# Heading\n**bold** text');

// --- emoji --------------------------------------------------------------
check('emoji stripped but arrow and text kept',
  'Done 🙂 → next step',
  (o) => !o.includes('🙂') && o.includes('→') && o.includes('next step'));

check('keycap emoji heading leaves no stray combining glyph',
  '## 1️⃣ What is compound interest?',
  (o) => o === '## 1 What is compound interest?' && !/[\u{20E3}\u{FE0F}]/u.test(o));

// --- fixtures: invariants + expected repair ------------------------------
function inspectBlocks(out) {
  const lines = out.split('\n');
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== '$$') continue;
    const j = lines.findIndex((l, k) => k > i && l.trim() === '$$');
    if (j === -1) return { blocks, error: `unclosed $$ at line ${i}` };
    blocks.push(lines.slice(i + 1, j).map((l) => l.trim()));
    i = j;
  }
  return { blocks, error: null };
}
function fixture(name) {
  return fs.readFileSync(path.join(QA, 'fixtures', name + '.md'), 'utf8');
}
const FIXTURES = ['mispaired', 'unbalanced-dollar', 'bracket-stray', 'real-flint', 'real-compound', 'real-particle', 'keycap-emoji', 'live-simple-1', 'live-compound-2', 'heading-steps-longmath'];
for (const name of FIXTURES) {
  check(`fixture ${name}: balanced, non-empty, math-only display blocks`,
    fixture(name),
    (o) => {
      const { blocks, error } = inspectBlocks(o);
      if (error || !blocks.length) return false;
      return blocks.every((b) => b.length > 0 && b.every((l) =>
        l && !/^(\d+[.)]|[-*+])\s/.test(l) && !/^#{1,6}\s/.test(l) &&
        !l.includes('**') && !l.startsWith('$') && !l.startsWith('\\[')));
    });

  check(`fixture ${name}: no raw bracket delimiters left`,
    fixture(name),
    (o) => !o.includes('\\[') && !o.includes('\\(') && !o.includes('\\]') && !o.includes('\\)'));
}

check('fixture mispaired: duplicated opener repaired, bold steps are plain lines',
  fixture('mispaired'),
  (o) => o.includes('$$\n\\text{SI} = \\frac{10,000 \\times 8 \\times 3}{100}\n$$') &&
    o.includes('\n3. **Calculate**\n') && o.includes('\n4. **Find the Amount**\n') &&
    o.includes('## Quick Check') && o.includes('- **Year 1 interest:** $10,000 \\times 0.08 = ₹800$'));

check('fixture unbalanced-dollar: empty block gone, bare formula wrapped, tail split',
  fixture('unbalanced-dollar'),
  (o) => !o.includes('$$\n$$') &&
    o.includes('$$\n\\text{SI} = \\frac{5,000 \\times 6 \\times 2}{100} = ₹600\n$$') &&
    o.includes('\n## Check\n') && o.includes('- **Year 2:** $5,000 \\times 0.06 = ₹300$'));

check('fixture bracket-stray: stray \\[ before a bold list dropped, inline \\( \\) kept',
  fixture('bracket-stray'),
  (o) => o.includes('**Principal** ₹1,000 at **10%** for **2 years**:') &&
    o.includes('- $P = ₹1,000$') && o.includes('- $R = 10\\%$') &&
    o.includes('## Quick Check') && !o.includes('\\['));

check('fixture real-particle: rupees/commas inside math preserved, prose not math',
  fixture('real-particle'),
  (o) => o.includes('₹2{,}880') && o.includes('12{,}000') &&
    !o.includes('$$\nHere,') && o.includes('| 1 | ₹12,000 | ₹960 | ₹960 |'));

check('fixture live-simple-1: \\text{...} label line still becomes display math',
  fixture('live-simple-1'),
  (o) => o.includes('$$\n\\text{Interest per year} = \\frac{P \\times R}{100}\n$$'));

check('fixture live-compound-2: escaped \\$ inside math + bold glued to a word',
  fixture('live-compound-2'),
  (o) => o.includes('$$\nP = \\$1{,}000,\\qquad r = 10\\% \\;\\text{per year},\\qquad t = 2\\ \\text{years}.\n$$') &&
    o.includes('gives you **\\$10 more**'));

// --- plain headings, numbered steps split by math, real chapter headings ----
check('plain Title-Case lines promoted to headings; bare steps numbered around math',
  fixture('mispaired'),
  (o) => o.includes('## Simple Interest Explained') && o.includes('## Core Formula') &&
    o.includes('## Worked Example') &&
    o.includes('\n1. Identify the variables\n') &&
    o.includes('\n2. Plug into the formula\n') &&
    o.includes('\n3. **Calculate**\n') && o.includes('\n4. **Find the Amount**\n'));

check('fixture heading-steps-longmath: headings + steps + long formula preserved',
  fixture('heading-steps-longmath'),
  (o) => o.includes('## Speed and Velocity Explained') && o.includes('## Core Difference') &&
    o.includes('\n1. Note down the given values\n') &&
    o.includes('\n2. Apply the formula\n') &&
    o.includes('\n3. **Write the answer**\n') &&
    o.includes('1{,}00{,}000 + 24{,}000 + 3{,}600 + 540 = ₹1{,}28{,}140'));

check('real chapter heading is not split by the digit-unglue rule',
  '## 1. Foundation Theory\n\nbody text\n\n### 1.1 What is this?\n',
  (o) => /(^|\n)## 1\. Foundation Theory\n/.test(o) && !o.includes('##\n1. Foundation Theory') &&
    o.includes('\n### 1.1 What is this?\n'));

// --- C1: truncated sources footer + dangling delimiters --------------------
check('C1 trailing sources footer stripped, numbered citations kept',
  fixture('trailing-sources'),
  (o) => !/sources\s*:/i.test(o) && o.includes('released on 1 August 2026 [1]') &&
    o.includes('until 21 August 2026 [2]') && !/[*[]\s*$/.test(o));

check('C1 dangling unmatched [ at end removed, complete [1] kept',
  'A fact [2].\n\nText ending in a stray [',
  (o) => !o.trimEnd().endsWith('[') && o.includes('A fact [2].'));

check('C1 dangling unmatched * at end removed, paired italics kept',
  'Some *italic text* here *',
  (o) => !o.trimEnd().endsWith('*') && o.includes('*italic text*'));

// --- H2: a full sentence must never be promoted to a heading ---------------
check('H2 Hindi sentence ending in । with [1] is not a heading',
  fixture('hindi-devanagari'),
  (o) => !/^#{1,6}\s/.test(o) && o.includes('की अधिसूचना') && /\[1\]।?\s*$/.test(o.trim()));

check('H2 full sentence / question / exclamation and the only line stay prose',
  'A complete sentence with several words ends here.',
  (o) => !/^#{1,6}\s/.test(o));
check('H2 question ending in ? stays prose',
  'Does this long sentence end with a question mark?',
  (o) => !/^#{1,6}\s/.test(o));
check('H2 [n] citation line stays prose',
  'Registration opens on 1 August 2026 [1]',
  (o) => !/^#{1,6}\s/.test(o));

// --- H3: notice emoji / variation selectors never render as boxes ----------
const BOX_GLYPHS = /[\u{1F000}-\u{1FAFF}\u{2139}\u{231B}\u{23E9}-\u{23F3}\u{23F8}-\u{23FA}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{20D0}-\u{20FF}]/u;
check('H3 fixture note-emoji: emoji stripped, Note: lines intact',
  fixture('note-emoji'),
  (o) => !BOX_GLYPHS.test(o) && o.includes('Important:') && o.includes('Note:') &&
    o.includes('Tip:') && o.includes('[1]') && o.includes('[2]'));

check('H1 fullwidth citation brackets normalized to [n]',
  'The exam is in October 2026【3】 and registration opens 1 August 2026〔1〕.',
  (o) => o.includes('October 2026[3]') && o.includes('1 August 2026[1]') && !/[【】〔〕]/.test(o));

console.log(failures === 0 ? 'NORMALIZE OK' : `NORMALIZE FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
