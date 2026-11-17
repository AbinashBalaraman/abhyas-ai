// D3 (table readability + mobile scroll hint) and D9 (very long answer, no
// layout break) need content the fixtures do not have, so they are mocked here.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
const BASE = 'http://localhost:3100';
const SHOTS = '/data/workspace/abhyas-ai/.qa/shots';

const TABLE = `Here is the comparison.\n\n| Aspect | SSC CGL | IBPS PO |\n|---|---|---|\n| Conducting body | Staff Selection Commission | Institute of Banking Personnel Selection |\n| Stages | Tier 1, Tier 2 | Prelims, Mains, Interview |\n| Negative marking | 0.25 per wrong answer in Tier 1 and Tier 2 | 0.25 per wrong answer in Prelims and Mains |\n| Age limit | 18-32 years with reserved-category relaxation | 20-30 years with reserved-category relaxation |\n\nThat is the full comparison [1].`;

const LONG = Array.from({ length: 60 }, (_, i) =>
  `## Section ${i + 1}\n\n` +
  `This section explains topic ${i + 1} in plain language. ` +
  'It repeats a realistic amount of prose so the answer passes two thousand words and the transcript has to handle real length without breaking. '.repeat(4) +
  '\n\n- first point about the topic\n- second point with a formula $a^2 + b^2 = c^2$\n- third point\n\n').join('\n');

const b = await chromium.launch({ args: ['--no-sandbox'] });
const out = [];
for (const [id, vp, body] of [
  ['D3', { width: 390, height: 844 }, TABLE],
  ['D3', { width: 1440, height: 900 }, TABLE],
  ['D9', { width: 1440, height: 900 }, LONG],
  ['D9', { width: 390, height: 844 }, LONG],
]) {
  const tag = vp.width === 390 ? 'm' : 'd';
  const page = await b.newPage({ viewport: vp });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.route('**/api/chat', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ response: body, sources: [], webSources: [{ title: 'Official', url: 'https://ssc.gov.in/' }], model: 'qa-mock' }) });
  });
  await page.goto(BASE + '/chat', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[aria-label="Your question"]');
  await page.waitForTimeout(600);
  await page.locator('input[aria-label="Your question"]').fill('qa ' + id);
  await page.locator('button[type="submit"]').click();
  await page.waitForFunction(() => {
    const p = [...document.querySelectorAll('.prose-container')].pop();
    return (p?.innerText || '').length > 200;
  }, null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const m = await page.evaluate(() => {
    const wrap = document.querySelector('.qa-table-scroll');
    const prose = [...document.querySelectorAll('.prose-container')].pop();
    return {
      tables: document.querySelectorAll('.qa-table-scroll table').length,
      tableScroll: wrap ? { over: wrap.scrollWidth > wrap.clientWidth + 2, flagged: wrap.dataset.scrollable === 'true', sw: wrap.scrollWidth, cw: wrap.clientWidth } : null,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      words: (prose?.innerText || '').trim().split(/\s+/).length,
      rawPipes: (prose?.innerText || '').includes('|---'),
      headings: (prose?.querySelectorAll('h1,h2,h3') || []).length,
    };
  });
  await page.screenshot({ path: `${SHOTS}/D-${id}-${tag}.png`, fullPage: id === 'D9' });
  out.push({ id, vp: vp.width, ...m, errors: errs.length });
  console.log(`${id}-${tag}: tables=${m.tables} over=${m.tableScroll?.over} flagged=${m.tableScroll?.flagged} pageOverflow=${m.pageOverflow} words=${m.words} rawPipes=${m.rawPipes} headings=${m.headings} errors=${errs.length}`);
  await page.close();
}
await b.close();
fs.writeFileSync('/data/workspace/abhyas-ai/.qa/RESULTS-D3-D9.json', JSON.stringify(out, null, 1));
