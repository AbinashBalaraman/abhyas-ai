import { NextRequest, NextResponse } from 'next/server';
import {
  staticFallbackModels,
  selectFreeModels,
  type FreeModel,
  type ModelsPayload,
} from '@/lib/ai/modelRegistry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
const CACHE_TTL_MS = 30 * 60 * 1000;

interface CacheEntry {
  payload: ModelsPayload;
  expiresAt: number;
}

// Module-level memory cache: survives across requests in the same server
// process, dies on restart. Never persisted to disk.
let cache: CacheEntry | null = null;

function noStoreHeaders(): HeadersInit {
  return { 'Cache-Control': 'no-store' };
}

function fallbackPayload(): ModelsPayload {
  const models: FreeModel[] = staticFallbackModels();
  return {
    models,
    count: models.length,
    fetchedAt: new Date(0).toISOString(),
    stale: true,
  };
}

export async function GET(request: NextRequest) {
  const forceRefresh = new URL(request.url).searchParams.get('refresh') === '1';
  const now = Date.now();

  if (!forceRefresh && cache && cache.expiresAt > now) {
    return NextResponse.json({ ...cache.payload, stale: false }, { headers: noStoreHeaders() });
  }

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    // Server-side only: the key is never serialized into the response.
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const response = await fetch(OPENROUTER_MODELS_URL, {
      headers,
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`OpenRouter responded ${response.status}`);

    const json = (await response.json()) as { data?: unknown };
    const raw = Array.isArray(json?.data) ? json.data : [];
    if (raw.length === 0) throw new Error('OpenRouter returned no models');

    const models = selectFreeModels(raw);
    const payload: ModelsPayload = {
      models,
      count: models.length,
      fetchedAt: new Date().toISOString(),
      stale: false,
    };
    cache = { payload, expiresAt: Date.now() + CACHE_TTL_MS };
    return NextResponse.json(payload, { headers: noStoreHeaders() });
  } catch {
    // Upstream down / rate-limited / timed out. Always answer 200 with either
    // the last good snapshot (marked stale) or the bundled static options.
    if (cache) {
      return NextResponse.json({ ...cache.payload, stale: true }, { headers: noStoreHeaders() });
    }
    return NextResponse.json(fallbackPayload(), { headers: noStoreHeaders() });
  }
}
