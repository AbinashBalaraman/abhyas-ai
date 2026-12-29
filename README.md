# 🎓 Abhyas AI — Competitive Exams Prep Platform & Intelligent Tutor

[![Live Demo](https://img.shields.io/badge/Live%20Demo-abhyas--ai.vercel.app-00C853?style=for-the-badge&logo=vercel&logoColor=white)](https://abhyas-ai.vercel.app/)

**[🌐 Explore Live Deployment →](https://abhyas-ai.vercel.app/)**


[![Next.js](https://img.shields.io/badge/Next.js-16.2.9-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.0.0-61DAFB?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4.0-38B2AC?style=flat-square&logo=tailwind-css)](https://tailwindcss.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-14+-336791?style=flat-square&logo=postgresql)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

An open-source, full-stack AI-powered learning platform and comprehensive textbook repository tailored for 60+ Indian competitive examinations (SSC, RRB, Banking, UPSC, Defence, State PSCs, Teaching, Insurance).

Built with **Next.js 16 + React 19**, a **PostgreSQL** persistence layer, a multi-model **RAG knowledge engine**, and **103 subject chapter files** covering Quantitative Aptitude, Reasoning, General Science, English, and General Awareness.

---

## 🌟 Key Features

The study planner can suggest weak quantitative skills from completed local practice. It shows the missed/attempted counts for each skill and lets you choose which topics enter the plan. Without a configured AI provider, plans are labelled local templates.

* 🤖 **Context-Aware AI Tutor (`/chat`)**: Multi-turn tutoring with bundled textbook and exam references, an offline excerpt mode, and LaTeX/KaTeX typesetting. Study notes are not live official notifications.
* 📖 **Interactive Chapter Browser (`/chapters`)**: Subject filters, real-time search, and full-featured Markdown reader for comprehensive theory, formula cards, and worked examples.
* 🧮 **Practice Lab (`/practice`)**: Five-question quantitative sets with answer explanations, resume after reload, and links from missed skills to chapters and supplementary worksheets.
* 🃏 **3D Interactive Flashcards (`/flashcards`)**: Flip-card revision decks organized by subject with mastery tracking.
* 🗺️ **Adaptive Study Planner (`/study-plan`)**: Generates personalized preparation roadmaps based on target exams, daily study hours, and your focus topics; a local four-week template is available without model keys.
* 📊 **Study Dashboard (`/dashboard`)**: Track chapters explicitly marked read, flashcard mastery, real practice scores and personal focus topics on this browser.
* 🔀 **Multi-Model LLM Routing**: The web tutor can use **Google Gemini** or **OpenCode Zen** with the corresponding provider key. If neither answers, local reference search still works.

---

## 📚 Content Library & Exam Coverage

The repository includes structured, exam-mapped study material:

### Bundled study materials (counted from this checkout)

There are **103 chapter files** across seven subject directories: quantitative aptitude (26), reasoning (17), general science (16), English (13), general awareness (13), banking and finance (11), and computer aptitude (7). There are also 253 Markdown practice worksheets. These are repository-authored study materials, not verified official papers. The interactive lab generates its own checked answers rather than mechanically scoring this entire corpus.

### Exam study guides (`syllabus_db/`)

64 subject-directory Markdown files; some files cover more than one exam.

* **SSC Family**: CGL, CHSL, MTS, CPO, GD, JE, Stenographer, Selection Posts, Delhi Police.
* **RRB Family**: NTPC, Group D, JE, ALP, Technician, RPF Constable/SI, Section Controller.
* **Banking & Insurance**: IBPS PO/Clerk/SO/RRB, SBI PO/Clerk, RBI Grade B/Assistant, NABARD, SEBI, LIC AAO/ADO, NIACL.
* **UPSC & Defence**: CSE (Prelims/CSAT), CAPF, CDS, NDA, Army, Navy, Air Force.
* **State & Teaching**: State PSCs, Police/Patwari, CTET, KVS, NVS, DSSSB.

---

## Web tutor: quick start

From the root of a clone, use Node.js 22.18+ and npm:

```sh
cd study-tutor
npm ci
npm run dev
```

Open [the study tutor](http://localhost:8000/chat) or [the practice lab](http://localhost:8000/practice). **No account, API key or database is needed to try the local reference mode.** Name a subject such as trigonometry or an exam such as IBPS PO. The interface shows a real excerpt, links to the bundled study guide, and tells you when a model is unavailable. This is not a substitute for the latest official exam notice.

For generated answers and durable chat, see [tutor configuration, tests and limitations](study-tutor/README.md).

---

## 📂 Directory Structure

```
abhyas-ai/
├── books/                           # Synthesized Study Guide Chapters (Markdown)
│   ├── Quantitative_Aptitude/       # Chapter guides
│   ├── Reasoning_Ability/           # Chapter guides
│   ├── General_Science/             # Chapter guides
│   ├── English_Language/            # Chapter guides
│   ├── General_Awareness/           # Chapter guides
│   ├── Banking_Financial_Awareness/ # Chapter guides
│   ├── Computer_Aptitude/           # Chapter guides
│   └── _practice_sets/              # 253 Practice Worksheet Files
├── syllabus_db/                     # Exam study guide files
├── study-tutor/                     # Primary Next.js 16 + React 19 Application
│   ├── src/
│   │   ├── app/                     # Next.js App Router (chat, chapters, dashboard, flashcards, study-plan, api)
│   │   ├── components/              # Reusable UI Components (Sidebar, Header)
│   │   └── lib/                     # Multi-LLM Router (llm.ts), RAG Pipeline (rag.ts), DB Pool (index.ts)
│   ├── public/                      # Static Assets & Icons
│   └── migrations/                  # Optional durable chat schema
├── static/                          # Static Frontend UI Assets
├── main.py                          # Fast Python Microservice / Utility API
├── .gitignore                       # Production Multi-layer Git Ignore Rules
├── CONTRIBUTING.md                  # Contributor Guidelines
├── LICENSE                          # MIT Open Source License
└── README.md                        # Master Project Documentation
```

---

## 🔒 Security & Best Practices

* **Zero Secret Policy**: No API keys or connection strings are tracked in Git. All credentials are injected via environment variables.
* **Curated Content Standards**: Mathematical equations, chemical formulas, and historical chronologies are standard open educational knowledge.
* **Graceful Degradation**: If an external AI model or the PostgreSQL database is unavailable, the application gracefully falls back to local study materials.

---

## 🤝 Contributing & Community

Contributions are welcome! Please check out [CONTRIBUTING.md](CONTRIBUTING.md) for details on contributing to the Next.js app or adding syllabus updates.

---

## 📄 License

This project is open-source and licensed under the [MIT License](LICENSE).
