"use client";

import { useState, useEffect } from 'react';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import ModelPicker from '@/components/ModelPicker';
import { getStoredModel } from '@/lib/ai/models';

export default function StudyPlanGenerator() {
  const [examType, setExamType] = useState('');
  const [weakAreas, setWeakAreas] = useState('');
  const [plan, setPlan] = useState('');
  const [planModel, setPlanModel] = useState('');
  const [planError, setPlanError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [weakAreasFromDashboard, setWeakAreasFromDashboard] = useState(false);

  // Carry the weak areas a student tracks on the dashboard into the planner so
  // "add a weak area, then build a plan around it" actually works. Prefill only
  // an empty field so a student's own edits are never overwritten.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch('/api/progress');
        if (!res.ok) return;
        const data = await res.json();
        const areas: string[] = Array.isArray(data.weakAreas) ? data.weakAreas : [];
        if (alive && areas.length > 0) {
          setWeakAreas((cur) => (cur.trim() ? cur : areas.join(', ')));
          setWeakAreasFromDashboard(true);
        }
      } catch {
        // Planner still works with a manually typed focus list.
      }
    })();
    return () => { alive = false; };
  }, []);

  // Model comes from the single shared ModelPicker (same localStorage source
  // as chat/sidebar) — read fresh at submit time, no divergent copy here.
  const handleGenerate = async () => {
    if (!examType) return;

    setIsLoading(true);
    setPlan('');
    setPlanError('');
    setPlanModel('');
    try {
      const response = await fetch('/api/study-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examType, weakAreas, model: getStoredModel() }),
      });

      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        setPlan(data.plan);
        setPlanModel(data.model || getStoredModel());
      } else {
        throw new Error(data.error || 'Server error');
      }
    } catch (error) {
      // Provider messages already end with "Please try again." — trim the
      // trailing punctuation so the banner never reads ".. Please try again."
      const msg = String(error instanceof Error ? error.message : error || 'Unknown error').replace(/[.\s]+$/, '');
      setPlanError(`Failed to generate study plan: ${msg}. Please try again.`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full bg-slate-950 text-slate-100 p-4 sm:p-6">
      <div className="max-w-4xl mx-auto w-full space-y-6">
        {/* Header */}
        <div className="pb-4 border-b border-slate-800">
          <h1 className="text-2xl sm:text-3xl font-extrabold bg-gradient-to-r from-blue-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
            Personalized Study Planner
          </h1>
          <p className="text-sm text-slate-400 mt-1">Generate a structured 4-week learning roadmap customized to your weak areas</p>
        </div>

        {/* Input Panel */}
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Exam Dropdown */}
            <div>
              <label htmlFor="exam-type" className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Exam Target</label>
              <select
                id="exam-type"
                value={examType}
                onChange={(e) => setExamType(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 transition-colors"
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
              <label htmlFor="plan-model" className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">AI Generator Model</label>
              <ModelPicker id="plan-model" />
            </div>
          </div>

          {/* Weak Areas Input */}
          <div>
            <label htmlFor="weak-areas" className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
              Focus / Weak Topics (Optional)
            </label>
            <input
              id="weak-areas"
              type="text"
              placeholder="e.g. Algebra, Syllogism, Reading Comprehension, Indian Polity, RBI Circulars"
              value={weakAreas}
              onChange={(e) => { setWeakAreas(e.target.value); setWeakAreasFromDashboard(false); }}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-indigo-500 transition-colors"
            />
            {weakAreasFromDashboard && (
              <p className="text-[11px] text-slate-500 mt-1.5">
                Prefilled from your dashboard weak areas
              </p>
            )}
          </div>

          {/* Generate Button — after all inputs so users fill the form first */}
          <div>
            <button
              onClick={handleGenerate}
              disabled={isLoading || !examType}
              className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 text-white font-semibold text-sm h-[42px] sm:h-[42px] min-h-[44px] rounded-xl shadow-lg transition-all cursor-pointer flex items-center justify-center gap-1.5"
            >
              {isLoading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                  <span>Generating Plan...</span>
                </>
              ) : (
                <span>Create Roadmap</span>
              )}
            </button>
          </div>
        </div>

        {/* Error */}
        {planError && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-200 text-sm rounded-2xl px-5 py-4">
            {planError}
          </div>
        )}

        {/* Output Roadmap Panel */}
        {plan && (
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/50">
              <h2 className="font-bold text-lg text-slate-200">Your 4-Week Custom Roadmap</h2>
              {planModel && (
                <span className="text-xs text-indigo-300 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20 font-medium break-all">
                  via {planModel}
                </span>
              )}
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
