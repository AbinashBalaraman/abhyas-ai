'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
const items=[['/chat','Chat tutor'],['/chapters','Chapters'],['/practice','Practice'],['/flashcards','Flashcards'],['/study-plan','Planner'],['/dashboard','Dashboard']];
export default function Sidebar() {
  const active=usePathname();
  return <header className="shrink-0 bg-slate-900 border-b md:border-r border-slate-800 md:w-52">
    <div className="px-4 pt-3 md:pt-6 text-lg text-white font-bold">Abhyas <span className="text-indigo-300">Study</span></div>
    <nav className="flex md:flex-col gap-1 px-2 pb-2 md:p-3 overflow-x-auto" aria-label="Study tools">{items.map(([href,label])=><Link key={href} href={href} aria-current={active===href?'page':undefined} className={'shrink-0 whitespace-nowrap rounded-lg px-3 py-3 text-sm '+(active===href?'bg-indigo-900 text-white':'text-slate-300 hover:bg-slate-800')}>{label}</Link>)}</nav>
  </header>;
}
