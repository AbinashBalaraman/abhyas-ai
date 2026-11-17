// Section C: search must fire for volatile questions and must NOT fire for
// concept/formula questions. Evidence is the API's own webSources list.
const API = 'http://localhost:3100/api/chat';
const cases = [
  ['C1', 'When is the SSC CGL 2026 exam?', 'search'],
  ['C2', 'SSC CHSL 2025 admit card', 'search'],
  ['C3', 'IBPS PO 2025 cut off', 'search'],
  ['C4', 'RRB NTPC vacancies', 'search'],
  ['C5', 'current affairs this week India', 'search'],
  ['C6', 'explain simple interest', 'no-search'],
  ['C7', 'profit and loss formula', 'no-search'],
  ['C8', 'how many questions in SSC CGL Tier 1', 'no-web'],
  ['C9', 'explain simple interest and give the latest SSC CGL dates', 'search'],
];
const out = [];
for (const [id, q, expect] of cases) {
  const t0 = Date.now();
  let row;
  try {
    const r = await fetch(API, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: q, sessionId: `mgr-${id}-${Date.now()}`, history: [] }),
    });
    const j = await r.json();
    const text = (j.response || j.error || '');
    row = { id, q, expect, status: r.status, chars: text.length, web: (j.webSources || []).length, rag: (j.sources || []).length,
            excerpt: text.replace(/\s+/g, ' ').slice(0, 110), secs: Math.round((Date.now() - t0) / 1000) };
  } catch (e) {
    row = { id, q, expect, error: String(e).slice(0, 80) };
  }
  out.push(row);
  const ok = row.error ? false
    : expect === 'search' ? row.web > 0
    : expect === 'no-search' ? row.web === 0
    : row.chars > 400;
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${id} | web=${row.web} rag=${row.rag} chars=${row.chars} ${row.secs}s | ${row.excerpt}`);
}
const fs = await import('node:fs');
fs.writeFileSync('.qa/RESULTS-C.json', JSON.stringify(out, null, 1));
