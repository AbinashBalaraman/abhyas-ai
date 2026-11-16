// C2 verification: ask the IBPS Clerk 2026 current-info question three times
// on desktop, screenshot each full answer as rv-c2-{1,2,3}-d.png, and check that
// every [n] the answer cites appears on a numbered chip and that the dates are
// consistent with the newest cited source (or the disagreement is stated).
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
const QUESTION = 'IBPS Clerk 2026 notification kab aayega?';
const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec';
const DATE_RE = new RegExp(`\\b(?:\\d{1,2}\\s+(?:${MONTHS})\\w*\\,?\\s+20\\d{2}|(?:${MONTHS})\\w*\\s+\\d{1,2}\\,?\\s+20\\d{2}|(?:${MONTHS})\\w*\\s+20\\d{2}|20\\d{2}-\\d{2}-\\d{2}|\\d{1,2}\\/\\d{1,2}\\/20\\d{2})\\b`, 'gi');

const runs = [];
const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });
try {
  for (let i = 1; i <= 3; i++) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    let api = null;
    page.on('response', async (r) => {
      if (r.url().endsWith('/api/chat') && r.request().method() === 'POST') {
        try { api = await r.json(); } catch { /* ignore */ }
      }
    });
    await page.goto(BASE + '/chat', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
    await page.evaluate(() => { try { localStorage.removeItem('abhyas_session_id'); } catch {} });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
    await page.waitForTimeout(600);

    for (let attempt = 0; attempt < 2; attempt++) {
      api = null;
      await page.fill('input[aria-label="Your question"]', QUESTION);
      await page.locator('button[type="submit"]').click();
      try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'visible', timeout: 8000 }); } catch {}
      try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'detached', timeout: 150000 }); } catch {}
      await page.waitForTimeout(400);
      if (typeof api?.response === 'string' && api.response.trim().length > 60) break;
      console.log(`run ${i}: empty/short answer, retrying once`);
    }
    await page.waitForTimeout(200);

    const answer = (await page.locator('.prose-container').last().innerText()).trim();
    const chips = await page.locator('a[target="_blank"][href^="http"]').evaluateAll(
      (els) => els.map((a) => ({ text: a.textContent.trim(), href: a.href }))
    );
    const chipNums = chips.map((c) => Number(c.text.match(/^\[(\d{1,2})\]/)?.[1])).filter(Number.isFinite);
    const cited = [...answer.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1]));
    const dates = [...new Set(answer.match(DATE_RE) || [])];
    const sources = Array.isArray(api?.webSources) ? api.webSources : [];
    const sourceText = sources.map((s) => `${s.title} ${s.url} ${s.publishedDate || ''} ${s.snippet || ''} ${s.content || ''}`).join('\n');
    const disagreement = /\b(disagree|different|earlier|newer|older|however|whereas|conflict|whereas|instead)\b/i.test(answer);
    const missingCites = [...new Set(cited)].filter((n) => !chipNums.includes(n));

    // Expand the chat scroller so the whole answer is in the screenshot.
    await page.evaluate(() => {
      const prose = [...document.querySelectorAll('.prose-container')].pop();
      let el = prose;
      while (el && el !== document.documentElement) {
        el.style.height = 'auto'; el.style.maxHeight = 'none';
        el.style.overflow = 'visible'; el.style.flex = 'none';
        el = el.parentElement;
      }
      document.documentElement.style.height = 'auto';
      document.documentElement.style.overflow = 'visible';
      document.body.style.height = 'auto';
      document.body.style.overflow = 'visible';
    });
    await page.waitForTimeout(150);
    const shot = path.join(SHOTS, `rv-c2-${i}-d.png`);
    await page.screenshot({ path: shot, fullPage: true });

    const ok = cited.length > 0 && missingCites.length === 0 && chipNums.length > 0;
    runs.push({ run: i, answer, cited, chipNums, dates, sources, chips, disagreement, missingCites, ok, shot: path.basename(shot) });
    console.log(`\n=== RUN ${i} ${ok ? 'PASS' : 'FAIL'} shot=${path.basename(shot)} ===`);
    console.log(answer);
    console.log(`CITED: ${JSON.stringify(cited)}  CHIPS: ${JSON.stringify(chipNums)}  MISSING: ${JSON.stringify(missingCites)}`);
    console.log(`DATES: ${JSON.stringify(dates)}  DISAGREEMENT STATED: ${disagreement}`);
    console.log('SOURCES:');
    sources.forEach((s, n) => console.log(`  [${s.citation}] ${s.publishedDate || 'no date'} | ${s.title} | ${s.url}`));
    console.log(`sourceText has each date: ${dates.every((d) => sourceText.toLowerCase().includes(d.toLowerCase()))}`);
    await page.close();
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(SHOTS, 'c2-check-report.json'), JSON.stringify(runs, null, 2));
const allOk = runs.length === 3 && runs.every((r) => r.ok);
console.log(`\nC2 SUMMARY: ${allOk ? 'PASS' : 'FAIL'} (${runs.filter((r) => r.ok).length}/3 runs)`);
process.exit(allOk ? 0 : 1);
