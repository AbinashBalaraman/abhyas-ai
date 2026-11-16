// Baseline audit: visit every route, screenshot desktop+mobile, log console/page errors + failed requests.
import { createRequire } from 'node:module';
const require = createRequire('/data/workspace/abhyas-ai/study-tutor/package.json');
const { chromium } = require('playwright');
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:3100';
const OUT = new URL('./screenshots-baseline/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const routes = ['/', '/chat', '/chapters', '/flashcards', '/study-plan', '/dashboard'];
const report = [];
const browser = await chromium.launch();
for (const route of routes) {
  for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    const errors = [], failed = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => errors.push('PAGEERROR: ' + String(e).slice(0, 300)));
    page.on('requestfailed', (r) => failed.push(r.url().slice(0, 160) + ' :: ' + r.failure()?.errorText));
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`HTTP ${r.status()} ${r.url().slice(0, 160)}`); });
    let status = 0, title = '';
    try {
      const resp = await page.goto(BASE + route, { waitUntil: 'domcontentloaded', timeout: 30000 });
      status = resp?.status() ?? 0;
      await page.waitForTimeout(2500);
      title = await page.title();
      const bodyText = (await page.locator('body').innerText().catch(() => '')).slice(0, 600).replace(/\s+/g, ' ');
      await page.screenshot({ path: `${OUT}${route.replace(/\//g, '_') || '_root'}-${vp.name}.png`, fullPage: false });
      report.push({ route, vp: vp.name, status, title, bodyText, errors, failed });
      console.log(`${route} [${vp.name}] status=${status} title=${title} errors=${errors.length} failed=${failed.length}`);
      console.log('  body:', bodyText.slice(0, 200));
      errors.forEach(e => console.log('  CONSOLE:', e));
      failed.forEach(f => console.log('  NET:', f));
    } catch (e) {
      report.push({ route, vp: vp.name, status, title: 'NAV-FAIL', bodyText: String(e).slice(0, 300), errors, failed });
      console.log(`${route} [${vp.name}] NAV FAIL: ${e}`);
    }
    await page.close();
  }
}
await browser.close();
fs.writeFileSync(new URL('./baseline-report.json', import.meta.url).pathname, JSON.stringify(report, null, 2));
console.log('wrote baseline-report.json');
