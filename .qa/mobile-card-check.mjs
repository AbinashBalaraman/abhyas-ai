// Mobile 390x844: ask a question with long display math, check the answer card
// stays inside the viewport and long math scrolls inside its own box.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = new URL('./shots/', import.meta.url).pathname;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto(BASE + '/chat');
const input = p.locator('textarea, input[type="text"]').first();
await input.fill('Write the full expansion of (a+b+c+d+e)^2 as ONE single display equation on one line, using \\[ \\] delimiters. No explanation.');
await input.press('Enter');
await p.waitForSelector('.katex-display', { timeout: 120000 });
await p.waitForTimeout(3000);
const r = await p.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  const cards = [...document.querySelectorAll('.katex-display')].map(d => d.closest('.rounded-2xl'));
  const card = cards[cards.length - 1].getBoundingClientRect();
  const disp = [...document.querySelectorAll('.katex-display')].map(d => ({ sw: d.scrollWidth, cw: d.clientWidth, right: Math.round(d.getBoundingClientRect().right) }));
  return { vw, pageSW: document.documentElement.scrollWidth, cardLeft: Math.round(card.left), cardRight: Math.round(card.right), disp };
});
await p.screenshot({ path: OUT + 'mobile-card.png' });
console.log(JSON.stringify(r));
await b.close();
const wide = r.disp.some(d => d.sw > d.cw);
console.log('wide math present:', wide);
const ok = wide && r.cardLeft >= 0 && r.cardRight <= r.vw && r.pageSW <= r.vw && r.disp.every(d => d.right <= r.vw);
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
