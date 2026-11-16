"use client";

import { useState, useEffect } from 'react';
import { MODEL_OPTIONS, getStoredModel, storeModel, MODEL_CHANGED_EVENT } from '@/lib/ai/models';

/**
 * The ONE shared model picker. State lives in a single place
 * (localStorage via getStoredModel/storeModel + MODEL_CHANGED_EVENT),
 * so the sidebar, the mobile drawer, and the study-plan page all
 * read/write the same value — there is no per-page divergent copy.
 */
export default function ModelPicker({ id = 'model-picker' }: { id?: string }) {
  const [model, setModel] = useState('openrouter/free');

  useEffect(() => {
    queueMicrotask(() => setModel(getStoredModel()));
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail) setModel(detail);
    };
    window.addEventListener(MODEL_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(MODEL_CHANGED_EVENT, onChange);
  }, []);

  return (
    <select
      id={id}
      value={model}
      onChange={(e) => {
        setModel(e.target.value);
        storeModel(e.target.value);
      }}
      aria-label="AI model (OpenRouter)"
      title={MODEL_OPTIONS.find((o) => o.value === model)?.label ?? model}
      className="w-full min-w-0 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-indigo-300 font-medium focus:outline-none cursor-pointer"
    >
      {MODEL_OPTIONS.map((o) => (
        <option key={o.value} value={o.value} className="bg-slate-950 text-slate-100">
          {o.label}
        </option>
      ))}
    </select>
  );
}
