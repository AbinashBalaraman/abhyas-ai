"use client";

import { useState, useEffect, useCallback } from 'react';
import {
  DEFAULT_MODEL,
  MODEL_OPTIONS,
  getStoredModel,
  storeModel,
  MODEL_CHANGED_EVENT,
} from '@/lib/ai/models';
import { fetchAvailableModels, type AvailableModelsResult } from '@/lib/ai/modelRegistry';

interface PickerOption {
  value: string;
  label: string;
}

function shortLabel(id: string, upstreamName?: string): string {
  const known = MODEL_OPTIONS.find((o) => o.value === id);
  if (known) return known.label;
  if (upstreamName) return upstreamName.length > 46 ? `${upstreamName.slice(0, 45)}…` : upstreamName;
  return (id.split('/').pop() || id).replace(/:free$/, '').replace(/[-_]/g, ' ');
}

/**
 * The ONE shared model picker. State lives in a single place
 * (localStorage via getStoredModel/storeModel + MODEL_CHANGED_EVENT),
 * so the sidebar, the mobile drawer, and the study-plan page all
 * read/write the same value — there is no per-page divergent copy.
 *
 * The option list starts as the offline static list and is replaced with the
 * live OpenRouter free-model list once /api/models responds. Loading never
 * blocks chat: any model already selected is usable immediately.
 */
export default function ModelPicker({ id = 'model-picker' }: { id?: string }) {
  const [model, setModel] = useState<string>(DEFAULT_MODEL);
  const [options, setOptions] = useState<PickerOption[]>(
    MODEL_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
  );
  const [status, setStatus] = useState('Loading free models…');
  const [refreshing, setRefreshing] = useState(false);

  const applyModels = useCallback((data: AvailableModelsResult) => {
    const next: PickerOption[] = data.models.map((m) => ({
      value: m.id,
      label: shortLabel(m.id, m.name),
    }));
    if (next.length > 0) setOptions(next);

    // Keep the current choice if it is still offered; otherwise fall back to
    // the default and persist it so the next page load agrees.
    const current = getStoredModel();
    if (!next.some((o) => o.value === current)) {
      storeModel(DEFAULT_MODEL);
      setModel(DEFAULT_MODEL);
    } else {
      setModel(current);
    }

    const fetched = new Date(data.fetchedAt);
    const clock = Number.isNaN(fetched.getTime())
      ? '--:--'
      : fetched.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    setStatus(`${next.length || data.models.length} free models · updated ${clock}${data.stale ? ' · cached' : ''}`);
  }, []);

  const load = useCallback(async (force: boolean) => {
    setRefreshing(true);
    try {
      applyModels(await fetchAvailableModels({ force }));
    } catch {
      // fetchAvailableModels already falls back internally; this is a last
      // resort so the picker stays usable with the static list.
      setStatus('Free models · offline');
    } finally {
      setRefreshing(false);
    }
  }, [applyModels]);

  useEffect(() => {
    // Defer the localStorage read out of the effect body, and load the live
    // list in the background so the existing default works immediately.
    queueMicrotask(() => {
      setModel(getStoredModel());
      void load(false);
    });

    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail) setModel(detail);
    };
    window.addEventListener(MODEL_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(MODEL_CHANGED_EVENT, onChange);
  }, [load]);

  return (
    <div className="w-full min-w-0 space-y-1.5">
      <select
        id={id}
        value={model}
        onChange={(e) => {
          setModel(e.target.value);
          // storeModel persists to localStorage AND dispatches
          // MODEL_CHANGED_EVENT, so every other mounted picker stays in sync.
          storeModel(e.target.value);
        }}
        aria-label="AI model (OpenRouter)"
        title={options.find((o) => o.value === model)?.label ?? model}
        className="w-full min-w-0 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-indigo-300 font-medium focus:outline-none cursor-pointer"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-slate-950 text-slate-100">
            {o.label}
          </option>
        ))}
      </select>
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="min-w-0 truncate text-[10px] text-slate-500" title={status}>
          {status}
        </span>
        <button
          type="button"
          onClick={() => void load(true)}
          disabled={refreshing}
          aria-label="Refresh free models"
          title="Refresh free models"
          className="shrink-0 text-[10px] font-medium text-indigo-400 hover:text-indigo-200 disabled:text-slate-600 disabled:cursor-not-allowed transition-colors"
        >
          {refreshing ? '…' : 'Refresh'}
        </button>
      </div>
    </div>
  );
}
