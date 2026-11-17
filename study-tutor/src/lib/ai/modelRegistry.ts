/**
 * Shared model-catalog helpers.
 *
 * This module is intentionally client-safe: it contains no secrets and no
 * server-only imports. The API route uses the pure filter/map helpers, while
 * browser components use fetchAvailableModels(). Everything degrades to the
 * static MODEL_OPTIONS list when the network is unavailable.
 */

import { DEFAULT_MODEL, MODEL_OPTIONS } from './models';

export interface FreeModel {
  id: string;
  name: string;
  contextLength: number | null;
  created: number | null;
  pricing?: { prompt: string; completion: string };
}

export interface ModelsPayload {
  models: FreeModel[];
  count: number;
  fetchedAt: string;
  stale: boolean;
}

export interface AvailableModelsResult {
  models: FreeModel[];
  fetchedAt: string;
  stale: boolean;
}

/** Shape we actually read from OpenRouter's /models response. */
interface RawOpenRouterModel {
  id?: unknown;
  name?: unknown;
  context_length?: unknown;
  created?: unknown;
  pricing?: { prompt?: unknown; completion?: unknown } | null;
}

/** Never let an upstream model disappear just because it fell past the cap. */
export const PINNED_MODEL_IDS = [
  'inclusionai/ling-3.2-flash:free',
  'dots-studio/dots-3-note-preview:free',
] as const;

export function isFreeModel(raw: RawOpenRouterModel): boolean {
  const id = typeof raw.id === 'string' ? raw.id : '';
  if (id.endsWith(':free')) return true;
  const pricing = raw.pricing;
  return !!pricing && pricing.prompt === '0' && pricing.completion === '0';
}

export function toFreeModel(raw: RawOpenRouterModel): FreeModel {
  const id = typeof raw.id === 'string' ? raw.id : '';
  return {
    id,
    name: typeof raw.name === 'string' ? raw.name : id,
    contextLength: typeof raw.context_length === 'number' ? raw.context_length : null,
    created: typeof raw.created === 'number' ? raw.created : null,
    pricing: {
      prompt: typeof raw.pricing?.prompt === 'string' ? raw.pricing.prompt : '0',
      completion: typeof raw.pricing?.completion === 'string' ? raw.pricing.completion : '0',
    },
  };
}

/** Offline fallback built from the existing static options. */
export function staticFallbackModels(): FreeModel[] {
  return MODEL_OPTIONS.map((o) => ({
    id: o.value,
    name: o.label,
    contextLength: null,
    created: null,
    pricing: { prompt: '0', completion: '0' },
  }));
}

/**
 * Filter -> de-dupe -> newest-first -> cap, while always retaining the pinned
 * models when OpenRouter lists them, and putting DEFAULT_MODEL at the top.
 */
export function selectFreeModels(raws: unknown[], limit = 250): FreeModel[] {
  const free: FreeModel[] = raws
    .filter((r): r is RawOpenRouterModel => !!r && typeof r === 'object')
    .filter(isFreeModel)
    .map(toFreeModel);

  const byId = new Map<string, FreeModel>();
  for (const model of free) {
    if (!model.id || byId.has(model.id)) continue;
    byId.set(model.id, model);
  }

  const pinned = PINNED_MODEL_IDS
    .map((id) => byId.get(id))
    .filter((m): m is FreeModel => !!m);

  const all = Array.from(byId.values());
  all.sort((a, b) => (b.created ?? 0) - (a.created ?? 0));

  const headroom = Math.max(1, limit - pinned.length);
  const selected = all.slice(0, headroom);
  const chosen = new Set(selected.map((m) => m.id));
  for (const model of pinned) {
    if (!chosen.has(model.id)) selected.push(model);
  }

  const defaultIndex = selected.findIndex((m) => m.id === DEFAULT_MODEL);
  if (defaultIndex > 0) {
    const [defaultModel] = selected.splice(defaultIndex, 1);
    selected.unshift(defaultModel);
  } else if (defaultIndex === -1) {
    const defaultModel = byId.get(DEFAULT_MODEL)
      ?? staticFallbackModels().find((m) => m.id === DEFAULT_MODEL);
    if (defaultModel) selected.unshift(defaultModel);
  }

  return selected;
}

// ---------------------------------------------------------------------------
// Client helper
// ---------------------------------------------------------------------------

let clientCache: AvailableModelsResult | null = null;

/**
 * Load the live free-model list from /api/models. De-dupes by id, guarantees
 * DEFAULT_MODEL is first, and returns a usable offline fallback on failure.
 * Pass { force: true } from a Refresh button to bypass the client cache (and
 * ask the server to bypass its own cache via ?refresh=1).
 */
export async function fetchAvailableModels(
  options: { force?: boolean; signal?: AbortSignal } = {},
): Promise<AvailableModelsResult> {
  if (!options.force && clientCache) return clientCache;

  try {
    const response = await fetch(options.force ? '/api/models?refresh=1' : '/api/models', {
      signal: options.signal,
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`/api/models returned ${response.status}`);

    const data = (await response.json()) as Partial<ModelsPayload>;
    const rawModels = Array.isArray(data.models) ? data.models : [];

    const seen = new Set<string>();
    const models: FreeModel[] = [];
    for (const model of rawModels) {
      if (!model || typeof model.id !== 'string' || seen.has(model.id)) continue;
      seen.add(model.id);
      models.push({
        id: model.id,
        name: typeof model.name === 'string' ? model.name : model.id,
        contextLength: typeof model.contextLength === 'number' ? model.contextLength : null,
        created: typeof model.created === 'number' ? model.created : null,
        pricing: model.pricing,
      });
    }

    const defaultIndex = models.findIndex((m) => m.id === DEFAULT_MODEL);
    if (defaultIndex > 0) {
      const [defaultModel] = models.splice(defaultIndex, 1);
      models.unshift(defaultModel);
    } else if (defaultIndex === -1) {
      models.unshift({
        id: DEFAULT_MODEL,
        name: MODEL_OPTIONS.find((o) => o.value === DEFAULT_MODEL)?.label ?? DEFAULT_MODEL,
        contextLength: null,
        created: null,
        pricing: { prompt: '0', completion: '0' },
      });
    }

    const result: AvailableModelsResult = {
      models,
      fetchedAt: typeof data.fetchedAt === 'string' ? data.fetchedAt : new Date().toISOString(),
      stale: data.stale === true,
    };
    clientCache = result;
    return result;
  } catch {
    // Offline / upstream failure: the picker still has the static options.
    return {
      models: staticFallbackModels(),
      fetchedAt: new Date().toISOString(),
      stale: true,
    };
  }
}
