// Web-search E2E with the real free model, at 1440x900 and 390x844.
// (a) "When is the SSC CGL 2026 exam?" -> web search used, source links shown,
//     no invented date that is absent from the returned source text.
// (b) "Explain simple interest with an example" -> no web search.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = new URL('./shots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const CHECKS = [
  { tag: 'websearch', question: 'When is the SSC CGL 2026 exam?', expectSearch: true, shot: (t) => `websearch-${t}.png` },
  { tag: 'nosearch', question: 'Explain simple interest with an example', expectSearch: false, shot: () => 'nosearch-d.png' },
];
const VIEWPORTS = [
  { tag: 'd', width: 1440, height: 900 },
  { tag: 'm', width: 390, height: 844 },
];

const report = [];
let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`);
}

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
const DATE_RE = new RegExp(`\\b(?:\\d{1,2}\\s+(?:${MONTHS})\\w*\\,?\\s+20\\d{2}|(?:${MONTHS})\\w*\\s+\\d{1,2}\\,?\\s+20\\d{2}|(?:${MONTHS})\\w*\\s+20\\d{2}|20\\d{2}-\\d{2}-\\d{2}|\\d{1,2}\\/\\d{1,2}\\/20\\d{2})\\b`, 'gi');
// Today's date is injected by the system prompt ("CURRENT REAL-WORLD DATE")
// and is allowed even though no search result contains it.
const now = new Date();
const TODAY = [
  now.toISOString().slice(0, 10),
  now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
  now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
];

async function ask(browser, vp, spec, skipIfDone) {
  if (skipIfDone && spec.tag === 'nosearch') return;
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
  let api = null;
  page.on('response', async (r) => {
    if (r.url().endsWith('/api/chat') && r.request().method() === 'POST') {
      try { api = await r.json(); } catch { /* ignore */ }
    }
  });
  await page.goto(BASE + '/chat', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => { try { localStorage.removeItem('abhyas_session_id'); } catch {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[aria-label="Your question"]', { timeout: 15000 });
  await page.waitForTimeout(600);

  const input = page.locator('input[aria-label="Your question"]');
  for (let attempt = 0; attempt < 2; attempt++) {
    api = null;
    await input.fill(spec.question);
    await page.locator('button[type="submit"]').click();
    await page.waitForTimeout(1000);
    try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'visible', timeout: 8000 }); } catch {}
    try { await page.locator('[aria-label="Loading"]').waitFor({ state: 'detached', timeout: 150000 }); } catch {}
    await page.waitForTimeout(1000);
    if (api && typeof api.response === 'string' && api.response.trim()) break; // one retry allowed
  }

  const answer = (await page.locator('.prose-container').last().innerText()).trim();
  const noteCount = await page.getByText('Searched the web', { exact: false }).count();
  const links = await page.locator('a[target="_blank"][href^="http"]').evaluateAll(
    (els) => els.map((a) => ({ text: a.textContent.trim(), href: a.href }))
  );
  const sources = Array.isArray(api?.webSources) ? api.webSources : [];
  const sourceText = sources.map((s) => `${s.title} ${s.url} ${s.snippet || ''} ${s.content || ''}`).join('\n');
  const dates = answer.match(DATE_RE) || [];
  const invented = dates.filter((d) =>
    !sourceText.includes(d) && !TODAY.some((t) => t.toLowerCase() === d.toLowerCase()));

  await page.screenshot({ path: OUT + spec.shot(vp.tag) });
  report.push({ tag: spec.tag, vp: vp.tag, answer, links, sources, dates, invented, noteCount, apiError: api?.error || null });
  console.log(`\n--- ${spec.tag}-${vp.tag} ANSWER (word for word) ---\n${answer}`);
  console.log(`--- ${spec.tag}-${vp.tag} SOURCE LINKS ---`);
  links.forEach((l, i) => console.log(`  ${i + 1}. ${l.text} -> ${l.href}`));
  if (!links.length) console.log('  (none)');

  const prefix = `[${spec.tag}-${vp.tag}]`;
  check(`${prefix} AI returned an answer`, answer.length > 20, `len=${answer.length}`);
  if (spec.expectSearch) {
    check(`${prefix} search was used`, sources.length >= 1 && noteCount >= 1, `sources=${sources.length} note=${noteCount}`);
    check(`${prefix} >= 1 clickable source link`, links.length >= 1, `links=${links.length}`);
    check(`${prefix} answer mentions a source`,
      sources.some((s) => answer.includes(s.title) || answer.includes(s.url) || answer.toLowerCase().includes('official')),
      `first=${sources[0]?.title || 'none'}`);
    check(`${prefix} no invented date`, invented.length === 0, `dates=${JSON.stringify(dates)} invented=${JSON.stringify(invented)}`);
  } else {
    check(`${prefix} no web search for stable concept`, sources.length === 0 && noteCount === 0 && links.length === 0,
      `sources=${sources.length} note=${noteCount} links=${links.length}`);
  }
  await page.close();
}

const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });
try {
  for (const vp of VIEWPORTS) {
    await ask(browser, vp, CHECKS[0], false); // websearch-d / websearch-m
  }
  await ask(browser, VIEWPORTS[0], CHECKS[1], false); // nosearch-d
} finally {
  await browser.close();
}

fs.writeFileSync(OUT + 'websearch-check-report.json', JSON.stringify({ report, failures, checkedAt: new Date().toISOString() }, null, 2));
console.log(`\nSUMMARY: ${failures === 0 ? 'PASS' : 'FAIL'} (${failures} failed checks)`);
process.exit(failures === 0 ? 0 : 1);
