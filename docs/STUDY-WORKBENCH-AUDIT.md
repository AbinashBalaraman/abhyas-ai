# Study workbench audit and verification

**Decision:** finish a practice-and-revision journey rather than replace the existing tutor or build a second account system. The target user is an Indian competitive-exam learner who may be studying on a phone with neither an API key nor a database.

## What was actually in the repo

| Surface | Source and data path | User-facing gap found |
| --- | --- | --- |
| Web tutor | Next.js chat → API → supervisor/gateway; optional PostgreSQL; local books and syllabus files | Phrase rules could rewrite unrelated follow-ups as math questions. A fallback exam worker cited a placeholder URL. The first commit fixes this and makes offline source excerpts explicit. |
| Content | Seven subject directories (103 chapters), 64 syllabus documents and 253 Markdown worksheets; legacy Python/static clients are separate from Next's entry point | A large library is not a graded test bank. Files vary in structure and editorial reliability. The app had no route to attempt, grade and revise a set. |
| Progress | Dashboard → globally keyed PostgreSQL progress endpoint; flashcard mastery separately in local storage | A new learner was shown 24 read chapters, eight quizzes and a score chart without doing any work. Other clients could update the same rows. No shared legacy record can be safely attributed to a learner. |
| Planner | Form → server → separate cascade of model providers | No budget input despite the documentation, no carried-over weak topics, and an unconfigured server could attempt unauthenticated model requests. |
| Other branch | Existing `overhaul` branch at `a891319`, 67 commits ahead of the audited `main` (`557b99d`) | It has substantial independent work including accounts, billing and search. It has no standalone graded practice route. It was not merged, changed, or assumed production-ready here. |

## What ships in this branch

1. **Attempt and check.** A mixed five-question session, or five questions on one skill; seeded arithmetic generators calculate canonical answers and show worked solutions. Choice locks on submit. Reload resumes the attempt. A completed set is saved once.
2. **Review and return.** Missed skills link to an actual chapter, a supplementary ungraded worksheet and a new focused drill. Explicit read markers and real results appear in the dashboard. The source corpus is not silently promoted to verified answer keys.
3. **Personal progress by default.** Fresh profiles start at zero; the latest 30 sets, read markers and focus topics are browser-local. Clearing browser data removes them. Existing local flashcard mastery still counts. The unscoped legacy progress API returns HTTP 410, not permission to read or write another learner’s records. No legacy rows are deleted.
4. **Plan with or without an AI service.** Learners choose a daily time budget, reuse their dashboard focus topics, and receive a four-week local starter plan when no configured model responds. The interface labels this mode. Only specifically configured provider credentials are used.
5. **Mobile navigation.** A top navigation strip replaces the fixed 256px sidebar at narrow widths, retaining room to read and answer. Web font download is no longer required to build.

The design uses the [IES practice guide for organizing instruction and learning](https://ies.ed.gov/ncee/wwc/PracticeGuide/1) as the rationale for retrieval practice and re-exposure. [Anki's review flow](https://docs.ankiweb.net/studying.html) is a comparator for revealing an answer before choosing the next study action, not a claim to implement Anki's scheduling algorithm. [MDN's localStorage documentation](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) informed device-local scope and handling storage failure.

## Reproduce

In `study-tutor`, run `npm ci`, `npm test`, `npm run build`, and `npm run test:chat-http`. Tests independently recompute answers from **2,500 generated question texts**, check chapter/worksheet destinations, test bad input and double-submit, load real local source files, and drive the production route handlers without external services.

For the click-through, start the production server on loopback without provider keys or a DB. With Python Playwright installed, run `python tests/browser/study_journey.py`. Use `CHROMIUM_PATH` for an alternate local binary. It checks phone and desktop widths: new dashboard → add a focus → practice → reload → finish → chapter read marker → planner prefill → tutor typo and transcript reload/clear.

## Boundaries

The lab currently covers five quantitative skills, not every exam subject. Results are for self-study, not proctored scores. Browser-local progress is not account sync. The historical corpus has not been fact-checked in full; high-stakes or current exam rules still need official notices. Paid-provider output and live PostgreSQL were not exercised. The separate overhaul branch may warrant a future selective integration, particularly for accounts, but deploying or merging that work is outside this branch.

### Branch-only delivery

No production or deployment command is part of this change. The two possible Vercel project roots (repository root and `study-tutor/`) contain an exact-branch [Git deployment exclusion](https://vercel.com/docs/project-configuration/git-configuration) for `improve/study-workbench`. This leaves deployment rules for every other branch unchanged. No CI workflow is added.
