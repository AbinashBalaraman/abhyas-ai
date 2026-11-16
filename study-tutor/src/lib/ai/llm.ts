/**
 * Single-prompt LLM helper (used by the study-plan generator).
 * Routes through OpenRouter; throws AIProviderError on failure so the
 * caller can show a clear error instead of a canned plan.
 */
import { callOpenRouter } from './openrouter';

export async function callLLM(
  model: string,
  systemPrompt: string,
  userMessage: string
): Promise<{ text: string; model: string }> {
  const result = await callOpenRouter([{ role: 'user', content: userMessage }], {
    model,
    system: systemPrompt,
    temperature: 0.4,
    maxTokens: 3000,
  });
  return { text: result.text, model: result.model };
}

export interface WebSearchSource {
  title: string;
  uri: string;
}

export interface WebSearchResult {
  text: string;
  sources: WebSearchSource[];
}

/**
 * Keyless web search (DuckDuckGo Instant Answer). The old Gemini-grounding
 * tier was removed (no key in this deployment). Returns empty text when
 * nothing useful is found — callers must not invent results.
 */
export async function webSearch(query: string): Promise<WebSearchResult> {
  try {
    const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const ddgRes = await fetch(ddgUrl, { signal: AbortSignal.timeout(3000) });
    if (ddgRes.ok) {
      const data = await ddgRes.json();
      const textParts: string[] = [];
      const sources: WebSearchSource[] = [];

      if (data.Heading && data.AbstractText) {
        textParts.push(`• **${data.Heading}** (${data.AbstractSource || 'Web'}):\n${data.AbstractText}`);
        if (data.AbstractURL) {
          sources.push({ title: data.Heading, uri: data.AbstractURL });
        }
      }

      if (data.RelatedTopics && Array.isArray(data.RelatedTopics)) {
        for (const topic of data.RelatedTopics.slice(0, 4)) {
          if (topic.Text) {
            textParts.push(`• ${topic.Text}`);
            if (topic.FirstURL) {
              sources.push({ title: topic.Text.split(' - ')[0] || 'Official Source', uri: topic.FirstURL });
            }
          }
        }
      }

      if (textParts.length > 0) {
        return { text: textParts.join('\n\n'), sources };
      }
    }
  } catch (e) {
    console.error('DuckDuckGo keyless search error:', e instanceof Error ? e.message : e);
  }

  return { text: '', sources: [] };
}
