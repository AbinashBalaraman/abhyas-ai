/**
 * Client-safe model picker options. Every value is a real OpenRouter
 * model id routed through /api/chat + /api/study-plan (see
 * src/lib/ai/openrouter.ts). 'openrouter/free' is the free router and
 * resolves to OPENROUTER_MODEL on the server when set.
 */
// Labels are kept short so the selected option is never truncated by the
// native <select> in the narrow sidebar ("OpenRouter free router (" was cut off).
export const MODEL_OPTIONS = [
  { value: 'inclusionai/ling-3.2-flash:free', label: 'Ling 3.2 Flash free' },
  { value: 'openrouter/free', label: 'OpenRouter free (auto)' },
  { value: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B free' },
  { value: 'nvidia/nemotron-3.5-lightning:free', label: 'Nemotron 3.5 Lightning free' },
] as const;

// Ling 3.2 Flash answers in ~3s at cost 0 and, unlike the auto router, does not
// burn its whole budget thinking and return nothing. 'openrouter/free' still
// resolves to whatever OPENROUTER_MODEL is set to, so both agree.
export const DEFAULT_MODEL = 'inclusionai/ling-3.2-flash:free';
export const MODEL_STORAGE_KEY = 'preferred_model';
export const MODEL_CHANGED_EVENT = 'abhyas:modelChanged';

export function getStoredModel(): string {
  try {
    const saved = localStorage.getItem(MODEL_STORAGE_KEY);
    // Live model ids come from /api/models and are not in MODEL_OPTIONS, so
    // validation is deliberately loose here. ModelPicker checks the saved id
    // against the live list once it loads and falls back to DEFAULT_MODEL if
    // that model is no longer available upstream.
    if (saved && saved.trim() === saved && saved.length > 0) return saved;
  } catch {
    // localStorage unavailable
  }
  return DEFAULT_MODEL;
}

export function storeModel(value: string): void {
  try {
    localStorage.setItem(MODEL_STORAGE_KEY, value);
  } catch {
    // ignore
  }
  try {
    window.dispatchEvent(new CustomEvent(MODEL_CHANGED_EVENT, { detail: value }));
  } catch {
    // ignore
  }
}
