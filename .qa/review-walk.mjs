// Independent first-time-student walkthrough for the Abhyas AI tutor.
// Two viewports (1440x900 / 390x844), cleared localStorage, every step screenshotted
// as .qa/shots/rv-NN-<what>-{d,m}.png. Console errors + failed requests are recorded.
// Run from anywhere; uses the study-tutor's own Playwright. INSTABOX_HEADLESS=1 headless.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:3100';
const QA = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(QA, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const VIEWPORTS = [
  { tag: 'd', width: 1440, height: 900 },
  { tag: 'm', width: 390, height: 844 },
];
const NAV = [
  ['Home', '/'],
  ['Chat Tutor', '/chat'],
  ['Chapter Browser', '/chapters'],
  ['Study Plan', '/study-plan'],
  ['Flashcards', '/flashcards'],
  ['Dashboard', '/dashboard'],
];

const report = { started: new Date().toISOString(), steps: [], errors: [], failedRequests: [] };
let stepNo = 0;

async function shot(page, tag, what, fullPage = false) {
  const n = String(++stepNo).padStart(2, '0');
  const file = path.join(SHOTS, `rv-${n}-${what}-${tag}.png`);
  try {
    await page.screenshot({ path: file, fullPage });
  } catch (e) {
    report.errors.push(`shot ${what}-${tag}: ${String(e)}`);
  }
  console.log(`SHOT rv-${n}-${what}-${tag}.png`);
  return file;
}

async function askChat(page, question, tag, what, timeout = 120000) {
  const input = page.locator('input[aria-label="Your question"]');
  for (let attempt = 0; attempt < 2; attempt++) {
    await input.fill(question);
    await page.locator('button[type="submit"]').click();
    await page.waitForSelector('[aria-label="Loading"]', { timeout: 15000 }).catch(() => {});
    await page.locator('[aria-label="Loading"]').waitFor({ state: 'detached', timeout }).catch(() => {});
    await page.waitForTimeout(400);
    const last = await page.evaluate(() => {
      const cs = [...document.querySelectorAll('.prose-container')];
      return (cs[cs.length - 1]?.innerText || '').trim();
    });
    if (last.length >= 25 && !/^\s*(sorry|error|failed)/i.test(last)) {
      await shot(page, tag, what);
      return last;
    }
    console.log(`  retry empty/short AI answer for ${what} (len=${last.length})`);
  }
  await shot(page, tag, what);
  return '';
}

const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });
try {
  for (const vp of VIEWPORTS) {
    stepNo = 0;
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
    page.on('console', (m) => { if (m.type() === 'error') report.errors.push(`${vp.tag} console: ${m.text()}`); });
    page.on('pageerror', (e) => report.errors.push(`${vp.tag} pageerror: ${e.message}`));
    page.on('requestfailed', (r) => report.failedRequests.push(`${vp.tag} ${r.method()} ${r.url()} ${r.failure()?.errorText || ''}`));
    page.on('response', (r) => { if (r.status() >= 400) report.failedRequests.push(`${vp.tag} HTTP ${r.status()} ${r.url()}`); });

    // Cleared localStorage before the journey.
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);
    await shot(page, vp.tag, 'home');

    // Every nav link. Desktop uses the sidebar; mobile uses the drawer, and we
    // also capture menu open/close on mobile.
    for (const [label, href] of NAV) {
      if (vp.tag === 'm') {
        await page.locator('button[aria-label="Open menu"]').click();
        if (label === NAV[0][0]) await shot(page, vp.tag, 'menu-open');
      }
      const navLink = page.locator('nav[aria-label="Primary"] a', { hasText: label }).first();
      await navLink.click();
      await page.waitForURL((u) => u.pathname === href, { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(350);
      await shot(page, vp.tag, `nav-${href === '/' ? 'home' : href.slice(1)}`);
    }
    if (vp.tag === 'm') {
      await page.locator('button[aria-label="Open menu"]').click();
      await shot(page, vp.tag, 'menu-open2');
      await page.locator('button[aria-label="Close menu"]').click();
      await shot(page, vp.tag, 'menu-close');
    }

    // ---- Chat journey -----------------------------------------------------
    await page.goto(BASE + '/chat', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
    await page.waitForTimeout(600);
    await shot(page, vp.tag, 'chat-empty');
    await askChat(page, 'What is the difference between speed and velocity?', vp.tag, 'chat-concept');
    await askChat(page, 'Profit and loss ka formula samjhao', vp.tag, 'chat-hinglish');
    await askChat(page, 'IBPS Clerk 2026 notification kab aayega?', vp.tag, 'chat-current', 150000);
    await askChat(page, 'give me 2 practice questions on that', vp.tag, 'chat-followup');
    await page.locator('button[aria-label="New chat"]').click();
    await page.waitForTimeout(300);
    await shot(page, vp.tag, 'chat-new');

    // ---- Chapter browser --------------------------------------------------
    await page.goto(BASE + '/chapters', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[aria-label="Search chapters"]', { timeout: 15000 });
    await page.waitForTimeout(300);
    const subjBtns = page.locator('button', { hasText: 'Quantitative Aptitude' });
    if (await subjBtns.count()) await subjBtns.first().click();
    await page.waitForTimeout(300);
    await shot(page, vp.tag, 'chapters-filter');
    const chapterCard = page.locator('div[role="button"]').first();
    if (await chapterCard.count()) {
      await chapterCard.click();
      await page.waitForSelector('[role="dialog"]', { timeout: 15000 });
      await page.waitForTimeout(600);
      await shot(page, vp.tag, 'chapter-open');
      await page.locator('[role="dialog"] .overflow-y-auto').first().evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await page.waitForTimeout(300);
      await shot(page, vp.tag, 'chapter-bottom');
      await page.locator('button[aria-label="Close chapter"]').click();
      await page.waitForTimeout(300);
      await shot(page, vp.tag, 'chapter-close');
    } else {
      report.errors.push(`${vp.tag} no chapter cards to open`);
    }

    // ---- Flashcards -------------------------------------------------------
    await page.goto(BASE + '/flashcards', { waitUntil: 'domcontentloaded' });
    await page.getByText('Concept Flashcards').waitFor({ timeout: 15000 });
    await page.waitForTimeout(600);
    const quantBtn = page.locator('button', { hasText: /^Quantitative Aptitude$/ });
    if (await quantBtn.count()) await quantBtn.first().click();
    await page.waitForTimeout(500);
    await shot(page, vp.tag, 'flash-subject');
    const card = page.locator('.perspective-1000').first();
    if (await card.count()) {
      await card.click();
      await page.waitForTimeout(650);
      await shot(page, vp.tag, 'flash-flip');
      const mastered = page.locator('button', { hasText: 'Mark as Mastered' });
      if (await mastered.count()) { await mastered.click(); await page.waitForTimeout(250); }
      await shot(page, vp.tag, 'flash-mastered');
      // Next/prev to the end of the deck.
      const totalTxt = await page.locator('text=/Card \\d+ of \\d+/').first().innerText().catch(() => 'Card 1 of 1');
      const total = Number(totalTxt.match(/of\s+(\d+)/)?.[1] || 1);
      for (let i = 1; i < total; i++) {
        await page.locator('button[aria-label="Next card"]').click();
        await page.waitForTimeout(180);
      }
      await shot(page, vp.tag, 'flash-end');
      await page.locator('button[aria-label="Previous card"]').click();
      await page.waitForTimeout(250);
      await shot(page, vp.tag, 'flash-prev');
    } else {
      report.errors.push(`${vp.tag} no flashcard rendered`);
    }

    // ---- Study plan for a different exam with weak topics -----------------
    await page.goto(BASE + '/study-plan', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('select#exam-type', { timeout: 15000 });
    await page.selectOption('select#exam-type', 'IBPS PO');
    await page.fill('input#weak-areas', 'Data Interpretation, Reasoning');
    await page.waitForTimeout(200);
    await shot(page, vp.tag, 'plan-form');
    for (let attempt = 0; attempt < 2; attempt++) {
      await page.locator('button', { hasText: 'Create Roadmap' }).click();
      await page.waitForTimeout(200);
      await shot(page, vp.tag, attempt === 0 ? 'plan-loading' : 'plan-loading2');
      await page.waitForSelector('.prose-container', { timeout: 150000 }).catch(() => {});
      await page.waitForTimeout(400);
      const planLen = await page.evaluate(() => {
        const cs = [...document.querySelectorAll('.prose-container')];
        return (cs[cs.length - 1]?.innerText || '').trim().length;
      });
      const errBanner = await page.locator('text=Failed to generate study plan').count();
      if (planLen > 80 && !errBanner) break;
      console.log(`  study plan empty/error (len=${planLen}, err=${errBanner}), retrying once`);
    }
    await shot(page, vp.tag, 'plan-result');

    // ---- Dashboard after all that -----------------------------------------
    await page.goto(BASE + '/dashboard', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[aria-label="New weak area"]', { timeout: 15000 });
    await page.waitForTimeout(400);
    await shot(page, vp.tag, 'dashboard-after');
    // Add a weak area and see it appear in the study plan.
    const weakInput = page.locator('input[aria-label="New weak area"]');
    await weakInput.fill('Time & Work');
    await page.locator('button', { hasText: 'Add Gap' }).click();
    await page.waitForTimeout(400);
    await shot(page, vp.tag, 'dashboard-weak-added');
    await page.goto(BASE + '/study-plan', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input#weak-areas', { timeout: 15000 });
    await page.waitForTimeout(400);
    await shot(page, vp.tag, 'weak-in-plan');

    report.steps.push({ viewport: vp.tag, shots: stepNo });
    await page.close();
  }
} catch (e) {
  report.errors.push('fatal: ' + (e?.stack || String(e)));
  console.error(e);
} finally {
  await browser.close();
}

report.finished = new Date().toISOString();
fs.writeFileSync(path.join(SHOTS, 'review-walk-report.json'), JSON.stringify(report, null, 2));
console.log(`\nDONE steps=${report.steps.map((s) => `${s.viewport}:${s.shots}`).join(' ')}`);
console.log(`errors=${report.errors.length} failedRequests=${report.failedRequests.length}`);
(process.exitCode = 0);
