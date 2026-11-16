// Live-model GUI check: two real free-model answers in /chat on desktop.
// Screenshots: .qa/shots/render-live-{1,2}.png. Raw API responses are saved
// alongside (no keys, just the model's answer) for reproducing regressions.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:3100';
const QA = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(QA, 'shots');
const QUESTIONS = ['Explain simple interest with an example', 'Explain compound interest with a 2-year example'];
const FORBIDDEN = ['\\frac', '\\text{', '$$', '**', '## ', '\\[', '\\(', '\\times', '\u20E3', '\uFE0F'];

const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });
const raws = [];
let failures = 0;
try {
  for (let i = 0; i < QUESTIONS.length; i++) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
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

    const input = page.locator('input[aria-label="Your question"]');
    for (let attempt = 0; attempt < 2; attempt++) {
      api = null;
      await page.waitForTimeout(700);
      await input.fill(QUESTIONS[i]);
      await page.waitForFunction(() => !document.querySelector('button[type="submit"]')?.disabled, null, { timeout: 15000 });
      await page.locator('button[type="submit"]').click();
      await page.locator('[aria-label="Loading"]').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
      await page.locator('[aria-label="Loading"]').waitFor({ state: 'detached', timeout: 170000 }).catch(() => {});
      await page.waitForTimeout(600);
      if (api && typeof api.response === 'string' && api.response.trim()) break;
    }
    if (!api?.response?.trim()) { console.log(`FAIL | live-${i + 1}: empty answer / provider error`); failures++; await page.close(); continue; }

    const dom = await page.evaluate(() => {
      const prose = [...document.querySelectorAll('.prose-container')].pop();
      const displays = [...document.querySelectorAll('.katex-display')];
      return {
        text: prose ? prose.innerText : '',
        displays: displays.map((d) => ({ content: (d.textContent || '').trim(), hasKatex: !!d.querySelector('.katex') })),
      };
    });
    const problems = [];
    for (const needle of FORBIDDEN) if (dom.text.includes(needle)) problems.push(`raw ${JSON.stringify(needle)}`);
    if (!dom.displays.length) problems.push('no display math');
    dom.displays.forEach((d, j) => {
      if (!d.content || !d.hasKatex) problems.push(`bad display #${j}`);
    });

    await page.evaluate(() => {
      const prose = [...document.querySelectorAll('.prose-container')].pop();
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
    const shot = path.join(SHOTS, `render-live-${i + 1}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    raws.push({ n: i + 1, question: QUESTIONS[i], model: api.model, response: api.response, shot: path.basename(shot), problems });
    console.log(`${problems.length ? 'FAIL' : 'PASS'} | live-${i + 1} | displays=${dom.displays.length} model=${api.model} shot=${path.basename(shot)}`);
    problems.forEach((p) => console.log('   - ' + p));
    if (problems.length) failures++;
    await page.close();
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(SHOTS, 'render-live-raw.json'), JSON.stringify(raws, null, 2));
console.log(failures === 0 ? 'LIVE OK' : `LIVE FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
