# Production-ready overhaul — working checklist (2026-11-17)

Goal: turn Abhyas into a production-shaped system with a live OpenRouter free-model picker,
real users, a low-cost credit/paywall flow, and a local DB that can later move to Neon/Supabase.
No user input is available; every missing decision is made locally and documented.

## Steps

- [x] 0. Commit the already-verified Ling-primary / Dots-fallback model work.
      Done: `08a335b`. Base is clean before delegation.

- [x] 1. LIVE MODEL REGISTRY (subagent A, ses_e161c0dcaffeD9bavyG9dvQv9r)
      Owns: `src/app/api/models/route.ts`, `src/lib/ai/modelRegistry.ts`,
      `src/lib/ai/models.ts`, `src/components/ModelPicker.tsx`,
      `src/app/study-plan/page.tsx` (picker only).
      Done when: `/api/models` returns ~17 free models incl. Ling + Dots, cached/stale-safe;
      both pickers load the live list; browser persistence verified; tsc/lint/build green;
      committed with explicit paths.
      Ground truth measured here: OpenRouter `/api/v1/models` → 200, 435 total, 17 free.
      VERIFIED: commit `bd00d53`. My own `/api/models` calls: 17 models, stale=false,
      Ling+Dots present, cached (0.319s → 0.012s, identical fetchedAt), no secrets in body.
      My own Playwright: 17 `<option>`s, status "17 free models · updated 14:28",
      persistence across reload true, 0 page errors. Screenshot `.qa/shots/mgr-model-picker.png`
      opened and judged: picker/status/Refresh render correctly in the sidebar.

- [x] 2. USERS DB + CREDITS + PAYWALL (subagent B, ses_e161c0dc8ffe2ANMjU0PtKISkj)
      Owns: `src/lib/db/**`, `src/lib/auth/**`, `src/lib/billing/**`, new API routes,
      `src/app/account/page.tsx`, `src/components/CreditsBadge.tsx`, `.env.example`,
      `ARCHITECTURE.md`, package files, chat/study-plan route integration.
      Done when: sign-in, daily free grant (idempotent), balance, charge-after-success,
      HTTP 402 on insufficient credits, dev checkout grants credits, paywall-off regressions,
      build/lint/tsc green, account page screenshot opened, committed.
      VERIFIED: commit `026c7f2`. My own probe (`/data/tmp/opencode/verify-billing.mjs`):
      signin 200 balance 20 + HttpOnly cookie; `/api/credits` twice → 20/20 with exactly 1
      daily_free ledger row; drained to 0 → chat 402 with code INSUFFICIENT_CREDITS;
      re-grant 5 → paid chat 200 in 14s model Ling charged 1, balance 5→4; dev checkout
      mode=dev +100 credits 4→104, repeat confirm idempotent; paywall OFF with no cookie
      → chat 200 with no balance/charged fields and `/api/credits` 401; no secrets in any
      response. `git grep` found no key literals in tracked files; `.env.local` and `.data/`
      confirmed gitignored. Account page screenshot `.qa/shots/account-page.png` opened and
      judged (balance, daily claim, ₹49/₹199 packs, honest DEV MOCK note, ledger rows).

- [x] 3. INTEGRATE CREDITS BADGE into the shared sidebar (mine; after step 1 landed).
      Done when: badge renders on `/chat` without breaking the live model picker; screenshot read.
      VERIFIED: added the badge to `src/components/Sidebar.tsx` (shared by desktop + mobile
      drawer, so it appears on every page). My Playwright on `/chat`: Credits label true,
      anonymous "Sign in for credits" badge true, live model status true, 17 options,
      0 page errors. Screenshot `.qa/shots/mgr-chat-badge.png` opened and judged: layout intact.
      Commit `88d7fbb`. Gates after the edit: tsc 0, lint 0, build compiled successfully,
      10/10 static pages generated, `/api/models` and `/account` present in the route list.

- [x] 4. INDEPENDENT COMBINED VERIFICATION (mine)
      Done when: I personally re-run the model endpoint, browser picker, account/credits flows,
      paywall 402, and the three original regressions (simple interest 0 sources,
      exam date dated source, SBI clerk guarded), plus a screenshot of each key screen.
      No secret appears in any committed file or API response.
      VERIFIED: simple interest 0 web sources in the paywall-off probe; exam-date 200 model=Ling
      3 web / 2 dated; SBI clerk 200 model=Ling 3 dated web sources with "Information checked on
      17 November 2026." present in the explicit inspection; its "result is out / scorecard
      released" wording is CORRECT and source-backed (TinyFish: "declared @ sbi.bank.in" 2026-02-27,
      "released for 5583 posts" 2026-03-10, "scorecard released" 2026-03-11), so the status guard
      correctly did not downgrade it. Study plan 200 model=Dots, 3,306-char plan with the default
      `openrouter/free` request. Screenshots opened: mgr-model-picker.png, mgr-chat-badge.png,
      mgr-chat-signedin.png, account-page.png. `git grep` + `git ls-files` security scan clean.

- [x] 5. DOCS + EVIDENCE (mine)
      Done when: `.qa/PROGRESS.md` has one dated line with measured numbers, any remaining
      production runbook is written, and screenshots are in `.qa/shots/`.
      VERIFIED: one 2026-11-17 line appended to `.qa/PROGRESS.md` covering the model catalog,
      users/credits/paywall and badge with all measured numbers. `study-tutor/ARCHITECTURE.md`
      (written by subagent B, read and judged here) covers layers, data model, credits flow,
      paywall modes, Neon/Supabase port, security notes and ordered go-live steps, including
      the honest gaps: real identity provider, Stripe keys/webhook, managed DB, edge rate limits.
      `.env.example` has names only. Screenshots in `.qa/shots/`.

- [x] 6. FINAL COMMIT (mine)
      Done when: explicit-path commit(s) made locally; `git status` reviewed; NOTHING pushed
      or deployed; `.env.local` and `.data/` confirmed gitignored.
      VERIFIED: see final `git log` / `git status` / `git branch -vv` output in the last tool call.

## Rules
- Never print or commit keys. `.env.local` is gitignored and stays that way.
- Never `pkill -f "next dev"`; restart only by the PID owning port 3100.
- Leave the unrelated "stragy" project untouched.
- A subagent's claim is not evidence: re-measure it here before checking a box.
- If a delegated session becomes stuck or very long, send it a short condensed follow-up
  instead of restarting it from scratch.
