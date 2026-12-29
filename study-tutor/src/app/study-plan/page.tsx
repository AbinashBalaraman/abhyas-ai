"use client";

import { useState } from 'react';
import {useStudy} from '@/lib/practice/store';
import {skills,suggestedFocus} from '@/lib/practice/engine';
import MarkdownRenderer from '@/components/MarkdownRenderer';

export default function StudyPlanGenerator() {
  const [examType, setExamType] = useState('');
  const study=useStudy();
  const [customWeakAreas, setWeakAreas] = useState<string|null>(null);
  const weakAreas=customWeakAreas ?? study.weak.join(', ');
  const suggestions=suggestedFocus(study.history);
  const [sourceLabel,setSourceLabel]=useState('');
  const picked=new Set(weakAreas.split(',').map(x=>x.trim().toLowerCase()));
  const [model, setModel] = useState('deepseek-v4-flash-free');
  const [minutes,setMinutes]=useState(60);
  const [plan, setPlan] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleGenerate = async () => {
    if (!examType) return;
    
    setIsLoading(true);
    setPlan('');
    setSourceLabel('');
    try {
      const response = await fetch('/api/study-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examType, weakAreas, model, minutes }),
      });
      
      const data = await response.json();
      if (response.ok) {
        setSourceLabel(data.mode==='local'?'Local template (no AI)':'AI-generated plan');
        setPlan((data.mode==='local'?'**Local starter plan (no AI provider responded).**\n\n':'') + data.plan);
      } else {
        throw new Error(data.error || 'Server error');
      }
    } catch (error: any) {
      setPlan(`❌ Failed to generate study plan: ${error.message}. Please try again.`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-950 text-slate-100 p-6">
      <div className="max-w-4xl mx-auto w-full space-y-6">
        {/* Header */}
        <div className="pb-4 border-b border-slate-800">
          <h1 className="text-3xl font-extrabold bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
            Personalized Study Planner
          </h1>
          <p className="text-sm text-slate-400 mt-1">Generate a highly structured 4-week learning roadmap customized to your weak areas</p>
        </div>
        
        {/* Input Panel */}
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 shadow-xl backdrop-blur-md space-y-5">
          <label className="block text-sm">Daily study budget <select className="ml-2 bg-slate-800 rounded p-2" value={minutes} onChange={e=>setMinutes(Number(e.target.value))}>{[15,30,45,60,90,120,180,240].map(n=><option key={n} value={n}>{n} minutes</option>)}</select></label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Exam Dropdown */}
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Exam Target</label>
              <select
                value={examType}
                onChange={(e) => setExamType(e.target.value)}
                className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors"
              >
                <option value="">Select Exam</option>
                <option value="SSC CGL">SSC CGL</option>
                <option value="RRB NTPC">RRB NTPC</option>
                <option value="IBPS PO">IBPS PO</option>
                <option value="SBI PO">SBI PO</option>
                <option value="UPSC CSE">UPSC Prelims</option>
                <option value="LIC AAO">Insurance (LIC AAO)</option>
              </select>
            </div>

            {/* Model Dropdown */}
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">AI Generator Model</label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors"
              >
                <option value="deepseek-v4-flash-free">OpenCode Flash (DeepSeek)</option>
                <option value="gemini-2.5-flash">Google Gemini 2.5 Flash</option>
                <option value="mimo-v2.5-free">Mimo v2.5 Free</option>
              </select>
            </div>

            {/* Generate Button */}
            <div className="flex items-end">
              <button
                onClick={handleGenerate}
                disabled={isLoading || !examType}
                className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 text-white font-semibold text-sm h-[42px] rounded-xl shadow-lg hover:shadow-indigo-500/10 transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                {isLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                    <span>Generating Plan...</span>
                  </>
                ) : (
                  <>
                    <span>Create Roadmap</span>
                    <span>📅</span>
                  </>
                )}
              </button>
            </div>
          </div>
          
          {suggestions.length>0 && <section aria-label="Practice-based suggestions" className="space-y-2">
            <h2 className="font-semibold">Suggested from your practice</h2>
            <p className="text-sm text-slate-400">Based on up to five recent answers per skill in this browser, not an exam score. Choose a topic to include in your plan.</p>
            {suggestions.map(({skill,missed,tried})=>{
              const label=skills[skill].label;
              const next=[weakAreas.trim(),label].filter(Boolean).join(', ');
              return <div key={skill} className="flex flex-wrap items-center gap-2"><span>{label}: {missed} missed of {tried}</span>
                <button type="button" className="rounded border px-2 py-1 disabled:opacity-50" aria-label={'Include '+label+' in plan'}
                  disabled={picked.has(label.toLowerCase()) || next.length>500 || isLoading} onClick={()=>setWeakAreas(next)}>
                  {picked.has(label.toLowerCase())?'Included':'Add to focus'}</button></div>;
            })}
          </section>}
          {/* Weak Areas Input */}
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
              Focus / Weak Topics (Optional)
            </label>
            <input
              type="text"
              maxLength={500}
              aria-label="Focus topics"
              placeholder="e.g. Algebra, Syllogism, Reading Comprehension, Indian Polity, RBI Circulars"
              value={weakAreas}
              onChange={(e) => setWeakAreas(e.target.value)}
              className="w-full bg-slate-950 border border-slate-850 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors"
            />
          </div>
        </div>
        
        {/* Output Roadmap Panel */}
        {plan && (
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 shadow-2xl backdrop-blur-md animate-fade-in space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800/50">
              <h2 className="font-bold text-lg text-slate-200 flex items-center gap-1.5">
                <span>📋</span> Your 4-Week Custom Roadmap
              </h2>
              <span className="text-xs text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20 font-medium">
                {sourceLabel}
              </span>
            </div>
            
            <div className="w-full text-slate-200 leading-relaxed">
              <MarkdownRenderer content={plan} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}