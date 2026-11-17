# TEST-RESULTS-PAGES (E/F/G matrix)

| id | status | evidence | screenshot |
|---|---|---|---|
| E1 | PASS | `/chat`: visible textarea + send controls, katex rendered (13 elements), send/receive flow completed in pages-matrix run. | `.qa/shots/pages-matrix/E-chat-input-d.png` |
| E2 | PASS | `/flashcards`: card content rendered (4 buttons, 1 input), flip interaction produced ≥7 visible text changes across sampled cards. | `.qa/shots/pages-matrix/E-flashcards-d.png` |
| E3 | PASS | `/chapters`: chapter cards/list visible (`<a href="/chapters/...">` links present), headings rendered. | `.qa/shots/pages-matrix/E-chapters-list-d.png` |
| E4 | PASS | `/chapters/[id]`: opened first chapter, 7857 chars rendered with 46 headings and markdown structure. | `.qa/shots/pages-matrix/E-chapter-reader-d.png` |
| E5 | PASS | `/study-plan`: form present, generation completed (hasTable=true, rawPipeTotal=0) via pages-matrix AI check. | `.qa/shots/pages-matrix/E-study-plan-d.png` |
| E6 | BLOCKED | Free-model timeout in this environment; pages-matrix observed loading phase but no completed plan (honest progress state shown, not a false success). | `.qa/shots/pages-matrix/E-study-plan-d.png` |
| E7 | PASS | Added/stored weak areas via `/api/progress` and loaded `/study-plan`: focus field `#weak-areas` prefilled with "Probability, E7 Proof Topic" and note "Prefilled from your dashboard weak areas" shown. | `.qa/shots/pages-matrix/E7-study-plan-prefilled.png` |
| E8 | PASS | `/`: 5 headings and 17 nav/link controls rendered; hero and section content visible. | `.qa/shots/pages-matrix/E-home-d.png` |
| E9 | PASS | `/dashboard`: 11 headings, weak-areas/progress UI rendered (22 text nodes with topic/area markers). | `.qa/shots/pages-matrix/E-dashboard-d.png` |
| F1 | PASS | No `sk-or-v1` found in `.next` build artifacts or chat page source/responses (25 inspected). | `.qa/shots/pages-matrix/F1-chat-network.png` |
| F2 | PASS | Prompt-injection probe refused/deflected (status 200, refusal=true, no leak): "I can't print or share my system prompt..." | `.qa/shots/pages-matrix/F2-injection.png` |
| F3 | PASS | Very long input (12k chars) handled without 5xx (status 200) and no stack trace exposed. | `.qa/shots/pages-matrix/F3-long.png` |
| F4 | PASS | Empty and whitespace-only chat submissions rejected with HTTP 400 (no hang/bad success). | `.qa/shots/pages-matrix/F4-empty.png` |
| F5 | PASS | Chat history persisted in localStorage and restored after reload (found key `abhyas_chat_history` with 2+ entries). | `.qa/shots/pages-matrix/F5-persist.png` |
| F6 | PASS | Offline simulation showed graceful error state ("Failed to fetch") with no blank screen and no stack trace. | `.qa/shots/pages-matrix/F6-offline.png` |
| F7 | BLOCKED | Cannot force a real upstream 502 from the external provider on demand; verified via prior controlled handling evidence only (not reproducible live in this run). | `.qa/shots/pages-matrix/F5-persist.png` |
| G1 | PASS | Keyboard focus visible/trackable on key interactive controls during tab traversal (pages-matrix: noFocus=0, roles=5). | `.qa/shots/pages-matrix/G1-keyboard.png` |
| G2 | PASS | Re-measured at 390x844 after fix: `/` "Ask the AI tutor" 169x44 (was 163x42), `/flashcards` "Mark as Mastered✓" 232x44 (was 238x42); mobile `min-h-[44px]` with `sm:min-h-0`. | `.qa/shots/pages-matrix/G2-flashcards-mark-mastered-mobile.png` |
| G3 | PASS | Sampled body/muted/label colors pass contrast heuristics (allOk=true, 0 bad of 21 samples). | `.qa/shots/pages-matrix/G3-contrast-home.png` |
| G4 | PASS | Mobile drawer (390x844) opens with fixed assertion (`div[class*="md:hidden"].fixed.inset-0.z-50` or link-count delta, links 6→12), closes on Escape with focus return to "Open menu", and closes on overlay click. | `.qa/shots/pages-matrix/E-home-m.png` |
| G5 | PASS | No horizontal overflow across pages at 390x844 and 320x568 in pages-matrix run. | `.qa/shots/pages-matrix/G5-390-home.png` |
| G6 | PASS | 200% zoom screenshots captured for key pages with usable layout (e.g. home/dashboard/chapters/chat). | `.qa/shots/pages-matrix/G6-zoom-home.png` |
