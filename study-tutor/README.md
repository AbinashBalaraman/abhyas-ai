# Abhyas web tutor

The tutor is designed for a learner reading a chapter or preparing for an exam. It sends the latest learner message **once**, alongside the recent learner/tutor exchange. It does not turn a follow-up into a predefined math instruction. A change of subject is not routed by keywords in earlier messages.

## Run locally

From this directory, with Node.js 22.18+:

```sh
npm ci
npm run dev
```

Open [localhost:8000/chat](http://localhost:8000/chat). The bundled books and syllabi must remain alongside this directory at the repository root. Without a configured model, named subjects return a clearly marked study excerpt; an unrecognized question gets a no-match response rather than an unrelated source. Free-form tutoring requires a responding model.

## Optional services

To enable generated answers, create a local **untracked** `.env.local` with `GEMINI_API_KEY` and/or `OPENCODE_ZEN_API_KEY`. The selected model is tried first when its provider is configured. A configured fallback provider may also receive your recent conversation. Unrelated providers' tokens are not accepted for tutor chat. The study notes do not verify live recruitment deadlines, eligibility changes or current announcements.

For reloads on the same server instance, the app keeps up to 30 messages per session and up to 100 sessions. For persistence across server restarts, supply `DATABASE_URL` in the runtime environment and apply the included migration against **your intended database**:

```sh
psql "$DATABASE_URL" -f migrations/001_chat_sessions.sql
```

Existing messages with no known session owner are not assigned to new conversations. A browser session ID identifies a transcript, **not** a logged-in account; do not share it. Clear View starts a new conversation, not a deletion of database records. Important: don't enter sensitive personal information into a shared deployment.

## Check the tutor

```sh
npm test                 # Node test runner: continuity, real corpus, mocked model transport
npm run build            # Production build and TypeScript checks
npm run test:chat-http   # Starts a temporary loopback production server; no model keys or DB
```

The regression suite checks short and misspelled follow-ups across unrelated subjects, long explanations with the key equation at the end, role filtering and a learner switching subjects. The endpoint test covers the rendered chat page, offline references, malformed requests, history reload and isolation. These are deterministic tests, not a benchmark of paid models' answer quality.

The reference index ranks words in actual source filenames/titles, with limited typo tolerance. It is not semantic search and does not claim a match for every in-chapter concept. A primary reading for the conversation handling is [Gemini's multi-turn text generation guide](https://ai.google.dev/gemini-api/docs/text-generation); the HTTP and testing boundaries follow [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers) and the [Node test runner](https://nodejs.org/api/test.html).
