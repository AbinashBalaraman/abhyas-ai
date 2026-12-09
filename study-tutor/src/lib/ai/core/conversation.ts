/** Compose a bounded transcript without guessing the meaning of the learner's words. */
export type Turn = { role: 'user' | 'assistant'; content: string };

export const MAX_QUESTION = 6000;
export const MAX_HISTORY_TURNS = 12;
const HISTORY_BUDGET = 16000;

export function conversationHistory(input: unknown): Turn[] {
  if (!Array.isArray(input)) return [];
  const kept: Turn[] = [];
  let remaining = HISTORY_BUDGET;
  for (const item of input.slice(-MAX_HISTORY_TURNS).reverse()) {
    const role = item?.role === 'ai' ? 'assistant' : item?.role;
    if ((role !== 'user' && role !== 'assistant') || typeof item.content !== 'string') continue;
    const text = item.content.trim();
    if (!text || remaining < 300) continue;
    const limit = Math.min(6000, remaining);
    // Keep both the setup and the final question/equation, not only the first paragraph.
    const cut = Math.floor((limit - 3) / 2);
    const content = text.length <= limit ? text : text.slice(0, cut) + ' … ' + text.slice(-cut);
    remaining -= content.length;
    kept.unshift({ role, content });
  }
  // A window can start mid-exchange. Both model providers should see the same transcript.
  while (kept[0]?.role === 'assistant') kept.shift();
  return kept;
}

export function tutorMessages(history: unknown, question: string): Turn[] {
  return [...conversationHistory(history), { role: 'user', content: question.trim() }];
}
