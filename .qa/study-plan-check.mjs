// Study-plan E2E: generate a real plan through the UI at 1440x900 + 390x844.
// Fills the form, clicks Generate, waits up to 120s for the AI result,
// screenshots .qa/shots/study-plan-d.png and study-plan-m.png (fullPage),
// and asserts the plan is rendered as headings/lists/tables — not raw
// markdown or JSON — with a visible loading state and no page overflow.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = new URL('./shots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const EXAM = 'SSC CGL';
const WEAK = 'Algebra, Syllogism';

const consoleErrors = [];
const failedRequests = [];

async function runViewport(browser, { width, height, shot }) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[${shot}] ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => consoleErrors.push(`[${shot}] PAGEERROR: ${String(e).slice(0, 300)}`));
  page.on('requestfailed', (r) => failedRequests.push(`[${shot}] ${r.url().slice(0, 160)} :: ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(`[${shot}] HTTP ${r.status()} ${r.url().slice(0, 160)}`); });

  await page.goto(BASE + '/study-plan', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#exam-type', { timeout: 15000 });
  await page.waitForTimeout(800);

  // Fill the form exactly as a student would.
  await page.selectOption('#exam-type', EXAM);
  await page.fill('#weak-areas', WEAK);
  const genButton = page.getByRole('button', { name: /Create Roadmap/i });
  await genButton.waitFor({ timeout: 10000 });
  if (!(await genButton.isEnabled())) throw new Error(`[${shot}] Generate button not enabled after filling form`);

  // The free router occasionally returns an empty answer (502). Like a user,
  // screenshot the readable error banner, then click Generate once more.
  let loadingSeen = false;
  let loadingText = '';
  let outcome = 'timeout';
  for (let attempt = 1; attempt <= 2; attempt++) {
    await genButton.click();

    // --- Loading state: button flips to a spinner + "Generating Plan..." and is disabled.
    try {
      await page.getByRole('button', { name: /Generating Plan/i }).waitFor({ timeout: 5000 });
      loadingSeen = true;
      loadingText = (await page.getByRole('button', { name: /Generating Plan/i }).innerText()).replace(/\s+/g, ' ');
      const disabled = await page.getByRole('button', { name: /Generating Plan/i }).isDisabled();
      loadingText += ` disabled=${disabled}`;
    } catch { /* fall through: result/error wait below will surface the failure */ }

    // --- Wait up to 120s for the real AI plan (or a readable error banner).
    outcome = 'timeout';
    try {
      await page.waitForFunction(
        () => {
          const t = document.body.innerText;
          return t.includes('Your 4-Week Custom Roadmap') || t.includes('Failed to generate study plan:');
        },
        null,
        { timeout: 120000 }
      );
      outcome = (await page.locator('body').innerText()).includes('Failed to generate study plan:')
        ? 'error'
        : 'plan';
    } catch {
      outcome = 'timeout';
    }
    await page.waitForTimeout(1200); // let Markdown/KaTeX finish settling
    if (outcome === 'plan') break;
    console.log(JSON.stringify({ shot, attempt, outcome, note: 'error/timeout - screenshotting banner then retrying once' }));
    await page.evaluate(() => { const m = document.querySelector('main'); if (m) m.scrollTop = 0; });
    await page.screenshot({ path: OUT + shot.replace('.png', `-error-${attempt}.png`), fullPage: true }).catch(() => {});
  }

  // Scroll the app's internal <main> scroller to the top so the screenshot
  // starts at the form/result header (page itself is h-dvh/overflow-hidden).
  await page.evaluate(() => {
    const main = document.querySelector('main');
    if (main) main.scrollTop = 0;
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(400);

  const checks = await page.evaluate(() => {
    const bodyText = document.body.innerText || '';
    const prose = document.querySelector('.prose-container');
    const proseText = prose ? prose.innerText : '';
    const card = [...document.querySelectorAll('h2')].find((h) => h.textContent.includes('Your 4-Week'));
    const cardEl = card?.closest('.rounded-2xl');
    const cardRect = cardEl?.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    // Raw-markdown leakage in the *visible* text: a rendered plan must not
    // show literal markdown syntax or a JSON blob.
    const rawHits = proseText.match(/\*\*|__|^#{1,6}\s|\|\s*[-:]{3,}|```|\{[\s\S]{0,40}"plan"/gm) ?? [];
    const rawIdx = proseText.indexOf('**');
    const rawContext = rawIdx >= 0 ? proseText.slice(Math.max(0, rawIdx - 250), rawIdx + 250) : '';
    const tablesInfo = [...(prose?.querySelectorAll('table') ?? [])].map((t) => {
      const wrap = t.closest('.overflow-x-auto') || t.parentElement;
      return { cols: t.rows?.[0]?.cells?.length ?? 0, tableSW: t.scrollWidth, wrapCW: wrap?.clientWidth ?? null, wrapSW: wrap?.scrollWidth ?? null };
    });
    // A pipe table rendered as text (e.g. "| Week |") would also be raw.
    const pipeLines = proseText.split('\n').filter((l) => /^\|.*\|\s*$/.test(l.trim())).length;
    return {
      outcomeHint: bodyText.includes('Your 4-Week Custom Roadmap') ? 'plan' : bodyText.includes('Failed to generate study plan:') ? 'error' : 'none',
      hasResultHeading: bodyText.includes('Your 4-Week Custom Roadmap'),
      hasError: bodyText.includes('Failed to generate study plan:'),
      errorText: (bodyText.match(/Failed to generate study plan:[^\n]*/)?.[0] || '').slice(0, 300),
      modelBadge: (bodyText.match(/via\s+\S+/)?.[0] || '').slice(0, 120),
      proseLen: proseText.length,
      prosePreview: proseText.replace(/\s+/g, ' ').slice(0, 500),
      proseText,
      rawContext,
      tablesInfo,
      h2: prose?.querySelectorAll('h2').length ?? 0,
      h3: prose?.querySelectorAll('h3').length ?? 0,
      lists: (prose?.querySelectorAll('ul, ol').length ?? 0),
      listItems: (prose?.querySelectorAll('li').length ?? 0),
      tables: (prose?.querySelectorAll('table').length ?? 0),
      paragraphs: (prose?.querySelectorAll('p').length ?? 0),
      rawHits: rawHits.slice(0, 5),
      pipeLines,
      hasJson: /\{\s*"plan"\s*:/.test(bodyText),
      examNamed: proseText.includes('SSC CGL') || bodyText.includes('SSC CGL'),
      vw,
      pageScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      card: cardRect ? { left: Math.round(cardRect.left), right: Math.round(cardRect.right), width: Math.round(cardRect.width) } : null,
      mainScrollHeight: document.querySelector('main')?.scrollHeight ?? null,
      mainClientHeight: document.querySelector('main')?.clientHeight ?? null,
    };
  });

  await page.screenshot({ path: OUT + shot, fullPage: true });
  // Diagnostic viewport shots (gitignored) at mid/end of the long plan, so
  // rendering past the first fold (tables, lists, later weeks) is eyeball-
  // verified too. The app scrolls inside <main>, so a fullPage shot alone
  // only captures the first viewport.
  for (const [suffix, frac] of [['-mid.png', 0.45], ['-end.png', 1]]) {
    await page.evaluate((f) => {
      const main = document.querySelector('main');
      if (main) main.scrollTop = Math.round((main.scrollHeight - main.clientHeight) * f);
    }, frac);
    await page.waitForTimeout(500);
    await page.screenshot({ path: OUT + shot.replace('.png', suffix) });
  }
  await page.evaluate(() => { const main = document.querySelector('main'); if (main) main.scrollTop = 0; });
  await page.waitForTimeout(300);
  const shotInfo = fs.statSync(OUT + shot);
  console.log(JSON.stringify({ shot, width, height, loadingSeen, loadingText, outcome, checks: { ...checks, proseText: checks.proseText.slice(0, 300) + '…' }, shotBytes: shotInfo.size }, null, 2));
  await page.close();
  return { shot, loadingSeen, loadingText, outcome, checks };
}

const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });
const results = [];
results.push(await runViewport(browser, { width: 1440, height: 900, shot: 'study-plan-d.png' }));
results.push(await runViewport(browser, { width: 390, height: 844, shot: 'study-plan-m.png' }));
await browser.close();

const report = { results, consoleErrors, failedRequests, checkedAt: new Date().toISOString() };
fs.writeFileSync(OUT + 'study-plan-check-report.json', JSON.stringify(report, null, 2));
console.log('CONSOLE ERRORS:', consoleErrors);
console.log('FAILED REQUESTS:', failedRequests);

const pass = results.every((r) =>
  r.outcome === 'plan' && r.loadingSeen &&
  r.checks.hasResultHeading && !r.checks.hasError && !r.checks.hasJson &&
  r.checks.rawHits.length === 0 && r.checks.pipeLines === 0 &&
  r.checks.proseLen > 1000 && (r.checks.h2 + r.checks.h3) >= 2 &&
  r.checks.pageScrollWidth <= r.checks.vw && r.checks.bodyScrollWidth <= r.checks.vw &&
  (!r.checks.card || (r.checks.card.left >= 0 && r.checks.card.right <= r.checks.vw))
);
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
