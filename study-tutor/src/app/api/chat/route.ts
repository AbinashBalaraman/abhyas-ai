import { getAnswer } from '@/lib/ai/rag';
import { getChatHistory } from '@/lib/db';
import { isAIConfigured, AIProviderError } from '@/lib/ai/openrouter';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get('sessionId') || request.headers.get('x-session-id') || 'default';
    const history = await getChatHistory(sessionId);
    return NextResponse.json({ history, aiConfigured: isAIConfigured() });
  } catch (error: any) {
    return NextResponse.json(
      { history: [], aiConfigured: isAIConfigured(), error: "Failed to fetch chat history: " + error.message },
      { status: 200 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const question = body.question || body.message;
    const model = body.model || 'openrouter/free';
    const sessionId = body.sessionId || request.headers.get('x-session-id') || 'default';
    const clientHistory = body.history || [];

    if (!question || !question.trim()) {
      return NextResponse.json(
        { error: "Question/Message is required" },
        { status: 400 }
      );
    }

    // Pass request to the Master Supervisor Multi-Agent Orchestrator
    const dbHistory = await getChatHistory(sessionId);
    const combinedHistory = clientHistory.length > 0 ? clientHistory : dbHistory;
    const { response, sources, model: modelUsed } = await getAnswer(question, model, combinedHistory, sessionId);

    return NextResponse.json({ response, sources, model: modelUsed, rag_used: !!sources?.length });
  } catch (error: any) {
    console.error('Error in chat API route:', error);
    if (error instanceof AIProviderError) {
      return NextResponse.json(
        { error: `AI tutor unavailable: ${error.message}`, code: 'AI_UNAVAILABLE' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: "Failed to process your question: " + error.message },
      { status: 500 }
    );
  }
}

export const dynamic = 'force-dynamic';
export const maxDuration = 180;
