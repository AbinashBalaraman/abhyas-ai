import Link from 'next/link';
import { getChapters } from '@/lib/db';
import { ChatIcon, BookIcon, CalendarIcon, LayersIcon, ChartIcon, ArrowRightIcon, TargetIcon } from '@/components/icons';

const FEATURES = [
  {
    href: '/chat',
    icon: ChatIcon,
    title: 'AI Tutor Chat',
    desc: 'Ask concepts, formulas and exam questions. Answers are grounded in the chapter library and rendered with proper math (KaTeX).',
  },
  {
    href: '/chapters',
    icon: BookIcon,
    title: 'Chapter Library',
    desc: 'Read the full study-guide chapters in your browser — search, filter by subject and track what you have read.',
  },
  {
    href: '/flashcards',
    icon: LayersIcon,
    title: 'Flashcards',
    desc: 'Active-recall flip cards for formulas and facts. Mark cards mastered and watch the count grow on your dashboard.',
  },
  {
    href: '/study-plan',
    icon: CalendarIcon,
    title: 'Study Planner',
    desc: 'Generate a 4-week roadmap for your target exam, focused on the weak topics you choose.',
  },
  {
    href: '/dashboard',
    icon: ChartIcon,
    title: 'Dashboard',
    desc: 'See your real progress: chapters read, cards mastered, syllabus completion and weak areas you are tracking.',
  },
];

export default async function Home() {
  const chapters = await getChapters();
  const subjects = Array.from(new Set(chapters.map((c) => c.subject)));

  return (
    <div className="w-full text-slate-100">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-14">
        {/* Hero */}
        <section className="text-center space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">
            Competitive exam prep for SSC · RRB · Banking · UPSC
          </p>
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
            Abhyas AI
          </h1>
          <p className="text-slate-400 max-w-2xl mx-auto leading-relaxed">
            An AI tutor grounded in a real chapter library. Ask a question, read the
            theory, revise with flashcards and follow a plan built around your weak areas.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href="/chat"
              className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm px-5 py-2.5 rounded-xl shadow-lg shadow-indigo-500/20 transition-all"
            >
              Ask the AI tutor <ArrowRightIcon className="w-4 h-4" />
            </a>
            <Link
              href="/chapters"
              className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-2 bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-200 font-semibold text-sm px-5 py-2.5 rounded-xl transition-all"
            >
              Browse chapters
            </Link>
          </div>
          <p className="text-xs text-slate-500 pt-1">
            {chapters.length} chapters · {subjects.length} subjects (counted live from the books on disk)
          </p>
        </section>

        {/* Features */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <a
                key={f.href}
                href={f.href}
                className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 hover:border-indigo-500/40 hover:shadow-lg hover:shadow-indigo-500/10 transition-all group"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-600/15 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-3">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="font-bold text-slate-100 group-hover:text-indigo-300 transition-colors">{f.title}</h2>
                <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">{f.desc}</p>
              </a>
            );
          })}

          {/* Subjects card */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/15 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-3">
              <TargetIcon className="w-5 h-5" />
            </div>
            <h2 className="font-bold text-slate-100">Subjects covered</h2>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {subjects.map((s) => (
                <span key={s} className="text-[11px] bg-slate-800/80 border border-slate-700/50 text-slate-300 px-2 py-0.5 rounded-full">
                  {s}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 sm:p-8 space-y-4">
          <h2 className="font-bold text-lg text-slate-100">How it works</h2>
          <ol className="list-decimal list-inside space-y-2 text-sm text-slate-400 leading-relaxed">
            <li><span className="text-slate-200 font-medium">Ask the tutor.</span> Questions about formulas, concepts or exam patterns are answered by a model via OpenRouter, with textbook excerpts retrieved from the chapter library as context.</li>
            <li><span className="text-slate-200 font-medium">Read the chapter.</span> Open the cited chapter in the Chapter Browser to study the full theory.</li>
            <li><span className="text-slate-200 font-medium">Revise & plan.</span> Flip flashcards for active recall, generate a study plan, and track weak areas on the dashboard.</li>
          </ol>
          <p className="text-xs text-slate-500 leading-relaxed">
            No database required: without DATABASE_URL the app runs on local storage and an in-memory fallback.
            If the AI provider is unavailable, the tutor says so plainly instead of inventing an answer.
          </p>
        </section>
      </div>
    </div>
  );
}
