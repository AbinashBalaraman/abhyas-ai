import { getAnswer } from '@/lib/ai/rag';
import { SessionMemoryManager } from '@/lib/ai/core/memory';
import { conversationHistory, MAX_QUESTION } from '@/lib/ai/core/conversation';
import { NextResponse } from 'next/server';

function session(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(value);
}
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('sessionId') || request.headers.get('x-session-id');
  if (!session(id)) return bad('A valid sessionId is required.');
  return NextResponse.json({ history: (await SessionMemoryManager.getInstance().transcript(id)).map(m => ({ ...m, role: m.role === 'assistant' ? 'ai' : 'user' })) }, { headers: { 'Cache-Control':'no-store' } });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad('Expected a JSON object.');
  const question = body.question ?? body.message;
  const id = body.sessionId ?? request.headers.get('x-session-id');
  if (!session(id)) return bad('A valid sessionId is required.');
  if (typeof question !== 'string' || !question.trim() || question.length > MAX_QUESTION)
    return bad(`Provide a question of 1–${MAX_QUESTION} characters.`);
  if (body.history != null && !Array.isArray(body.history)) return bad('History must be an array.');
  try {
    const { response, sources } = await getAnswer(question.trim(),
      typeof body.model === 'string' ? body.model : 'deepseek-v4-flash-free',
      conversationHistory(body.history), id);
    return NextResponse.json({ response, sources, rag_used: sources.length > 0 });
  } catch {
    return NextResponse.json({ error: 'The tutor could not complete this request. Please retry.' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
