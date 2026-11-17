import { getAnswer } from '@/lib/ai/rag';
import { getChatHistory } from '@/lib/db';
import { isAIConfigured, AIProviderError } from '@/lib/ai/openrouter';
import { getSessionUser } from '@/lib/auth/session';
import { getBalance, chargeCredits } from '@/lib/billing/credits';
import { isPaywallEnabled, estimateChatCost } from '@/lib/billing/config';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get('sessionId') || request.headers.get('x-session-id') || 'default';
    const history = await getChatHistory(sessionId);
    return NextResponse.json({ history, aiConfigured: isAIConfigured() });
  } catch (error) {
    return NextResponse.json(
      { history: [], aiConfigured: isAIConfigured(), error: "Failed to fetch chat history: " + (error instanceof Error ? error.message : String(error)) },
      { status: 200 }
    );
  }
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON with a question field" },
      { status: 400 }
    );
  }

  try {
    const question = (body?.question || body?.message) as string | undefined;
    const model = (body?.model as string | undefined) || 'openrouter/free';
    const sessionId =
      (body?.sessionId as string | undefined) ||
      request.headers.get('x-session-id') ||
      'default';
    const clientHistory = Array.isArray(body?.history) ? body.history : [];

    if (!question || !question.trim()) {
      return NextResponse.json(
        { error: "Question/Message is required" },
        { status: 400 }
      );
    }

    // --- Optional credit enforcement (off by default: PAYWALL_ENABLED). ---
    // The QA header x-qa-paywall: 1 forces it on for a single request.
    const paywall = isPaywallEnabled(request);
    const session = paywall ? getSessionUser(request) : null;
    let required = 0;
    let balanceAfter = 0;
    let charged = 0;
    if (paywall) {
      if (!session) {
        return NextResponse.json(
          { error: 'Sign in required', code: 'AUTH_REQUIRED' },
          { status: 401 }
        );
      }
      required = estimateChatCost(question, body?.searchHeavy === true);
      const balance = getBalance(session.id);
      if (balance < required) {
        return NextResponse.json(
          { error: 'Insufficient credits', code: 'INSUFFICIENT_CREDITS', balance, required },
          { status: 402 }
        );
      }
    }

    // Pass request to the Master Supervisor Multi-Agent Orchestrator
    const dbHistory = await getChatHistory(sessionId);
    const combinedHistory = clientHistory.length > 0 ? clientHistory : dbHistory;
    const { response, sources, model: modelUsed, webSources } = await getAnswer(question, model, combinedHistory, sessionId);

    // Charge only AFTER a successful answer, so a failed 502/500 costs nothing.
    if (paywall && session) {
      const result = chargeCredits(session.id, required, 'charge:chat');
      if (!result.ok) {
        // Defensive: a concurrent request spent the balance between pre-check
        // and charge. Deliver the answer anyway, but surface the shortfall.
        balanceAfter = result.balance;
        return NextResponse.json({
          response, sources, model: modelUsed, rag_used: !!sources?.length,
          webSources: webSources || [],
          balance: balanceAfter, charged: 0, creditError: 'Insufficient credits',
        });
      }
      balanceAfter = result.balance;
      charged = required;
    }

    return NextResponse.json({
      response, sources, model: modelUsed, rag_used: !!sources?.length,
      webSources: webSources || [],
      ...(paywall ? { balance: balanceAfter, charged } : {}),
    });
  } catch (error) {
    console.error('Error in chat API route:', error);
    if (error instanceof AIProviderError) {
      return NextResponse.json(
        { error: `AI tutor unavailable: ${error.message}`, code: 'AI_UNAVAILABLE' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: "Failed to process your question: " + (error instanceof Error ? error.message : String(error)) },
      { status: 500 }
    );
  }
}

export const dynamic = 'force-dynamic';
export const maxDuration = 180;
