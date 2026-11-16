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

const MONTH_NUM = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const MON = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const RANGE = '(?:\\s*(?:to|through|[-–—])\\s*(\\d{1,2}))?';

/** Canonicalize every date in a text to YYYY-MM-DD / YYYY-MM, including
 *  ranges like "November 4 to 7, 2026" and "4–7 November 2026", so that a
 *  sourced date counts as sourced regardless of day/month word order. */
function canonicalDates(text) {
  const set = new Set();
  const num = (m) => MONTH_NUM[m.slice(0, 3).toLowerCase()];
  const add = (y, m, d) => set.add(`${y}-${String(m).padStart(2, '0')}${d ? '-' + String(d).padStart(2, '0') : ''}`);
  let re = new RegExp(`\\b(${MON})\\.?\\s+(\\d{1,2})${RANGE}[,\\s]+(20\\d{2})\\b`, 'gi');
  for (const m of text.matchAll(re)) { add(m[4], num(m[1]), m[2]); if (m[3]) add(m[4], num(m[1]), m[3]); }
  re = new RegExp(`\\b(\\d{1,2})${RANGE}\\s+(${MON})\\.?,?\\s+(20\\d{2})\\b`, 'gi');
  for (const m of text.matchAll(re)) { add(m[4], num(m[3]), m[1]); if (m[2]) add(m[4], num(m[3]), m[2]); }
  // "August and September 2026" shares one year across two month names.
  re = new RegExp(`\\b(${MON})\\.?\\s+(?:and|&|to|[-–—])\\s+(${MON})\\.?\\s+(20\\d{2})\\b`, 'gi');
  for (const m of text.matchAll(re)) { add(m[3], num(m[1]), null); add(m[3], num(m[2]), null); }
  re = new RegExp(`\\b(${MON})\\.?\\s+(20\\d{2})\\b`, 'gi');
  for (const m of text.matchAll(re)) add(m[2], num(m[1]), null);
  re = /\b(20\d{2})-(\d{2})-(\d{2})\b/g;
  for (const m of text.matchAll(re)) add(m[1], Number(m[2]), Number(m[3]));
  re = /\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/g;
  for (const m of text.matchAll(re)) add(m[3], Number(m[1]), Number(m[2]));
  return set;
}

// Today's date is injected by the system prompt ("CURRENT REAL-WORLD DATE")
// and is allowed even though no search result contains it.
const now = new Date();
const TODAY_DATES = canonicalDates(
  `${now.toISOString().slice(0, 10)} ${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`
);

// A shown source must not be an obvious false friend of an exam acronym
// (US Social Security, Scottsdale College, dictionaries, etc.).
const JUNK_HOST = /(^|\.)(ssa\.gov|scottsdalecc\.edu|servicespring\.com|sscunderground\.com|dictionary\.cambridge\.org|cambridge\.org|merriam-webster\.com|thefreedictionary\.com|baike\.baidu\.com|iciba\.com|current\.com|colorado\.edu)(\/|$)/i;
const EXAM_TOKENS = ['ssc', 'cgl', 'chsl', 'upsc', 'ibps', 'rrb', 'ntpc', 'probationary officer', 'staff selection commission', 'railway recruitment'];

function irrelevantReason(link, question) {
  let host = '';
  try { host = new URL(link.href).hostname.replace(/^www\./, ''); } catch { return 'unparseable URL'; }
  if (JUNK_HOST.test(host)) return `junk domain ${host}`;
  const q = (question || '').toLowerCase();
  const identity = EXAM_TOKENS.filter((t) => q.includes(t));
  if (identity.length === 0) return null; // control concept question
  const hay = `${link.text} ${link.href}`.toLowerCase();
  if (!identity.some((t) => hay.includes(t))) return `off-topic source ${host}`;
  return null;
}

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
    // A 19-char fragment ("Based on the latest") is effectively an empty free-
    // model answer — retry it just like a blank one (one retry, as allowed).
    if (api && typeof api.response === 'string' && api.response.trim().length > 40) break;
  }

  const answer = (await page.locator('.prose-container').last().innerText()).trim();
  const noteCount = await page.getByText('Searched the web', { exact: false }).count();
  const links = await page.locator('a[target="_blank"][href^="http"]').evaluateAll(
    (els) => els.map((a) => ({ text: a.textContent.trim(), href: a.href }))
  );
  const sources = Array.isArray(api?.webSources) ? api.webSources : [];
  // publishedDate is part of the source metadata shown to the model too, and
  // free models often use narrow no-break spaces ("28 Sep 2026") in answers.
  const sourceText = sources.map((s) => `${s.title} ${s.url} ${s.publishedDate || ''} ${s.snippet || ''} ${s.content || ''}`).join('\n');
  const dates = answer.match(DATE_RE) || [];
  const knownDates = new Set([...canonicalDates(sourceText), ...TODAY_DATES]);
  const invented = dates.filter((d) => {
    const forms = [...canonicalDates(d)];
    return forms.length
      ? !forms.some((f) => knownDates.has(f))
      : !sourceText.toLowerCase().includes(d.toLowerCase());
  });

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
    check(`${prefix} at most 3 source links`, links.length <= 3, `links=${links.length}`);
    const badLinks = links
      .map((l) => ({ l, why: irrelevantReason(l, spec.question) }))
      .filter((x) => x.why);
    check(`${prefix} no clearly irrelevant source chips`, badLinks.length === 0,
      badLinks.map((x) => `${x.l.href} (${x.why})`).join(' | ') || 'all relevant');
    const citedNums = [...answer.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1]));
    const citedMatchesChip = sources.some((s) => typeof s.citation === 'number' && citedNums.includes(s.citation));
    check(`${prefix} answer mentions a source`,
      sources.some((s) => answer.includes(s.title) || answer.includes(s.url) || answer.toLowerCase().includes('official')) || citedMatchesChip,
      `first=${sources[0]?.title || 'none'} cites=${JSON.stringify(citedNums)}`);
    // Every [n] the answer cites must be matchable to a numbered chip.
    const chipNums = links.map((l) => Number(l.text.match(/^\[(\d{1,2})\]/)?.[1])).filter(Number.isFinite);
    if (citedNums.length && chipNums.length) {
      const missing = citedNums.filter((n) => !chipNums.includes(n));
      check(`${prefix} every cited [n] appears on a chip`, missing.length === 0,
        `cited=${JSON.stringify(citedNums)} chips=${JSON.stringify(chipNums)}`);
    }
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
