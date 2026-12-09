'use client';
import Link from 'next/link';
import {useState,useSyncExternalStore} from 'react';
import {grade,skills} from '@/lib/practice/engine';
import {useStudy,updateStudy} from '@/lib/practice/store';

function subscribe(cb:()=>void) {window.addEventListener('storage',cb);return()=>window.removeEventListener('storage',cb);}
function mastered() {
  try{const v:unknown=JSON.parse(localStorage.getItem('mastered_flashcards')??'[]');return Array.isArray(v)?new Set(v.filter(x=>typeof x==='string')).size:0;}catch{return 0;}
}
export default function Dashboard(){
  const s=useStudy(), cards=useSyncExternalStore(subscribe,mastered,()=>0), [area,setArea]=useState('');
  const rows=s.history.flatMap(grade), correct=rows.filter(r=>r.correct).length;
  const last=s.history.at(-1);
  const misses=last?[...new Set(grade(last).filter(r=>!r.correct).map(r=>r.skill))]:[];
  return <section className="workbench"><p className="eyebrow">Your study log</p><h1>Study dashboard</h1>
    <p>Only actions you actually took in this browser are counted. Your first visit starts at zero.</p>
    <div className="panel"><h2>At a glance</h2><ul><li>{s.read.length} {s.read.length===1?'chapter':'chapters'} marked read</li><li>{cards} flashcards marked mastered</li><li>{s.history.length} completed practice {s.history.length===1?'set':'sets'} retained</li><li>{rows.length?`${correct} of ${rows.length} checked answers correct`:'No graded answers yet'}</li></ul></div>
    <div className="panel"><p className="eyebrow">Next study session</p><h2>{s.current&&!s.current.finished?'Resume your practice set':'Practice quantitative aptitude'}</h2>
      <p>Five questions, worked solutions, and a chapter to revisit if you miss one.</p><Link href="/practice">{s.current&&!s.current.finished?'Continue practice →':'Open practice lab →'}</Link>
      {misses.length>0&&<><h2>Review from your last set</h2><ul>{misses.map(id=><li key={id}><Link href={'/chapters?chapter='+encodeURIComponent(skills[id].chapter)}>{skills[id].label}</Link></li>)}</ul></>}
    </div>
    <div className="panel"><h2>Study focus</h2><p>Add a topic you want to work on. The planner will suggest it when you visit.</p>
      <form onSubmit={e=>{e.preventDefault();const v=area.trim();if(!v)return;updateStudy(s=>({...s,weak:[...new Set([...s.weak,v])].slice(0,20)}));setArea('');}}>
        <label htmlFor="area">Focus topic</label><input type="text" maxLength={90} id="area" value={area} onChange={e=>setArea(e.target.value)} placeholder="e.g. ratios"/><button disabled={!area.trim()||s.weak.length>=20}>Add topic</button>
      </form><ul>{s.weak.map(v=><li className="actionline" key={v}>{v}<button aria-label={'Remove '+v} onClick={()=>updateStudy(s=>({...s,weak:s.weak.filter(x=>x!==v)}))}>Remove</button></li>)}</ul>
      <Link href="/study-plan">Open planner →</Link>
    </div>
    <div className="panel"><h2>Recent results</h2>{!last?<p>No completed sets yet.</p>:<ol>{s.history.slice(-5).reverse().map(a=><li key={a.started+'-'+a.seed}>{new Date(a.finished!).toLocaleDateString()} · {a.focus?skills[a.focus].label:'Mixed set'} · {grade(a).filter(x=>x.correct).length}/5</li>)}</ol>}</div>
  </section>;
}
