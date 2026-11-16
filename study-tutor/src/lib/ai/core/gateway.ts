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

    const result = await callOpenRouter(
      sanitizedMessages.map((m) => ({ role: m.role, content: m.content })),
      { system: systemPrompt, model: preferredModel, temperature: 0.4, maxTokens: 2500 }
    );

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
