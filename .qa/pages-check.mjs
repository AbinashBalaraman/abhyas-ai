// Chapters + flashcards visual/E2E check at 1440x900 (d) and 390x844 (m).
// For both viewports it screenshots (fullPage):
//   pages-chapters-{d,m}.png   – /chapters list
//   pages-chapter-{d,m}.png    – one opened chapter (table + formula)
//   pages-flash-front-{d,m}.png – flashcard front
//   pages-flash-back-{d,m}.png  – flipped flashcard back
// Records console errors + failed requests, and checks no horizontal page
// scroll (document scrollWidth === viewport width). Prints PASS/FAIL per
// check and exits 1 if any check fails.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = new URL('./shots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { tag: 'd', width: 1440, height: 900 },
  { tag: 'm', width: 390, height: 844 },
];

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`);
}

const consoleErrors = [];
const failedRequests = [];

function wire(page, tag) {
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${tag}] ${m.text().slice(0, 300)}`);
  });
  page.on('pageerror', (e) => consoleErrors.push(`[${tag}] PAGEERROR: ${String(e).slice(0, 300)}`));
  page.on('requestfailed', (r) =>
    failedRequests.push(`[${tag}] ${r.url().slice(0, 160)} :: ${r.failure()?.errorText}`));
  page.on('response', (r) => {
    if (r.status() >= 400) failedRequests.push(`[${tag}] HTTP ${r.status()} ${r.url().slice(0, 160)}`);
  });
}

async function scrollMetrics(page) {
  return page.evaluate(() => {
    const main = document.querySelector('main');
    return {
      vw: window.innerWidth,
      docSW: document.documentElement.scrollWidth,
      bodySW: document.body.scrollWidth,
      mainSW: main ? main.scrollWidth : null,
      mainCW: main ? main.clientWidth : null,
      mainScrollH: main ? main.scrollHeight : null,
      mainClientH: main ? main.clientHeight : null,
    };
  });
}

async function shot(page, name) {
  const p = OUT + name;
  await page.screenshot({ path: p, fullPage: true });
  const size = fs.statSync(p).size;
  check(`screenshot ${name}`, size > 1000, `${size} bytes`);
}

async function runViewport(browser, vp) {
  const { tag, width, height } = vp;
  const page = await browser.newPage({ viewport: { width, height } });
  wire(page, tag);

  // ---------- /chapters list ----------
  await page.goto(BASE + '/chapters', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.getByRole('heading', { name: /Chapter Browser/i }).waitFor({ timeout: 15000 });
  await page.locator('[role="button"]').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(500);
  let m = await scrollMetrics(page);
  check(`[${tag}] chapters no horizontal page scroll`, m.docSW <= m.vw && m.bodySW <= m.vw,
    `vw=${m.vw} docSW=${m.docSW} bodySW=${m.bodySW}`);
  check(`[${tag}] chapters no horizontal main scroll`, m.mainSW <= m.mainCW,
    `mainSW=${m.mainSW} mainCW=${m.mainCW}`);
  await shot(page, `pages-chapters-${tag}.png`);

  // ---------- open one chapter with a table + formula ----------
  await page.getByRole('button', { name: /^Quantitative Aptitude$/ }).click();
  await page.getByText('Mensuration (2D & 3D)', { exact: false }).first().click();
  await page.locator('[role="dialog"]').waitFor({ timeout: 15000 });
  await page.locator('[role="dialog"] .prose-container table').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(800); // KaTeX settle
  m = await scrollMetrics(page);
  check(`[${tag}] chapter modal no horizontal page scroll`, m.docSW <= m.vw && m.bodySW <= m.vw,
    `vw=${m.vw} docSW=${m.docSW} bodySW=${m.bodySW}`);
  const chapterInfo = await page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"]');
    const prose = dlg?.querySelector('.prose-container');
    return {
      tables: prose?.querySelectorAll('table').length ?? 0,
      katex: prose?.querySelectorAll('.katex').length ?? 0,
      rawBold: (prose?.innerText ?? '').includes('**'),
    };
  });
  check(`[${tag}] chapter renders a table`, chapterInfo.tables >= 1, `tables=${chapterInfo.tables}`);
  check(`[${tag}] chapter renders formulas (KaTeX)`, chapterInfo.katex >= 1, `katex=${chapterInfo.katex}`);
  check(`[${tag}] chapter no raw ** markdown`, !chapterInfo.rawBold, `rawBold=${chapterInfo.rawBold}`);
  await shot(page, `pages-chapter-${tag}.png`);
  // Supplementary: scroll the modal content so the first table + formulas are
  // actually in view (the long overview pushes the table past the first fold,
  // especially on the narrow mobile viewport).
  await page.evaluate(() => {
    const c = document.querySelector('[role="dialog"] .overflow-y-auto');
    const t = c?.querySelector('table');
    if (c && t) c.scrollTop += t.getBoundingClientRect().top - c.getBoundingClientRect().top - 16;
  });
  await page.waitForTimeout(400);
  await shot(page, `pages-chapter-table-${tag}.png`);

  // ---------- /flashcards front ----------
  await page.goto(BASE + '/flashcards', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.getByRole('heading', { name: /Concept Flashcards/i }).waitFor({ timeout: 15000 });
  await page.locator('.perspective-1000').waitFor({ timeout: 15000 });
  await page.getByText(/Card 1 of/).waitFor({ timeout: 15000 });
  await page.waitForTimeout(500);
  m = await scrollMetrics(page);
  check(`[${tag}] flashcards no horizontal page scroll`, m.docSW <= m.vw && m.bodySW <= m.vw,
    `vw=${m.vw} docSW=${m.docSW} bodySW=${m.bodySW}`);
  await shot(page, `pages-flash-front-${tag}.png`);

  // ---------- flashcard flipped back ----------
  await page.locator('.perspective-1000').click();
  await page.waitForTimeout(700); // 500ms flip + settle
  const flipped = await page.evaluate(() =>
    Boolean(document.querySelector('.perspective-1000 .transform-style-3d')?.className.includes('rotate-y-180')));
  check(`[${tag}] flashcard flips to back`, flipped, `flipped=${flipped}`);
  await shot(page, `pages-flash-back-${tag}.png`);

  await page.close();
}

const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });
for (const vp of VIEWPORTS) await runViewport(browser, vp);
await browser.close();

check('no console errors', consoleErrors.length === 0, `count=${consoleErrors.length}`);
check('no failed requests', failedRequests.length === 0, `count=${failedRequests.length}`);

fs.writeFileSync(OUT + 'pages-check-report.json', JSON.stringify({
  checks, consoleErrors, failedRequests, checkedAt: new Date().toISOString(),
}, null, 2));

console.log('CONSOLE ERRORS:', consoleErrors);
console.log('FAILED REQUESTS:', failedRequests);
const pass = checks.every((c) => c.ok);
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
