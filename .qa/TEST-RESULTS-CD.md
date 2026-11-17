# Abhyas AI — results for rows A1, B1, C1–C9, D1–D10

Run 2026-11-17 against the live dev server (`http://localhost:3100`) and, for
rendering, against `.qa/render-check.mjs` (13 fixtures × desktop/mobile, every
screenshot opened).

Section C used the live API (`.qa/matrix-c.mjs`, raw output in `RESULTS-C.json`);
section D used the deterministic render harness plus two extra mocked cases
(`.qa/matrix-d3-d9.mjs`, `RESULTS-D3-D9.json`) and one inline-math probe.

## C. When search must and must not run

| id | result | observed evidence | shot |
|---|---|---|---|
| C1 | PASS | "When is the SSC CGL 2026 exam?" → web=1, answered with the scheduled window and a `[2]` citation, 329 chars, 9s. | API probe |
| C2 | PASS | "SSC CHSL 2025 admit card" → web=3, 1,860-char status answer. | API probe |
| C3 | PASS | "IBPS PO 2025 cut off" → web=1, category cut-off table, 1,073 chars. | API probe |
| C4 | PASS | "RRB NTPC vacancies" → web=3, vacancy snapshot table, 1,489 chars. | API probe |
| C5 | PASS | "current affairs this week India" → web=3, 787 chars for 9–15 Nov 2026. | API probe |
| C6 | PASS | "explain simple interest" → web=0 (no search), 1 RAG chapter, 2,470-char teaching answer. | API probe |
| C7 | PASS | "profit and loss formula" → web=0, 1 RAG chapter, 1,992 chars. | API probe |
| C8 | PASS | "how many questions in SSC CGL Tier 1" → web=0 (stable pattern needs no search), 1,108-char answer from the chapter/model. | API probe |
| C9 | PASS | "explain simple interest and give the latest SSC CGL dates" → web=3 + 1 RAG chapter, teaches the concept and cites the dates. | API probe |

## D. Answer rendering

| id | result | observed evidence | shot |
|---|---|---|---|
| D1 | PASS | Display maths renders as KaTeX in `live-compound-2` (11 displays), `real-compound` (11), `live-simple-1` (9); every `.katex-display` has a `.katex` child and non-zero height; no raw `\frac`, `\text{`, `$$`, `\[` or `\(` in the visible text of 13 fixtures. | `.qa/shots/render-real-compound-d.png`, `render-live-compound-2-d.png` |
| D2 | PASS | Inline mixed answer: 6 inline KaTeX runs, **0** raw `$` characters left in the text, no visible `\frac`. | API+mock probe |
| D3 | PASS | Comparison table at 1440 and 390: renders as a real `<table>`, cells wrap, no `|---` shown, page overflow 0 at 390. At 390 it fits without sideways scroll, so the fade/scrollbar hint is correctly not shown. | `.qa/shots/D-D3-m.png`, `D-D3-d.png` |
| D4 | PASS | `heading-steps-longmath`: a list split by display maths restarts at 1, 2 and 3 (`ol start` = 1/2/3) — numbering continues instead of resetting to 1 each time. | `.qa/shots/render-heading-steps-longmath-d.png` |
| D5 | PASS | Same fixture: "Speed and velocity explained" and "Core difference" render as real `h2` elements, not bold paragraphs. | `.qa/shots/render-heading-steps-longmath-d.png` |
| D6 | PASS | Across all 13 fixtures, the forbidden-token scan finds no visible `**`, `## ` or `---`. | 13 render shots |
| D7 | PASS | `keycap-emoji` and `note-emoji`: no box glyphs, no variation selectors, and the Note:/Important:/Tip: labels survive. | `.qa/shots/render-keycap-emoji-d.png`, `render-note-emoji-m.png` |
| D8 | PASS | `hindi-devanagari` on desktop and 390px: text is present, the self-hosted Noto Sans Devanagari font is `loaded`, and canvas metrics differ from the tofu fallback (real glyphs, not boxes). | `.qa/shots/render-hindi-devanagari-d.png`, `-m.png` |
| D9 | PASS | Mocked 7,920-word answer with 60 headings: renders at 1440 and 390 with page overflow 0, no broken layout. | `.qa/shots/D-D9-d.png` (full page), `D-D9-m.png` |
| D10 | PASS | `heading-steps-longmath` at 390: an overflowing display equation is flagged `data-scrollable="true"` and does overflow its box, so it scrolls inside itself and the page does not scroll sideways (page overflow 0). | `.qa/shots/render-heading-steps-longmath-m.png` |

## Re-recorded earlier rows

| id | result | observed evidence | shot |
|---|---|---|---|
| A1 | PASS | "sbi clerk mains result" → "syllabus": the second answer is about SBI Clerk and every cited source is SBI (no drift to another exam). | API probe |
| B1 | PASS | Same first question: no unhedged "declared"/"is declared"/"result declared"; the answer hedges ("expected …") and carries "Information checked on 17 November 2026." | API probe |
