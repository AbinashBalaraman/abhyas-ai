/**
 * OpenRouter provider layer — the single path from the app to an LLM.
 *
 * Server-side only (uses OPENROUTER_API_KEY). All AI features
 * (tutor chat via gateway.ts, study plans via llm.ts, exam intel worker)
 * go through callOpenRouter(). There is no fake/canned fallback:
 * when the provider fails we throw AIProviderError and the API routes
 * surface a clear, user-facing error instead of inventing an answer.
 */

export class AIProviderError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'AIProviderError';
    this.status = status;
  }
}

export interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface OpenRouterChoice {
  message?: { content?: string | null; reasoning?: string | null };
  finish_reason?: string;
}

interface OpenRouterResponse {
  model?: string;
  choices?: OpenRouterChoice[];
  error?: { message?: string };
  message?: string;
}

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODEL = 'openrouter/free';
const DEFAULT_MAX_TOKENS = 2500;
const DEFAULT_TIMEOUT_MS = 60_000;

export function getConfiguredModel(): string {
  return (process.env.OPENROUTER_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
}

export function isAIConfigured(): boolean {
  return Boolean((process.env.OPENROUTER_API_KEY || '').trim());
}

/**
 * Resolve which OpenRouter model id to call.
 * - Empty / legacy values (pre-OpenRouter picker values) -> configured model.
 * - 'openrouter/free' -> configured model (operator override via OPENROUTER_MODEL).
 * - Any other explicit OpenRouter id (contains '/') -> used as-is.
 */
export function resolveOpenRouterModel(requested?: string | null): string {
  const configured = getConfiguredModel();
  const model = (requested || '').trim();
  if (!model || model === 'openrouter/free') return configured;
  if (model.includes('/')) return model;
  return configured;
}

function extractText(choice: OpenRouterChoice | undefined): string {
  const msg = choice?.message ?? {};
  const content = typeof msg.content === 'string' ? msg.content.trim() : '';
  if (content) return stripThinkingPreamble(content);
  return '';
}

function stripThinkingPreamble(text: string): string {
  // Some free reasoning models leak a thinking preamble into content.
  return text
    .replace(/^Here's a thinking process:[\s\S]*?(?=\n\n|\n[A-Z#*])/i, '')
    .trim();
}

async function callOnce(
  model: string,
  messages: OpenRouterMessage[],
  maxTokens: number,
  temperature: number,
  timeoutMs: number
): Promise<{ text: string; model: string; finishReason?: string }> {
  const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
  if (!apiKey) {
    throw new AIProviderError(
      'AI tutor is not configured: OPENROUTER_API_KEY is missing on the server. ' +
        'Add it to study-tutor/.env.local and restart the app.'
    );
  }

  let response: Response;
  try {
    response = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3100',
        'X-Title': 'Abhyas AI',
      },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
      }),
    });
  } catch (err) {
    const e = err as { name?: string; message?: string } | null;
    if (e?.name === 'TimeoutError') {
      throw new AIProviderError(`AI request timed out after ${timeoutMs}ms. Please try again.`);
    }
    throw new AIProviderError(`AI request failed: ${e?.message || 'network error'}`);
  }

  const rawText = await response.text().catch(() => '');
  let data: OpenRouterResponse | null = null;
  try {
    data = rawText ? (JSON.parse(rawText) as OpenRouterResponse) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const providerMessage =
      data?.error?.message || data?.message || rawText.slice(0, 300) || `HTTP ${response.status}`;
    throw new AIProviderError(
      `AI provider error (HTTP ${response.status}): ${providerMessage}`,
      response.status
    );
  }

  const choice = data?.choices?.[0];
  const text = extractText(choice);
  return { text, model: data?.model || model, finishReason: choice?.finish_reason };
}

export interface OpenRouterOptions {
  model?: string;
  system?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

/**
 * Call OpenRouter chat completions with one retry.
 * Handles the free-router quirk where reasoning models return
 * `content: null` (text only in `reasoning`) and stop on max_tokens:
 * that is treated as an empty answer and retried once with more tokens,
 * never surfaced as a fake answer.
 */
export async function callOpenRouter(
  messages: OpenRouterMessage[],
  options: OpenRouterOptions = {}
): Promise<{ text: string; model: string }> {
  // QA hook: the upstream-502 path (error bubble + retry) cannot be produced on
  // demand from outside, so it is forced through the environment instead.
  if (process.env.AI_FORCE_502 === '1') {
    throw new AIProviderError('Upstream model is temporarily unavailable (forced for QA).', 502);
  }

  const model = resolveOpenRouterModel(options.model);
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  const temperature = options.temperature ?? 0.4;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const fullMessages: OpenRouterMessage[] = options.system
    ? [{ role: 'system', content: options.system }, ...messages]
    : messages;

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const tokensThisAttempt = attempt === 0 ? maxTokens : Math.ceil(maxTokens * 1.5);
    try {
      const result = await callOnce(model, fullMessages, tokensThisAttempt, temperature, timeoutMs);
      if (result.text) {
        return { text: result.text, model: result.model };
      }
      // Empty content (e.g. reasoning-only response cut off by max_tokens).
      lastError = new AIProviderError(
        result.finishReason === 'length'
          ? 'The AI model ran out of output tokens before producing an answer. Please try again.'
          : 'The AI model returned an empty answer. Please try again.'
      );
    } catch (err) {
      lastError = err;
      const status = err instanceof AIProviderError ? err.status : undefined;
      const retryable = status === 429 || (status !== undefined && status >= 500) || status === undefined;
      if (!retryable) throw err;
    }
  }

  throw lastError instanceof AIProviderError
    ? lastError
    : new AIProviderError('AI provider unavailable. Please try again in a moment.');
}
