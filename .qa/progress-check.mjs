// Progress E2E: real UI at 1440x900 and 390x844.
// Clears localStorage, reads dashboard stats (0/0), opens a chapter, marks 2
// flashcards via the real button, reloads dashboard and asserts the numbers moved.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = new URL('./shots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`);
}

async function readStat(page, label) {
  const labelEl = page.getByText(label, { exact: true }).first();
  const card = labelEl.locator('..');
  const txt = (await card.locator('span[class*="text-4xl"]').first().innerText()).trim();
  const n = parseInt(txt, 10);
  return Number.isFinite(n) ? n : NaN;
}

async function lsCount(page, key) {
  return page.evaluate((k) => {
    try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v.length : 0; }
    catch { return 0; }
  }, key);
}

async function runPass(browser, opts) {
  const { tag, viewport, beforeShot, afterShot, collectOverflow } = opts;
  const page = await browser.newPage({ viewport });
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push('PAGEERROR: ' + String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });

  // --- fresh state ---
  await page.goto(BASE + '/dashboard', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('span[class*="text-4xl"]', { timeout: 15000 });
  await page.waitForTimeout(800);
  const before = { chapters: await readStat(page, 'Chapters Read'), cards: await readStat(page, 'Cards Mastered') };
  await page.screenshot({ path: OUT + beforeShot });
  check(`${tag}: dashboard starts at 0 chapters / 0 cards`, before.chapters === 0 && before.cards === 0, JSON.stringify(before));

  // --- open one chapter through the real UI ---
  await page.goto(BASE + '/chapters', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('div[role="button"]', { timeout: 15000 });
  await page.locator('div[role="button"]').first().click();
  await page.waitForSelector('[role="dialog"]', { timeout: 15000 });
  try {
    await page.waitForFunction(() => {
      try { return JSON.parse(localStorage.getItem('abhyas_read_chapters') || '[]').length >= 1; }
      catch { return false; }
    }, null, { timeout: 15000 });
  } catch { /* checked below */ }
  const readCount = await lsCount(page, 'abhyas_read_chapters');
  check(`${tag}: chapter marked read via UI`, readCount >= 1, `abhyas_read_chapters=${readCount}`);
  await page.locator('button[aria-label="Close chapter"]').click().catch(() => {});

  // --- mark two flashcards via the real button ---
  await page.goto(BASE + '/flashcards', { waitUntil: 'domcontentloaded' });
  const markBtn = page.getByRole('button', { name: /Mark as Mastered/ }).first();
  await markBtn.waitFor({ timeout: 15000 });
  await markBtn.click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /Next card/ }).first().click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /Mark as Mastered/ }).first().click();
  await page.waitForTimeout(500);
  const mastered = await lsCount(page, 'mastered_flashcards');
  check(`${tag}: two flashcards marked via UI`, mastered >= 2, `mastered_flashcards=${mastered}`);

  // --- back to dashboard + reload ---
  await page.goto(BASE + '/dashboard', { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('span[class*="text-4xl"]', { timeout: 15000 });
  await page.waitForTimeout(1000);
  const after = { chapters: await readStat(page, 'Chapters Read'), cards: await readStat(page, 'Cards Mastered') };
  await page.screenshot({ path: OUT + afterShot });
  check(`${tag}: dashboard chapters read >= 1`, after.chapters >= 1, `chapters=${after.chapters}`);
  check(`${tag}: dashboard cards mastered >= 2`, after.cards >= 2, `cards=${after.cards}`);

  let overflow = null;
  if (collectOverflow) {
    overflow = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      statNumbers: [...document.querySelectorAll('span[class*="text-4xl"]')].map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.textContent.trim(), left: Math.round(r.left), right: Math.round(r.right), inside: r.left >= -1 && r.right <= window.innerWidth + 1 };
      }),
    }));
    check(`${tag}: no horizontal overflow`, overflow.docScrollWidth <= overflow.innerWidth + 1 && overflow.bodyScrollWidth <= overflow.innerWidth + 1, JSON.stringify(overflow));
  }
  if (consoleErrors.length) console.log(`[${tag}] console errors:`, consoleErrors);
  await page.close();
  return { tag, before, after, overflow, consoleErrors };
}

const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });
const report = [];
try {
  report.push(await runPass(browser, {
    tag: 'desktop', viewport: { width: 1440, height: 900 },
    beforeShot: 'progress-before.png', afterShot: 'progress-after.png',
  }));
  report.push(await runPass(browser, {
    tag: 'mobile', viewport: { width: 390, height: 844 },
    beforeShot: 'progress-before-m.png', afterShot: 'progress-after-m.png',
    collectOverflow: true,
  }));
} finally {
  await browser.close();
}

fs.writeFileSync(OUT + 'progress-check-report.json', JSON.stringify({ results, report }, null, 2));
const failed = results.filter((r) => !r.pass);
console.log(`SUMMARY: ${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exit(1);
