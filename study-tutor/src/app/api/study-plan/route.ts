import { NextResponse } from 'next/server';
import { callLLM } from '@/lib/ai/llm';
import { AIProviderError } from '@/lib/ai/openrouter';
import { getSessionUser } from '@/lib/auth/session';
import { getBalance, chargeCredits } from '@/lib/billing/credits';
import { isPaywallEnabled, CREDIT_COSTS } from '@/lib/billing/config';

export async function POST(request: Request) {
  try {
    const { examType, weakAreas, model = 'openrouter/free' } = await request.json();

    if (!examType) {
      return NextResponse.json(
        { error: "Exam type is required" },
        { status: 400 }
      );
    }

    // --- Optional credit enforcement (off by default: PAYWALL_ENABLED). ---
    const paywall = isPaywallEnabled(request);
    const session = paywall ? getSessionUser(request) : null;
    const required = CREDIT_COSTS.studyPlan;
    let balanceAfter = 0;
    let charged = 0;
    if (paywall) {
      if (!session) {
        return NextResponse.json(
          { error: 'Sign in required', code: 'AUTH_REQUIRED' },
          { status: 401 }
        );
      }
      const balance = getBalance(session.id);
      if (balance < required) {
        return NextResponse.json(
          { error: 'Insufficient credits', code: 'INSUFFICIENT_CREDITS', balance, required },
          { status: 402 }
        );
      }
    }

    const weakAreasClause = weakAreas
      ? `The student has identified these weak areas: ${weakAreas}. Focus more on these topics.\n\n`
      : '';

    const systemPrompt = `You are an expert academic advisor and study planner for Indian Competitive Exams (SSC, RRB, Banking, UPSC, etc.).
Your task is to create a detailed, highly structured, and realistic study plan based on the user's exam type and weak areas.
`;

    const userMessage = `Create a detailed study plan for a student preparing for ${examType} exam.

${weakAreasClause}
The plan must:
1. Cover all major subjects for the ${examType} exam (e.g. Quant, Reasoning, English, General Awareness/Science, Banking, or Computer as applicable).
2. Be structured in a weekly format (e.g. Week 1, Week 2, etc.) for a 4-week period.
3. Include recommended daily study hours (e.g., 4-6 hours) and how to distribute them.
4. Suggest specific topics to focus on each week (cross-reference standard syllabus modules).
5. Include revision slots and mock/practice test schedules.
6. Provide general advice on how to improve on the identified weak areas.

Format the plan in beautiful, clean markdown with clear headings, bold text, bullet points, and tables where appropriate. Do not use emojis anywhere in the plan.
`;

    // The auto router can spend its whole budget on reasoning and come back
    // empty after two minutes (measured). A concrete free model answers the same
    // prompt in seconds, so fall back to it rather than failing the planner.
    const FALLBACK_FREE_MODEL = 'dots-studio/dots-3-note-preview:free';
    let result;
    try {
      result = await callLLM(model, systemPrompt, userMessage);
      if (!result?.text || result.text.trim().length < 200) throw new Error('empty plan');
    } catch (primaryError) {
      if (model === FALLBACK_FREE_MODEL) throw primaryError;
      console.warn('[study-plan] primary model failed, retrying with fallback:', primaryError instanceof Error ? primaryError.message : primaryError);
      result = await callLLM(FALLBACK_FREE_MODEL, systemPrompt, userMessage);
    }
    const { text: plan, model: modelUsed } = result;

    // Charge only AFTER a successful plan (fallback included), so failures cost nothing.
    if (paywall && session) {
      const charge = chargeCredits(session.id, required, 'charge:study_plan');
      if (charge.ok) {
        balanceAfter = charge.balance;
        charged = required;
      }
    }

    return NextResponse.json({
      plan, model: modelUsed,
      ...(paywall ? { balance: balanceAfter, charged } : {}),
    });
  } catch (error) {
    console.error('Error in study plan API route:', error);
    if (error instanceof AIProviderError) {
      return NextResponse.json(
        { error: `AI study planner unavailable: ${error.message}`, code: 'AI_UNAVAILABLE' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: "Failed to generate study plan: " + (error instanceof Error ? error.message : String(error)) },
      { status: 500 }
    );
  }
}
export const dynamic = 'force-dynamic';
export const maxDuration = 180;
