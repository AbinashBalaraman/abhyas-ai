// Web-search round 2 GUI test with the real free model.
// 4 questions x 2 viewports (1440x900 desktop, 390x844 mobile).
// Screenshots: .qa/shots/ws2-<n>-{d,m}.png. Prints every answer word for word
// with the shown source chips, and writes .qa/shots/ws2-gui-report.json.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:3100';
const QA = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(QA, 'shots');
fs.mkdirSync(OUT, { recursive: true });

const QUESTIONS = [
  'When is the SSC CGL 2026 exam?',
  'When will IBPS PO 2025 result come?',
  'Latest RRB NTPC notification',
  'Explain simple interest with an example', // control: must NOT search
];
const VIEWPORTS = [
  { tag: 'd', width: 1440, height: 900 },
  { tag: 'm', width: 390, height: 844 },
];

const report = [];
async function ask(browser, vp, n, question) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
  let api = null;
  page.on('response', async (r) => {
    if (r.url().endsWith('/api/chat') && r.request().method() === 'POST') {
      try { api = await r.json(); } catch { /* ignore */ }
    }
  });
  await page.goto(BASE + '/chat', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { try { localStorage.removeItem('abhyas_session_id'); } catch {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
  await page.waitForTimeout(500);

  const input = page.locator('input[aria-label="Your question"]');
  for (let attempt = 0; attempt < 2; attempt++) {
    api = null;
    await input.fill(question);
    await page.locator('button[type="submit"]').click();
    await page.waitForTimeout(1000);
    try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'visible', timeout: 8000 }); } catch {}
    try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'detached', timeout: 150000 }); } catch {}
    await page.waitForTimeout(1200);
    if (api && typeof api.response === 'string' && api.response.trim()) break; // one retry allowed
  }

  // Try to bring the full answer into view before capturing.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(300);

  const answer = (await page.locator('.prose-container').last().innerText()).trim();
  const noteCount = await page.getByText('Searched the web', { exact: false }).count();
  const links = await page.locator('a[target="_blank"][href^="http"]').evaluateAll(
    (els) => els.map((a) => ({ text: a.textContent.trim(), href: a.href, target: a.target }))
  );
  const sources = Array.isArray(api?.webSources) ? api.webSources : [];
  const shot = `ws2-${n}-${vp.tag}.png`;
  await page.screenshot({ path: path.join(OUT, shot) });

  report.push({ n, vp: vp.tag, question, answer, links, sources, noteCount, apiError: api?.error || null, shot });
  console.log(`\n========== ws2-${n}-${vp.tag} | ${question} ==========`);
  console.log('ANSWER (word for word):\n' + answer);
  console.log('CHIPS:');
  links.forEach((l, i) => console.log(`  ${i + 1}. ${l.text} -> ${l.href} (target=${l.target})`));
  if (!links.length) console.log('  (none)');
  console.log(`searched-note=${noteCount} apiSources=${sources.length} apiError=${api?.error || 'none'}`);
  await page.close();
}

const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });
try {
  for (const vp of VIEWPORTS) {
    for (let i = 0; i < QUESTIONS.length; i++) {
      await ask(browser, vp, i + 1, QUESTIONS[i]);
    }
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(OUT, 'ws2-gui-report.json'), JSON.stringify(report, null, 2));
console.log('\nDone. ' + report.length + ' screenshots written to .qa/shots/');
