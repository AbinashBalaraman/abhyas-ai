// Deterministic DOM + screenshot check of the real chat UI for every fixture.
// The /api/chat POST is fulfilled by Playwright with the saved raw answer, so
// the model's variability cannot make this test flaky. Run from study-tutor/.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:3100';
const QA = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(QA, 'shots');
const FIXTURES = ['mispaired', 'unbalanced-dollar', 'bracket-stray', 'real-flint', 'real-compound', 'real-particle', 'keycap-emoji', 'live-simple-1', 'live-compound-2', 'heading-steps-longmath', 'trailing-sources', 'hindi-devanagari', 'note-emoji'];
const VIEWPORTS = [{ tag: 'd', width: 1440, height: 900 }, { tag: 'm', width: 390, height: 844 }];
const FORBIDDEN = ['\\frac', '\\text{', '$$', '**', '## ', '\\[', '\\(', '\\times', '\\[', '\\]', '\u20E3', '\uFE0F'];
// C1 / H1 / H3 fixtures exercise prose only and contain no maths at all.
const NO_MATH = new Set(['trailing-sources', 'hindi-devanagari', 'note-emoji']);
const BOX_GLYPHS = /[\u{1F000}-\u{1FAFF}\u{2139}\u{231B}\u{23E9}-\u{23F3}\u{23F8}-\u{23FA}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{20D0}-\u{20FF}]/u;

fs.mkdirSync(SHOTS, { recursive: true });
let failures = 0;
const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });
try {
  for (const name of FIXTURES) {
    const raw = fs.readFileSync(path.join(QA, 'fixtures', name + '.md'), 'utf8');
    for (const vp of VIEWPORTS) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
      const consoleErrors = [];
      page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
      page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

      await page.route('**/api/chat', async (route) => {
        if (route.request().method() === 'POST') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ response: raw, sources: [], model: 'qa-mock', webSources: [], rag_used: false }),
          });
        } else await route.continue();
      });

      await page.goto(BASE + '/chat', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
      // Give React a moment to hydrate; before it, fill() would not update state.
      await page.waitForTimeout(700);
      await page.locator('input[aria-label="Your question"]').fill(`Fixture ${name}`);
      await page.waitForFunction(() => {
        const b = document.querySelector('button[type="submit"]');
        return !!b && !b.disabled;
      }, null, { timeout: 15000 });
      await page.locator('button[type="submit"]').click();
      // Wait for the rendered answer rather than KaTeX: some fixtures (C1)
      // deliberately contain no maths.
      await page.waitForFunction(() => {
        const cs = [...document.querySelectorAll('.prose-container')];
        return (cs[cs.length - 1]?.innerText || '').trim().length > 20;
      }, null, { timeout: 15000 });
      await page.locator('[aria-label="Loading"]').waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
      await page.evaluate(() => document.fonts.ready); // self-hosted Devanagari font must be ready before measuring
      await page.waitForTimeout(250);

      const dom = await page.evaluate(() => {
        const prose = [...document.querySelectorAll('.prose-container')].pop();
        const text = prose ? prose.innerText : '';
        const displays = [...document.querySelectorAll('.katex-display')];
        return {
          text,
          displays: displays.map((d) => ({
            content: (d.textContent || '').trim(),
            hasKatex: !!d.querySelector('.katex'),
            height: d.getBoundingClientRect().height,
          })),
          inlineKatex: document.querySelectorAll('.prose-container .katex:not(.katex-display .katex)').length,
          headings: [...document.querySelectorAll('.prose-container h1,.prose-container h2,.prose-container h3,.prose-container h4')]
            .map((h) => (h.textContent || '').trim()),
          olStarts: [...document.querySelectorAll('.prose-container ol')].map((o) => o.getAttribute('start')),
          scrollers: [...document.querySelectorAll('.prose-container .katex-display, .prose-container .qa-table-scroll')]
            .map((e) => ({ flagged: e.dataset.scrollable, over: e.scrollWidth > e.clientWidth + 2 })),
          devanagariFonts: [...document.fonts]
            .filter((f) => /Devanagari/i.test(f.family))
            .map((f) => ({ family: f.family, status: f.status })),
          // Canvas metrics: real Devanagari glyphs have a different advance
          // width from the tofu rectangles a missing font would draw.
          glyphWidths: (() => {
            const ctx = document.createElement('canvas').getContext('2d');
            const sample = 'की अधिसूचना';
            const ff = getComputedStyle(document.body).fontFamily;
            ctx.font = `32px ${ff}`;
            const real = ctx.measureText(sample).width;
            ctx.font = '32px "ThisFontDoesNotExistXYZ"';
            const missing = ctx.measureText(sample).width;
            return { real, missing };
          })(),
          html: prose ? prose.innerHTML : '',
        };
      });

      const problems = [];
      for (const needle of FORBIDDEN) {
        if (dom.text.includes(needle)) problems.push(`visible raw ${JSON.stringify(needle)}`);
      }
      if (!NO_MATH.has(name) && !dom.displays.length) problems.push('no display math rendered');
      dom.displays.forEach((d, i) => {
        if (!d.content) problems.push(`empty .katex-display #${i}`);
        if (!d.hasKatex) problems.push(`.katex-display #${i} has no .katex child`);
        if (d.height <= 0) problems.push(`.katex-display #${i} has no height`);
      });
      if (name === 'trailing-sources') {
        if (/sources\s*:/i.test(dom.text)) problems.push('trailing Sources footer still visible');
        if (/[*[]\s*$/.test(dom.text)) problems.push('dangling * or [ at end of answer');
        if (!/\[1\]/.test(dom.text) || !/\[2\]/.test(dom.text)) problems.push('numbered citations lost');
      }
      if (name === 'hindi-devanagari') {
        if (!dom.text.includes('की अधिसूचना')) problems.push('Devanagari text missing from answer');
        if (!dom.devanagariFonts.some((f) => f.status === 'loaded')) problems.push('self-hosted Devanagari font not loaded');
        if (!(dom.glyphWidths.real > 0 && Math.abs(dom.glyphWidths.real - dom.glyphWidths.missing) > 1)) {
          problems.push('Devanagari metrics match tofu (no real glyphs)');
        }
        if (dom.headings.some((h) => /[अ-ह]/.test(h))) problems.push('Hindi sentence was promoted to a heading');
      }
      if (name === 'note-emoji') {
        if (BOX_GLYPHS.test(dom.text)) problems.push('emoji / variation-selector box glyph still visible');
        if (!['Note:', 'Important:', 'Tip:'].every((label) => dom.text.includes(label))) problems.push('notice labels lost');
      }
      if (name === 'heading-steps-longmath') {
        if (!dom.headings.some((h) => /speed and velocity explained/i.test(h))) problems.push('plain heading did not render as a heading');
        if (!dom.headings.some((h) => /core difference/i.test(h))) problems.push('second plain heading did not render as a heading');
        const starts = dom.olStarts.map((v) => (v == null ? 1 : Number(v)));
        if (![1, 2, 3].every((n) => starts.includes(n))) problems.push('math-split list starts wrong: ' + dom.olStarts.join(','));
        if (vp.tag === 'm' && !dom.scrollers.some((s) => s.flagged === 'true' && s.over)) {
          problems.push('overflowing display math on mobile has no scroll hint');
        }
      }
      if (consoleErrors.length) problems.push('console errors: ' + consoleErrors.slice(0, 2).join(' | '));

      // Expand the internal chat scroller so the FULL answer is in the shot.
      await page.evaluate(() => {
        const prose = [...document.querySelectorAll('.prose-container')].pop();
        // The app shell is h-dvh + overflow-hidden; walk EVERY ancestor so
        // fullPage screenshots show the whole answer, not just the first fold.
        let el = prose;
        while (el && el !== document.documentElement) {
          el.style.height = 'auto';
          el.style.maxHeight = 'none';
          el.style.overflow = 'visible';
          el.style.flex = 'none';
          el = el.parentElement;
        }
        document.documentElement.style.height = 'auto';
        document.documentElement.style.overflow = 'visible';
        document.body.style.height = 'auto';
        document.body.style.overflow = 'visible';
      });
      await page.waitForTimeout(150);
      const shot = path.join(SHOTS, `render-${name}-${vp.tag}.png`);
      await page.screenshot({ path: shot, fullPage: true });

      const ok = problems.length === 0;
      if (!ok) failures++;
      console.log(`${ok ? 'PASS' : 'FAIL'} | render-${name}-${vp.tag} | displays=${dom.displays.length} inline=${dom.inlineKatex} shot=${path.basename(shot)}`);
      if (!ok) problems.forEach((p) => console.log('   - ' + p));
      await page.close();
    }
  }
} finally {
  await browser.close();
}
console.log(failures === 0 ? 'RENDER OK' : `RENDER FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
