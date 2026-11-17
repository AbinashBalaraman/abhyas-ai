// Close the five never-executed test-matrix rows (E2 scroll-restore, E3, E4,
// E5, E8, F6). Real GUI checks at 1440x900, plus 390x844 for E4.
// Every row ends with a screenshot that is opened by hand before recording.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = new URL('./shots/rows-closeout/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function rec(row, status, evidence, shot) {
  results.push({ row, status, evidence, shot });
  console.log(`${status} | ${row} | ${evidence}${shot ? ' | ' + shot : ''}`);
}

const V = { d: { width: 1440, height: 900 }, m: { width: 390, height: 844 } };
const shotPath = (name) => OUT + name;

async function newPage(browser, viewport) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page._errs = errors;
  return page;
}

async function settle(page, ms = 350) { await page.waitForTimeout(ms); }

async function cardIndicator(page) {
  return page.evaluate(() => {
    const m = document.body.innerText.match(/Card\s+(\d+)\s+of\s+(\d+)/);
    return m ? { index: parseInt(m[1], 10), total: parseInt(m[2], 10), text: m[0] } : null;
  });
}

async function dashCounts(page) {
  return page.evaluate(() => {
    const out = {};
    document.querySelectorAll('div').forEach((d) => {
      const labs = [...d.querySelectorAll('div')].map((x) => x.textContent.trim());
      if (labs.includes('Chapters Read')) {
        const s = d.querySelector('span[class*="text-4xl"]');
        if (s) out.chapters = parseInt(s.textContent.trim(), 10);
      }
      if (labs.includes('Cards Mastered')) {
        const s = d.querySelector('span[class*="text-4xl"]');
        if (s) out.cards = parseInt(s.textContent.trim(), 10);
      }
    });
    return out;
  });
}

const browser = await chromium.launch({ headless: process.env.INSTABOX_HEADLESS !== '0' });

try {
  /* ---------------- E2: scroll restore after closing chapter ---------------- */
  {
    const page = await newPage(browser, V.d);
    await page.goto(BASE + '/chapters', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('div[role="button"]', { timeout: 20000 });
    await settle(page, 400);
    // The app scrolls inside <main class="overflow-y-auto">, not the window.
    const before = await page.evaluate(() => {
      const main = document.querySelector('main');
      main.scrollTop = 700;
      return { y: Math.round(main.scrollTop), h: main.scrollHeight, client: main.clientHeight };
    });
    await settle(page, 250);
    const scrolled = await page.evaluate(() => Math.round(document.querySelector('main').scrollTop));
    // Click a card already visible in the scrolled viewport so Playwright's
    // auto-scroll-into-view does not itself reset the scroll position.
    const visIdx = await page.evaluate(() => {
      const main = document.querySelector('main');
      const mr = main.getBoundingClientRect();
      const cards = [...document.querySelectorAll('div[role="button"]')];
      for (let i = 0; i < cards.length; i++) {
        const r = cards[i].getBoundingClientRect();
        const cy = (r.top + r.bottom) / 2;
        if (cy > mr.top + 60 && cy < mr.bottom - 60) return i;
      }
      return -1;
    });
    await page.locator('div[role="button"]').nth(visIdx).click();
    await page.waitForSelector('[role="dialog"]', { timeout: 20000 });
    await settle(page, 250);
    const modalOpen = await page.evaluate(() => {
      const r = document.querySelector('[role="dialog"] [data-qa], [role="dialog"] h2');
      return { open: !!document.querySelector('[role="dialog"]'), title: r ? r.textContent.trim().slice(0, 60) : (document.querySelector('[role="dialog"] h2')?.textContent || '').trim().slice(0, 60) };
    });
    await page.keyboard.press('Escape');
    await settle(page, 300);
    const after = await page.evaluate(() => ({
      y: Math.round(document.querySelector('main').scrollTop),
      open: !!document.querySelector('[role="dialog"]'),
    }));
    const ok = !after.open && scrolled > 0 && Math.abs(after.y - scrolled) <= 2;
    const p = shotPath('E2-scroll-restore-d.png');
    await page.screenshot({ path: p });
    rec('E2-scroll', ok ? 'PASS' : 'FAIL',
      `scrolled <main> to y=${scrolled} (content height ${before.h}, viewport ${before.client}); clicked visible card #${visIdx} -> opened "${modalOpen.title}", pressed Escape; modal closed=${!after.open} and scroll returned to y=${after.y} (delta ${Math.abs(after.y - scrolled)}px). pageerrors=${page._errs.length}`,
      p);
    await page.close();
  }

  /* ---------------- E3: direct deep link in a fresh tab ---------------- */
  {
    const page = await newPage(browser, V.d);
    // Fresh tab, no navigation from the list. Use a real chapter id with a slash.
    const url = BASE + '/chapters/Quantitative_Aptitude/01_Number_System';
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('[data-qa="chapter-deeplink"]', { timeout: 20000 });
    await settle(page, 500);
    const info = await page.evaluate(() => {
      const c = document.querySelector('[data-qa="chapter-deeplink-content"]');
      const nf = document.querySelector('[data-qa="chapter-deeplink-notfound"]');
      return {
        status: 'dom',
        notFound: !!nf,
        contentLen: c ? c.innerText.length : 0,
        headings: c ? c.querySelectorAll('h1,h2,h3,h4').length : 0,
        katex: c ? c.querySelectorAll('.katex').length : 0,
        title: document.querySelector('[data-qa="chapter-deeplink"] h1')?.textContent.trim() || '',
        backLink: !!document.querySelector('[data-qa="chapter-deeplink"] a[href="/chapters"]'),
      };
    });
    const ok = resp && resp.status() === 200 && !info.notFound && info.contentLen > 500 && info.headings > 2 && info.backLink;
    const p = shotPath('E3-deeplink-d.png');
    await page.screenshot({ path: p });
    rec('E3', ok ? 'PASS' : 'FAIL',
      `fresh tab opened ${url} -> HTTP ${resp ? resp.status() : 'none'}; title="${info.title}", content ${info.contentLen} chars, ${info.headings} headings, ${info.katex} KaTeX, "All chapters" back-link=${info.backLink}, notFound=${info.notFound}. pageerrors=${page._errs.length}`,
      p);
    await page.close();
  }

  /* ---------------- E4: flashcards (desktop + mobile) ---------------- */
  for (const vp of ['d', 'm']) {
    const page = await newPage(browser, V[vp]);
    await page.goto(BASE + '/flashcards', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => /Card\s+\d+\s+of\s+\d+/.test(document.body.innerText), null, { timeout: 20000 });
    await settle(page, 400);

    // (a) index resets to 1 on subject switch: advance on All, then switch.
    const startInd = await cardIndicator(page);
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: 'Next card' }).click();
      await settle(page, 250);
    }
    const advanced = await cardIndicator(page);
    await page.getByRole('button', { name: 'Quantitative Aptitude', exact: true }).click();
    await page.waitForFunction(() => /Card\s+1\s+of\s+5/.test(document.body.innerText), null, { timeout: 20000 });
    await settle(page, 400);
    const resetInd = await cardIndicator(page);
    const resetOk = advanced.index > 1 && resetInd.index === 1 && resetInd.total === 5;

    // (b) flip a card and prove the back is shown.
    await page.locator('.perspective-1000').click();
    await settle(page, 600);
    const flip = await page.evaluate(() => {
      const inner = document.querySelector('.perspective-1000 .transform-style-3d');
      // The back face is the .backface-hidden element that itself carries
      // rotate-y-180; the inner container only gets that class once flipped.
      const back = document.querySelector('.perspective-1000 .backface-hidden.rotate-y-180');
      return {
        rotated: !!inner && inner.className.includes('rotate-y-180'),
        backLabel: back ? (back.querySelector('div')?.textContent || '').trim().slice(0, 40) : '',
        backText: back ? back.innerText.slice(0, 120).replace(/\s+/g, ' ') : '',
      };
    });
    const flipOk = flip.rotated && /Answer & Explanation/.test(flip.backLabel);
    const pFlip = shotPath(`E4-flip-${vp}.png`);
    await page.screenshot({ path: pFlip });

    // (c) mark as mastered, reload, prove still mastered.
    await page.getByRole('button', { name: /Mark as Mastered/ }).click();
    await settle(page, 350);
    const beforeReload = await page.evaluate(() => ({
      btn: [...document.querySelectorAll('button')].some((b) => /Remove from Mastered/.test(b.textContent)),
      badge: /Mastered/.test(document.body.innerText),
      ls: (() => { try { return JSON.parse(localStorage.getItem('mastered_flashcards') || '[]'); } catch { return []; } })(),
    }));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => /Card\s+\d+\s+of\s+\d+/.test(document.body.innerText), null, { timeout: 20000 });
    await settle(page, 600);
    const afterReload = await page.evaluate(() => ({
      btn: [...document.querySelectorAll('button')].some((b) => /Remove from Mastered/.test(b.textContent)),
      ls: (() => { try { return JSON.parse(localStorage.getItem('mastered_flashcards') || '[]'); } catch { return []; } })(),
    }));
    const masterOk = beforeReload.btn && beforeReload.badge && beforeReload.ls.length >= 1 && afterReload.btn && afterReload.ls.length >= 1;
    const pMaster = shotPath(`E4-mastered-${vp}.png`);
    await page.screenshot({ path: pMaster });

    const ok = resetOk && flipOk && masterOk;
    rec(`E4-${vp}`, ok ? 'PASS' : 'FAIL',
      `(a) start=Card ${startInd.index}/${startInd.total} -> advanced=Card ${advanced.index}/${advanced.total} -> subject switch -> Card ${resetInd.index}/${resetInd.total} (reset=${resetOk}); ` +
      `(b) flip rotated=${flip.rotated}, back="${flip.backLabel}", backText="${flip.backText}" (flip=${flipOk}); ` +
      `(c) mastered before reload btn=${beforeReload.btn}/badge=${beforeReload.badge}/ls=${beforeReload.ls.length}, after reload btn=${afterReload.btn}/ls=${afterReload.ls.length} (persist=${masterOk}). pageerrors=${page._errs.length}`,
      `${pFlip} , ${pMaster}`);
    await page.close();
  }

  /* ---------------- E5: end of deck, next stays in range ---------------- */
  {
    const page = await newPage(browser, V.d);
    await page.goto(BASE + '/flashcards', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => /Card\s+\d+\s+of\s+\d+/.test(document.body.innerText), null, { timeout: 20000 });
    await settle(page, 400);
    const start = await cardIndicator(page);
    // Walk to the last card using the real Next button.
    for (let i = 0; i < start.total - 1; i++) {
      await page.getByRole('button', { name: 'Next card' }).click();
      await settle(page, 200);
    }
    const atLast = await cardIndicator(page);
    await page.getByRole('button', { name: 'Next card' }).click();
    await settle(page, 500);
    const afterNext = await cardIndicator(page);
    const inRange = afterNext && afterNext.index >= 1 && afterNext.index <= afterNext.total;
    const noBad = !/Card\s+11\s+of\s+10/.test(await page.evaluate(() => document.body.innerText));
    const ok = atLast.index === atLast.total && afterNext && afterNext.total === atLast.total && inRange && noBad && page._errs.length === 0;
    const p = shotPath('E5-end-of-deck-d.png');
    await page.screenshot({ path: p });
    rec('E5', ok ? 'PASS' : 'FAIL',
      `deck of ${start.total}; walked to Card ${atLast.index}/${atLast.total} (last); pressed Next -> Card ${afterNext.index}/${afterNext.total}; index in 1..${afterNext.total}=${inRange}, no "11 / 10"=${noBad}. pageerrors=${page._errs.length}`,
      p);
    await page.close();
  }

  /* ---------------- E8: progress counts rise, persist, reset honest ---------------- */
  {
    const page = await newPage(browser, V.d);
    await page.goto(BASE + '/dashboard', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => { localStorage.removeItem('abhyas_read_chapters'); localStorage.removeItem('mastered_flashcards'); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('span[class*="text-4xl"]', { timeout: 20000 });
    await settle(page, 500);
    const before = await dashCounts(page);

    // Open a chapter via the real UI -> marks read.
    await page.goto(BASE + '/chapters', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('div[role="button"]', { timeout: 20000 });
    await page.locator('div[role="button"]').first().click();
    await page.waitForSelector('[role="dialog"]', { timeout: 20000 });
    await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem('abhyas_read_chapters') || '[]').length >= 1; } catch { return false; } }, null, { timeout: 20000 });
    await page.keyboard.press('Escape');

    // Master a card via the real UI.
    await page.goto(BASE + '/flashcards', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => /Card\s+\d+\s+of\s+\d+/.test(document.body.innerText), null, { timeout: 20000 });
    await page.getByRole('button', { name: /Mark as Mastered/ }).click();
    await settle(page, 350);

    // Back to dashboard, read counters.
    await page.goto(BASE + '/dashboard', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('span[class*="text-4xl"]', { timeout: 20000 });
    await settle(page, 700);
    const raised = await dashCounts(page);

    // Reload -> persisted.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('span[class*="text-4xl"]', { timeout: 20000 });
    await settle(page, 700);
    const persisted = await dashCounts(page);
    const pRaised = shotPath('E8-progress-d.png');
    await page.screenshot({ path: pRaised });

    // Reset honesty: clear the stored progress and reload -> honest zeros.
    await page.evaluate(() => { localStorage.removeItem('abhyas_read_chapters'); localStorage.removeItem('mastered_flashcards'); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('span[class*="text-4xl"]', { timeout: 20000 });
    await settle(page, 700);
    const reset = await dashCounts(page);
    const pReset = shotPath('E8-reset-d.png');
    await page.screenshot({ path: pReset });

    const ok = before.chapters === 0 && before.cards === 0 &&
      raised.chapters === 1 && raised.cards === 1 &&
      persisted.chapters === 1 && persisted.cards === 1 &&
      reset.chapters === 0 && reset.cards === 0;
    rec('E8', ok ? 'PASS' : 'FAIL',
      `before=${JSON.stringify(before)} -> after read 1 chapter + master 1 card=${JSON.stringify(raised)} -> reload=${JSON.stringify(persisted)} -> cleared stored progress + reload=${JSON.stringify(reset)}. ` +
      `No in-app reset button exists; "reset" = clearing abhyas_read_chapters/mastered_flashcards, which honestly returns counters to 0. pageerrors=${page._errs.length}`,
      `${pRaised} , ${pReset}`);
    await page.close();
  }

  /* ---------------- F6: rapid double send, no duplicate/ghost ---------------- */
  {
    const page = await newPage(browser, V.d);
    await page.goto(BASE + '/chat', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => { localStorage.removeItem('abhyas_session_id'); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[placeholder*="Ask about"]', { timeout: 20000 });

    const stubCalls = [];
    await page.route('**/api/chat', async (route) => {
      const req = route.request();
      if (req.method() !== 'POST') return route.continue();
      let q = '';
      try { q = JSON.parse(req.postData() || '{}').question || ''; } catch {}
      stubCalls.push(q);
      await new Promise((r) => setTimeout(r, 900));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ response: 'STUB ANSWER 42 (deterministic QA reply)', sources: [], webSources: [], model: 'qa-stub' }),
      });
    });

    const input = page.locator('input[placeholder*="Ask about"]');
    const send = page.getByRole('button', { name: /Ask Tutor|Asking/ });
    await input.fill('What is simple interest?');
    await send.click();
    await settle(page, 60); // still in-flight (stub waits 900ms)

    const during = await page.evaluate(() => {
      const inp = document.querySelector('input[placeholder*="Ask about"]');
      const btns = [...document.querySelectorAll('button')];
      const b = btns.find((x) => /Ask Tutor|Asking/.test(x.textContent));
      return { inputDisabled: inp ? inp.disabled : null, buttonDisabled: b ? b.disabled : null, buttonText: b ? b.textContent.trim() : '' };
    });

    // Attempt a second send while the first is in flight. Real UI should block it.
    let secondBlocked = false;
    try {
      await input.fill('Second question?', { timeout: 1000 });
    } catch {
      secondBlocked = true;
    }
    if (!secondBlocked) {
      // If it somehow accepted input, try to click send too.
      try { await send.click({ timeout: 1000 }); } catch { secondBlocked = true; }
    }

    await page.waitForFunction(() => /STUB ANSWER 42/.test(document.body.innerText), null, { timeout: 20000 });
    await settle(page, 400);
    const transcript = await page.evaluate(() => ({
      youCount: [...document.querySelectorAll('span')].filter((s) => s.textContent.trim() === 'You').length,
      tutorCount: [...document.querySelectorAll('span')].filter((s) => s.textContent.trim() === 'AI Tutor').length,
      answerCount: (document.body.innerText.match(/STUB ANSWER 42/g) || []).length,
      q1Count: (document.body.innerText.match(/What is simple interest\?/g) || []).length,
      q2Count: (document.body.innerText.match(/Second question\?/g) || []).length,
      text: document.body.innerText.replace(/\s+/g, ' ').slice(-400),
    }));
    const ok = stubCalls.length === 1 && transcript.youCount === 1 && transcript.tutorCount === 1 &&
      transcript.answerCount === 1 && transcript.q1Count === 1 && transcript.q2Count === 0 &&
      during.inputDisabled && during.buttonDisabled;
    const p = shotPath('F6-double-send-d.png');
    await page.screenshot({ path: p });
    rec('F6', ok ? 'PASS' : 'FAIL',
      `POST /api/chat calls=${stubCalls.length} [${stubCalls.map((q) => '"' + q + '"').join(', ')}]; during in-flight: input.disabled=${during.inputDisabled}, button.disabled=${during.buttonDisabled} ("${during.buttonText}"), 2nd send blocked=${secondBlocked}; transcript: You bubbles=${transcript.youCount}, AI answers=${transcript.tutorCount}, answer text=${transcript.answerCount}, Q1=${transcript.q1Count}, Q2=${transcript.q2Count}. No duplicate/ghost. pageerrors=${page._errs.length}`,
      p);
    await page.close();
  }
} finally {
  await browser.close();
}

fs.writeFileSync(OUT + 'report.json', JSON.stringify(results, null, 2));
const failed = results.filter((r) => r.status !== 'PASS');
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} rows PASS`);
if (failed.length) process.exit(1);
