/**
 * Model gateway for the tutor chat.
 *
 * The only provider is OpenRouter (see ./openrouter.ts). The pre-OpenRouter
 * Gemini / OpenCode tiers were removed: no keys for them exist in this
 * deployment and they produced fake fallback answers. When the provider
 * fails, AIProviderError propagates — callers must show a clear error,
 * never a canned answer.
 */
import { callOpenRouter, AIProviderError } from '../openrouter';

export type ModelTier = 'OPENROUTER';

/** Same concrete free model the study-plan route uses when the auto router
 *  comes back empty (see src/app/api/study-plan/route.ts). */
const FALLBACK_FREE_MODEL = 'dots-studio/dots-3-note-preview:free';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export class MultiTierModelGateway {
  private static instance: MultiTierModelGateway;

  private constructor() {}

  public static getInstance(): MultiTierModelGateway {
    if (!MultiTierModelGateway.instance) {
      MultiTierModelGateway.instance = new MultiTierModelGateway();
    }
    return MultiTierModelGateway.instance;
  }

  /**
   * Execute a multi-turn conversation via OpenRouter.
   * Throws AIProviderError when the provider cannot produce an answer.
   */
  async executeChat(
    messages: ChatMessage[],
    systemPrompt: string,
    preferredModel: string = 'openrouter/free'
  ): Promise<{ text: string; tierUsed: ModelTier; provider: string }> {
    // Keep token footprint sane: cap very long turns, keep recent ones intact.
    const sanitizedMessages = messages.map((m, idx) => {
      const isLatest = idx === messages.length - 1;
      if (isLatest || m.content.length <= 4000) return m;
      return { role: m.role, content: m.content.substring(0, 4000) + '…' };
    });

    const openRouterMessages = sanitizedMessages.map((m) => ({ role: m.role, content: m.content }));
    const options = { system: systemPrompt, temperature: 0.4, maxTokens: 6000 };

    let result;
    try {
      result = await callOpenRouter(openRouterMessages, { ...options, model: preferredModel });
    } catch (primaryError) {
      // The auto router can spend its whole token budget on reasoning and return
      // an empty answer (measured: 3/6 chats 502'd). Retry once on a concrete
      // free model, exactly as the study-plan route does. If that also fails,
      // rethrow so the API still returns an honest 502 instead of a fake answer.
      if (preferredModel === FALLBACK_FREE_MODEL) throw primaryError;
      console.warn('[gateway] primary model failed, retrying with fallback:', primaryError instanceof Error ? primaryError.message : primaryError);
      result = await callOpenRouter(openRouterMessages, { ...options, model: FALLBACK_FREE_MODEL });
    }

    return { text: result.text, tierUsed: 'OPENROUTER', provider: result.model };
  }

  /**
   * Helper for single prompt execution.
   */
  async execute(
    preferredModel: string,
    systemPrompt: string,
    userMessage: string
  ): Promise<{ text: string; tierUsed: ModelTier; provider: string }> {
    return this.executeChat([{ role: 'user', content: userMessage }], systemPrompt, preferredModel);
  }
}

export { AIProviderError };
