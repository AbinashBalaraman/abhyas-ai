// Chat E2E: 4 questions through UI at 1440x900 + 1 at 390x844 mobile.
// Asks via the real input, waits up to 90s per answer, screenshots each answer.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = new URL('./shots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const QUESTIONS = [
  { tag: 'chat-a', q: 'Solve x^2 - 5x + 6 = 0 and show the steps' },
  { tag: 'chat-b', q: 'If all roses are flowers and some flowers fade quickly, can we conclude some roses fade quickly?' },
  { tag: 'chat-c', q: 'Who was the first Governor-General of independent India?' },
  { tag: 'chat-d', q: 'Explain your answer to the previous question in one line.' },
];

const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });
const consoleErrors = [], failedRequests = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => consoleErrors.push('PAGEERROR: ' + String(e).slice(0, 300)));
page.on('requestfailed', (r) => failedRequests.push(r.url().slice(0, 160) + ' :: ' + r.failure()?.errorText));
page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(`HTTP ${r.status()} ${r.url().slice(0, 160)}`); });

await page.goto(BASE + '/chat', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
await page.waitForTimeout(1000); // let the initial history GET finish before reload (avoids a harness-caused abort)
// fresh session so history from another session doesn't pollute the test
await page.evaluate(() => { try { localStorage.removeItem('abhyas_session_id'); } catch {} });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
await page.waitForTimeout(1500);

async function ask(tag, q) {
  const before = await page.locator('text=AI Tutor').count();
  const input = page.locator('input[aria-label="Your question"]');
  await input.fill(q);
  await page.locator('button[type="submit"]').click();
  // wait for loading indicator to appear then disappear (max 90s)
  await page.waitForTimeout(1200);
  try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'visible', timeout: 8000 }); } catch {}
  // wait until loading gone
  try {
    await page.locator('[aria-label="Loading"]').waitFor({ state: 'detached', timeout: 90000 });
  } catch { /* may never appear; check below */ }
  await page.waitForTimeout(1500);
  // scroll last message into view
  await page.locator('div').last().scrollIntoViewIfNeeded().catch(() => {});
  // Only the rendered answer matters. page.content() also contains Next's
  // inline RSC payload with the raw markdown, which would flag every answer
  // that used \[...\] delimiters even though the UI rendered clean KaTeX.
  const html = await page.locator('.prose-container').last().innerHTML().catch(() => '');
  const bodyText = (await page.locator('body').innerText()).slice(-3000);
  const katexCount = await page.locator('.katex').count();
  const loadingVisible = await page.locator('[aria-label="Loading"]').count();
  await page.screenshot({ path: OUT + tag + '.png' });
  const inputBox = await page.locator('input[aria-label="Your question"]').boundingBox().catch(() => null);
  const selectsDesktop = await page.locator('select').evaluateAll((els) => els.map((s) => s.options[s.selectedIndex]?.text));
  const widthCheck = await page.evaluate(() => {
    const form = document.querySelector('form');
    const bubbles = [...document.querySelectorAll('.prose-container')].map((el) => el.closest('div.rounded-2xl'));
    const lastBubble = bubbles[bubbles.length - 1];
    const fr = form?.getBoundingClientRect(); const br = lastBubble?.getBoundingClientRect();
    return { form: fr && { left: fr.left, width: fr.width }, lastBubble: br && { left: br.left, width: br.width }, deltaWidth: fr && br ? Math.abs(fr.width - br.width) : null };
  });
  const checks = {
    tag, q, katexCount, loadingVisible, inputBox, selectsDesktop, widthCheck,
    rawDelim: /\\\[|\\\(|\$\$/.test(bodyText) ? bodyText.match(/\\\[|\\\(|\$\$/g)?.slice(0, 5) : null,
    rawDelimInHtml: html.includes('\\[') || html.includes('\\('),
    tail: bodyText.replace(/\s+/g, ' ').slice(-800),
  };
  console.log(JSON.stringify(checks, null, 2));
  return checks;
}

const results = [];
for (const { tag, q } of QUESTIONS) results.push(await ask(tag, q));

// mobile
const mp = await browser.newPage({ viewport: { width: 390, height: 844 } });
mp.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('[mobile] ' + m.text().slice(0, 300)); });
mp.on('pageerror', (e) => consoleErrors.push('[mobile] PAGEERROR: ' + String(e).slice(0, 300)));
mp.on('requestfailed', (r) => failedRequests.push('[mobile] ' + r.url().slice(0, 160) + ' :: ' + r.failure()?.errorText));
await mp.goto(BASE + '/chat', { waitUntil: 'domcontentloaded', timeout: 30000 });
await mp.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
await mp.waitForTimeout(1000); // let the initial history GET finish before reload (avoids a harness-caused abort)
await mp.evaluate(() => { try { localStorage.removeItem('abhyas_session_id'); } catch {} });
await mp.reload({ waitUntil: 'domcontentloaded' });
await mp.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
await mp.waitForTimeout(1200);
await mp.locator('input[aria-label="Your question"]').fill('Solve x^2 - 5x + 6 = 0 and show the steps');
await mp.locator('button[type="submit"]').click();
await mp.waitForTimeout(1200);
try { await mp.locator('[aria-label="Loading"]').waitFor({ state: 'detached', timeout: 90000 }); } catch {}
await mp.waitForTimeout(1200);
const mobileKatex = await mp.locator('.katex').count();
await mp.screenshot({ path: OUT + 'chat-mobile.png' });
// layout checks: mobile header height, model-select count, heading math box
const mobileChecks = await mp.evaluate(() => {
  const h1 = document.querySelector('h1');
  const input = document.querySelector('input[aria-label="Your question"]');
  const selects = [...document.querySelectorAll('select')].map((s) => s.options[s.selectedIndex]?.text);
  const headingsWithMath = [...document.querySelectorAll('.prose-container h1,.prose-container h2,.prose-container h3,.prose-container h4')]
    .map((h) => { const k = h.querySelector('.katex'); if (!k) return null; const hb = h.getBoundingClientRect(), kb = k.getBoundingClientRect(); return { text: h.textContent.replace(/\s+/g, ' ').slice(0, 120), headingWidth: hb.width, headingHeight: hb.height, katexWidth: kb.width, katexHeight: kb.height, inside: kb.left >= hb.left - 1 && kb.right <= hb.right + 1 }; })
    .filter(Boolean);
  const listItemsWithMath = [...document.querySelectorAll('.prose-container li')].filter((li) => li.querySelector('.katex')).length;
  return {
    h1Top: h1?.getBoundingClientRect().top, h1Height: h1?.getBoundingClientRect().height,
    inputTop: input?.getBoundingClientRect().top,
    visibleSelects: selects,
    headingsWithMath, listItemsWithMath,
  };
});
console.log(JSON.stringify({ mobileKatex, mobileChecks, mobileTail: (await mp.locator('body').innerText()).replace(/\s+/g, ' ').slice(-600) }, null, 2));

// mobile drawer open: model picker + nav inside drawer
await mp.locator('button[aria-label="Open menu"]').click();
await mp.waitForTimeout(600);
await mp.screenshot({ path: OUT + 'chat-mobile-drawer.png' });
const drawerSelect = await mp.locator('aside select:visible').evaluate((s) => s.options[s.selectedIndex]?.text).catch(() => null);
console.log(JSON.stringify({ drawerSelect }, null, 2));
await mp.locator('button[aria-label="Close menu"]').click().catch(() => {});
await mp.waitForTimeout(400);

// study-plan: shared picker source + label not truncated
const sp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
sp.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('[study-plan] ' + m.text().slice(0, 300)); });
sp.on('pageerror', (e) => consoleErrors.push('[study-plan] PAGEERROR: ' + String(e).slice(0, 300)));
await sp.goto(BASE + '/study-plan', { waitUntil: 'domcontentloaded', timeout: 30000 });
await sp.waitForTimeout(1500);
const studyPlanSelects = await sp.locator('select').evaluateAll((els) => els.map((s) => ({ id: s.id, label: s.options[s.selectedIndex]?.text, width: s.getBoundingClientRect().width })));
await sp.screenshot({ path: OUT + 'study-plan.png' });
console.log(JSON.stringify({ studyPlanSelects }, null, 2));

await browser.close();
const report = { results, mobileChecks, drawerSelect, studyPlanSelects, consoleErrors, failedRequests };
fs.writeFileSync(OUT + 'chat-e2e-report.json', JSON.stringify(report, null, 2));
console.log('CONSOLE ERRORS:', consoleErrors);
console.log('FAILED REQUESTS:', failedRequests);
