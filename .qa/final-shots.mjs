// Final visual pass: one screenshot per page at both viewports, plus the
// mobile hamburger menu. Run from study-tutor/: node ../.qa/final-shots.mjs
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = new URL('./shots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { tag: 'd', viewport: { width: 1440, height: 900 } },
  { tag: 'm', viewport: { width: 390, height: 844 } },
];
const QUESTION = 'Explain simple interest with an example';
const errors = [];
const browser = await chromium.launch({ headless: true });

function watch(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => errors.push(`[${tag}] PAGEERROR ${String(e).slice(0, 200)}`));
}

async function shot(page, name, { top = true } = {}) {
  if (top) {
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      document.querySelector('main')?.scrollTo(0, 0);
    });
    await page.waitForTimeout(200);
  }
  await page.screenshot({ path: OUT + name });
}

async function askTutor(page, tag) {
  await page.goto(BASE + '/chat', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { try { localStorage.removeItem('abhyas_session_id'); } catch {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
  await page.waitForTimeout(800);
  const input = page.locator('input[aria-label="Your question"]');
  await input.fill(QUESTION);
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(1000);
  try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'visible', timeout: 8000 }); } catch {}
  try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'detached', timeout: 150000 }); } catch {}
  await page.waitForTimeout(1200);
  const text = await page.locator('body').innerText();
  // One retry if the free model returned an empty/error answer.
  if (!/Simple Interest|simple interest/.test(text) && !/Unavailable|empty answer/.test(text)) {
    console.log(`[${tag}] retrying chat (no answer seen yet)`);
    await input.fill(QUESTION);
    await page.locator('button[type="submit"]').click();
    await page.waitForTimeout(1000);
    try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'visible', timeout: 8000 }); } catch {}
    try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'detached', timeout: 150000 }); } catch {}
    await page.waitForTimeout(1200);
  }
}

for (const { tag, viewport } of VIEWPORTS) {
  const page = await browser.newPage({ viewport });
  watch(page, tag);

  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(900);
  await shot(page, `final-home-${tag}.png`);

  await askTutor(page, tag);
  await shot(page, `final-chat-${tag}.png`, { top: false }); // keep answer in view

  await page.goto(BASE + '/chapters', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('input[aria-label="Search chapters"]', { timeout: 15000 });
  await page.waitForTimeout(900);
  await shot(page, `final-chapters-${tag}.png`);

  await page.goto(BASE + '/study-plan', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#exam-type', { timeout: 15000 });
  await page.waitForTimeout(700);
  await shot(page, `final-study-plan-${tag}.png`);

  await page.goto(BASE + '/flashcards', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('.perspective-1000', { timeout: 15000 });
  await page.waitForTimeout(900);
  await shot(page, `final-flashcards-${tag}.png`);

  await page.goto(BASE + '/dashboard', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('text=Your Learning Dashboard', { timeout: 15000 });
  await page.waitForTimeout(900);
  await shot(page, `final-dashboard-${tag}.png`);

  if (tag === 'm') {
    await page.goto(BASE + '/chapters', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(700);
    await page.locator('button[aria-label="Open menu"]').click();
    await page.waitForTimeout(600);
    await shot(page, 'final-menu-m.png');
  }
  await page.close();
}

await browser.close();
fs.writeFileSync(OUT + 'final-shots-report.json', JSON.stringify({
  errors, capturedAt: new Date().toISOString(),
}, null, 2));
console.log('CONSOLE ERRORS:', errors);
console.log('DONE: 13 screenshots');
