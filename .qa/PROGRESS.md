# Abhyas AI Overhaul — PROGRESS

Branch: overhaul. App: study-tutor (Next.js 16, port originally 8000 -> change to 3100 per task).
Env: study-tutor/.env.local has OPENROUTER_API_KEY + OPENROUTER_MODEL=openrouter/free only. No DATABASE_URL, GEMINI, OPENCODE keys.

## Baseline audit (before changes, 2026-11-16)
- [ ] npm install + run + playwright audit of every route (TODO next)
- Code-read findings:
  - src/lib/ai/core/gateway.ts: Gemini/OpenCode only; no keys -> returns FAKE canned "Regarding ... Would you like..." (TIER3_SAFE_FALLBACK). Must replace with OpenRouter, clear error on failure.
  - src/lib/ai/llm.ts (study-plan): OpenCode/Gemini only; no keys -> canned "All AI channels busy". Must use OpenRouter. Dead options: ollama/mistral in UI never implemented.
  - src/lib/ai/workers/examIntelWorker.ts: own Gemini/OpenCode fetch duplicating gateway; no keys -> generic filler. Route through OpenRouter helper.
  - src/lib/ai/search/unifiedSearch.ts: Gemini/Brave keyed tiers dead without keys; falls to DuckDuckGo keyless (weak but real). Keep as optional; no fake.
  - src/lib/db/index.ts: `new Pool({connectionString: undefined})` at import; pg will try localhost defaults and may hang/timeout on every chat/progress call. No DATABASE_URL => must be optional, fast-fail, in-memory/local fallbacks. getChapters reads ../books from disk (104 md files excl practice sets) - real data.
  - src/app/api/progress/route.ts: returns HARDCODED fake defaults (24 chapters, 8 quizzes, weakAreas, 28%, fake weekly chart) when DB empty. Dashboard therefore shows fake stats. Fix: honest zeros + localStorage/local persistence, label source.
  - Model pickers lie & desync: Sidebar values (deepseek-free/gemini/mimo-free/ollama/mistral) != Chat values (deepseek-v4-flash-free/...); Sidebar dispatches 'modelChanged' event Chat never listens to; Study-plan picker again different set. All point at non-existent providers.
  - Home (src/app/page.tsx): bare redirect to /chat - no landing page.
  - Layout/Sidebar: fixed w-64 sidebar, no mobile nav => 390px viewport unusable. Body h-screen overflow-hidden + pages min-h-screen => nested scroll/cutoff risk on chapters/flashcards/study-plan/dashboard.
  - MarkdownRenderer: normalize \(...\) -> $$$1$$ (broken inline math, should be $...$); block code returns <div> inside <pre> context; needs audit.
  - Chat page: initial model 'deepseek-free' matches no <option>; loading label "Running RAG Query..." static; error path renders exception as AI message (ok-ish but check).
  - src/lib/ai/core/toolEngine.ts imports 'zod' not in package.json deps (transitive only) and is used nowhere (dead). generalChatWorker also unused (supervisor never registers it).
  - Flashcards API: 17 hardcoded cards (real curated content, limited deck). Keep but describe honestly.

## Plan
1. npm install, run baseline, playwright screenshot audit all routes desktop+mobile, log console/network errors.
2. OpenRouter layer: new src/lib/ai/openrouter.ts (chat completions, Bearer+Referer+X-Title, max_tokens>=2000, null-content+reasoning handling, 1 retry, timeout, clear error type). Rewrite gateway.ts + llm.ts on it; examIntelWorker via same helper. Keep Gemini/OpenCode only if env-gated? Task: keep simple, remove dead tiers if nothing depends - they are only in those files. Remove Gemini/OpenCode/ollama/mistral code paths, keep DuckDuckGo keyless search fallback.
3. DB optional: lazy pool only if DATABASE_URL, 2s timeout, in-memory fallback for chat history/progress (session Map + localStorage on client for progress). Progress API honest defaults.
4. Fix pickers to single truthful source (OPENROUTER_MODEL + a couple of real OpenRouter model ids user can type? Keep simple: show configured model, allow choosing among openrouter/free + a few known OpenRouter ids, all routed same endpoint).
5. Responsive layout + home landing page + polish (spacing/typography/empty/loading/error states, KaTeX).
6. Browser-verify chat end-to-end (math, reasoning, GK, multi-turn follow-up) with screenshots.
7. npm run build + lint pass. .qa/e2e.mjs committed, screenshots gitignored.

## Log
- 2026-11-16: branch overhaul created, code audit done. Next: install + baseline run.

## Baseline browser audit (before changes)
- All 6 routes return 200 on desktop; desktop looks decent (dark theme).
- Mobile (390px): BROKEN everywhere - fixed w-64 sidebar eats ~60% width, headings/inputs cut off (see screenshots-baseline/*-mobile.png).
- Chat POST: returns FAKE canned fallback in 25ms, no LLM call ("Regarding ... Would you like to explore..."). Confirmed via curl.
- Dashboard: shows FAKE 24 chapters / 8 sets / 28% / fake weekly chart / fake weak areas (screenshot _dashboard-desktop.png).
- Emoji nav icons render as tofu boxes in headless Chromium (no emoji font) - replacing with SVG icons.
- Sidebar model select truncated; three pickers disagree with each other.
- Flashcards (17 cards) and Chapters (103 real chapters from books/) load with real data.
- DB: pg pool tries localhost:5432, ECONNREFUSED spam in logs (~400ms per progress call), but app does not crash.

## Log (continued)
- 2026-11-16: baseline done. Starting OpenRouter + optional-DB backend work.

## Manager handoff (2026-11-16, after round 5)
- Round 5 (commits 0861210..9c603a8) fixed: inline KaTeX in headings, one shared ModelPicker, compact mobile header, thresholded RAG citations, aligned reading column, aborted history fetch. Manager opened chat-d.png and chat-mobile.png: desktop clean; mobile display math overflows right edge.
- 4f02cdd: UNVERIFIED checkpoint of normalizeMarkdown guards (round 5 crashed before testing).
- NEXT (round 6), in order: (1) mobile .katex-display overflow-x:auto + normalize-test for 4f02cdd guards; (2) DB optional (no pg pool without DATABASE_URL); (3) dashboard: remove fake stats, real localStorage progress or honest zeros; (4) landing page instead of redirect. Then: chapters/flashcards/study-plan verified desktop+mobile (real AI plan), polish, build/lint, full .qa/e2e.mjs.
- 2026-11-16: item 1 (mobile math overflow) FIXED in 8e060be — .katex-display max-width:100% + overflow-x:auto, inner natural width, no page overflow. Checked: chat-e2e 4+1 PASS (console/failed []), normalize-test 6/6 PASS. Evidence: .qa/shots/chat-mobile.png + .qa/shots/chat-mobile-math-scrolled.png (long discriminant reachable by horizontal scroll).
- 2026-11-16: item 2 (DB optional) CHECKED, already in 9319fc6, no new pool without DATABASE_URL (single lazy getPool gate) + memoryChat/memoryProgress Maps. Restarted dev server on 3100, /chat + /dashboard 200; grep ECONNREFUSED .qa/dev.log = 0. Evidence: /api/progress {"storage":"in-memory"} 11ms, /api/chat history in-memory 6ms. .qa/dev.log (ignored).
- 2026-11-16: item 3 (dashboard progress; script commit 350edba) CHECKED end-to-end, nothing broke and no code fix needed — .qa/progress-check.mjs clears localStorage, reads 0/0, opens 1 chapter via UI (writes abhyas_read_chapters), marks 2 cards via the real "Mark as Mastered" button (writes mastered_flashcards), reloads /dashboard and reads 1 chapter / 2 cards. 11/11 PASS at 1440x900 + 390x844 (no horizontal overflow, doc/body scrollWidth=390). tsc 0 errors; lint 42 errors/16 warnings all pre-existing in untouched files. Evidence: .qa/shots/progress-before.png (0 chapters, 0 cards), progress-after.png (1 chapter, 2 cards, 1%), progress-after-m.png (mobile 1 chapter, 2 cards, nothing clipped), progress-check-report.json (shots gitignored).
- 2026-11-16: study-plan CHECKED via .qa/study-plan-check.mjs (real OpenRouter UI generation, SSC CGL + Algebra,Syllogism, up to 120s waits) — PASS both viewports: clear loading state (spinner + "Generating Plan..." disabled), real AI plan rendered as headings/lists/tables with no raw markdown/JSON and no page overflow (desktop 9538 chars, 7 tables, 28 list items; mobile plan after 1 retry). BROKE: literal "**Monday" bold leak in mobile plan, script waitForFunction passed timeout as arg (30s default, desktop timed out at 31.7s), script crashed on the 502 error outcome instead of screenshotting the banner. FIXED: normalizeMarkdown step 3c in MarkdownRenderer.tsx (bold space-inside/glued-to-next-word/stray-opener fixes, spaced "x ** 2" preserved; normalize-test now 11/11), no-emojis prompt line in api/study-plan/route.ts, error-banner double-period trim in study-plan/page.tsx, script retry-once + null-safe checks. Free-router flake seen live: 502 "AI model returned an empty answer" banner screenshot study-plan-m-error-1.png, retry then succeeded. Evidence: .qa/shots/study-plan-d.png + study-plan-m.png (fullPage, opened; also -mid/-end/-error-1 + study-plan-check-report.json in .qa/shots/). tsc OK; eslint on touched files shows only pre-existing no-explicit-any errors.
- 2026-11-16: A/B visual QA (builder round) CHECKED: study-plan form order at 1440x900 + 390x844 via .qa/study-plan-check.mjs (real free-model AI, 1 retry each after 502) PASS both; chapters list / opened Mensuration chapter (6 tables, 326 KaTeX) / flashcards front + flipped at both viewports via new .qa/pages-check.mjs 27/27 PASS, 0 console errors, 0 failed requests, no horizontal scroll. BROKE: "Create Roadmap" sat above the Focus/Weak Topics input; a malformed GFM separator ("| -----|---------|-----------|--------|") leaked as literal pipe text in a mobile AI plan (first study-plan-check FAIL); Next dev "N" badge overlaid mobile chapter text and the flashcard Prev button; mobile 3-column table clipped "PERIMETER" and "a + b + c + d". FIXED: button moved below all inputs (study-plan/page.tsx, grid 3->2 cols); MarkdownRenderer normalize rules 1/2 no longer cross blank lines + new rule 2b repairs/drops orphaned separators, th/td px-2 sm:px-4; next.config.ts devIndicators:false. tsc 0 errors; npm run build PASS. Evidence: .qa/shots/study-plan-{d,m}.png, pages-{chapters,chapter,flash-front,flash-back}-{d,m}.png + pages-chapter-table-{d,m}.png, study-plan-check-report.json, pages-check-report.json (shots gitignored).
- 2026-11-16: steps 1-5 CHECKED: lint 42 errors -> 0 errors/0 warnings (52a93e3), tsc 0, build pass; .qa/e2e.mjs runs 6 checks from study-tutor with INSTABOX_HEADLESS=1 -> 6/6 PASS (41243f1). BROKE: e2e spawned relative script paths (MODULE_NOT_FOUND); mobile-card-check waited on a $$ block created by the prompt itself and measured the empty user bubble instead of the AI answer; visual pass found a tofu-box emoji, an intermittent raw-markdown answer (AI wrapped it in a ```markdown fence) and a desktop-home screenshot captured mid-scroll. FIXED: absolute child paths + chat-report validation and one AI-flake retry in e2e; mobile-card-check now asks in plain language and waits for the answer loading indicator + .prose-container .katex-display; normalizeMarkdown strips decorative emoji and unwraps whole-answer markdown fences (mirrored in normalize-test, now 13/13) and final-shots.mjs scrolls to top before each capture. Evidence: .qa/shots/final-{home,chat,chapters,study-plan,flashcards,dashboard}-{d,m}.png + final-menu-m.png (all 13 opened, clean), .qa/final-shots.mjs (0 console errors), /data/tmp/opencode/e2e-final.log, lint/tsc/build tails.
