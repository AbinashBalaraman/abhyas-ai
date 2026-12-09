'use client';
import Link from 'next/link';
import { useState } from 'react';
import {grade,makeAttempt,questions,skills,skillIds,submit,type Skill} from '@/lib/practice/engine';
import {useStudy,updateStudy,isTemporary} from '@/lib/practice/store';

export default function Practice() {
  const state=useStudy(), a=state.current;
  const [focus,setFocus]=useState<Skill|null>(null);
  const [choice,setChoice]=useState<number|null>(null);
  const [shown,setShown]=useState<number|null>(null);
  function start(topic:Skill|null) {
    updateStudy(s=>({...s,current:makeAttempt(crypto.getRandomValues(new Uint32Array(1))[0],topic,Date.now())}));
    setChoice(null);setShown(null);
  }
  const items=a?questions(a.seed,a.focus):[];
  const index=shown!==null&&a&&shown===a.answers.length-1?shown:(a?.answers.length??0);
  const q=items[index];
  const locked=a&&index<a.answers.length;
  function check(){
    if(!a||choice===null)return;
    updateStudy(s=>{
      if(!s.current||s.current.started!==a.started||s.current.seed!==a.seed)return s;
      const next=submit(s.current,index,choice,Date.now());
      if(next===s.current)return s;
      return {...s,current:next,history:next.finished?[...s.history,next].slice(-30):s.history};
    });setShown(index);setChoice(null);
  }
  const rows=a?grade(a):[];
  const missed=Array.from(new Set(rows.filter(r=>!r.correct).map(r=>r.skill)));
  return <section className="workbench">
    <p className="eyebrow">Quantitative aptitude · practice lab</p>
    <h1>Five questions. One clear next step.</h1>
    <p>Try each question before checking the explanation. These are generated skill drills, not official exam papers.</p>
    {isTemporary() && <p role="status">Storage is unavailable. This session lasts only until you leave the page.</p>}
    {!a || (a.finished && !q) ? <>
      {a?.finished && <article className="panel" aria-live="polite">
        <p className="eyebrow">Set complete</p><h2>{rows.filter(r=>r.correct).length} / 5 correct</h2>
        <p>{missed.length?'Review the missed skills, then try a new set.':'All five correct. Try another mixed set or choose a focus.'}</p>
        {missed.map(s=><div key={s} className="actionline"><Link href={'/chapters?chapter='+encodeURIComponent(skills[s].chapter)}>Read: {skills[s].label}</Link><a href={'https://github.com/AbinashBalaraman/abhyas-ai/blob/main/books/_practice_sets/'+skills[s].worksheet} target="_blank" rel="noreferrer">Read ungraded worksheet</a><button onClick={()=>start(s)}>Drill this skill</button></div>)}
        <Link href="/dashboard">View study dashboard →</Link>
      </article>}
      <article className="panel"><h2>Choose a set</h2>
        <label htmlFor="skill">Focus</label><select id="skill" value={focus??''} onChange={e=>setFocus((e.target.value||null) as Skill|null)}><option value="">Mixed: all five skills</option>{skillIds.map(s=><option key={s} value={s}>{skills[s].label}</option>)}</select>
        <button className="primary" onClick={()=>start(focus)}>Start five questions</button>
      </article>
    </> : q && <article className="panel">
      <p className="eyebrow">Question {index+1} of 5 · {skills[q.skill].label}</p>
      <fieldset disabled={!!locked}><legend>{q.prompt}</legend>{q.options.map(v=><label key={v} className="option"><input type="radio" name={'q'+index} checked={locked?a.answers[index]===v:choice===v} onChange={()=>setChoice(v)}/> {v}</label>)}</fieldset>
      {locked?<div aria-live="polite" className="feedback"><h2>{a.answers[index]===q.answer?'Correct.':'Not quite.'}</h2><p>{q.explanation}</p><button className="primary" onClick={()=>{setShown(null);setChoice(null)}}>{index===4?'See results':'Next question'}</button></div>:
      <button disabled={choice===null} className="primary" onClick={check}>Check answer</button>}
    </article>}
    <p className="fineprint">Your last 30 completed sets are retained in this browser. A started set resumes here after reload.</p>
  </section>;
}
