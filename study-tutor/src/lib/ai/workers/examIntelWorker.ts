import { AgentExecutionParams, DomainAgentPlugin, WorkerResult } from '../core/types';
import { callOpenRouter } from '../openrouter';

export class ExamIntelWorker implements DomainAgentPlugin {
  public readonly key = 'exam_intel';
  public readonly name = 'Exam Intelligence Specialist';
  public readonly description = 'Retrieves exam patterns, mark allocations, and syllabus details for competitive examinations via the OpenRouter model (general knowledge, no live web fetch).';
  public readonly domainCategory = 'EXAM_INTEL';

  async execute(params: AgentExecutionParams): Promise<WorkerResult> {
    const { instruction, context } = params;

    // Resolve active topic/exam across multi-turn context (most recent turns + current query)
    const historyTurns = (context?.history || []).slice(-4).map(h => h.content);
    const combinedContext = [...historyTurns, instruction].join(' ');

    let extractedData = '';

    try {
      const result = await callOpenRouter(
        [
          {
            role: 'user',
            content: `Provide the exact mark allocation, exam pattern, stages, and selection criteria for:\nUser Context: ${combinedContext}\nCurrent Instruction: ${instruction}`,
          },
        ],
        {
          model: 'openrouter/free',
          system:
            'You are an expert Competitive Examination Intelligence Specialist. Extract the factual, accurate examination blueprint, stage-by-stage mark allocation, question counts, duration, negative marking, qualifying cutoffs, and selection criteria for the specific exam or post requested. Output clean, structured factual details with exact figures and section breakdowns. Do not use generic filler or greetings.',
          temperature: 0.1,
          maxTokens: 1500,
          timeoutMs: 30_000,
        }
      );
      extractedData = result.text;
    } catch (e) {
      // No data: report failure so the supervisor skips this worker.
      // The final gateway call will surface a clear error if the provider is down.
      return {
        success: false,
        workerId: this.key,
        data: {},
        sources: [],
        error: e instanceof Error ? e.message : 'Exam intel lookup failed',
      };
    }

    if (!extractedData) {
      return {
        success: false,
        workerId: this.key,
        data: {},
        sources: [],
        error: 'Exam intel lookup returned no data',
      };
    }

    return {
      success: true,
      workerId: this.key,
      data: {
        examQuery: instruction,
        activeContext: combinedContext,
        examIntelligence: extractedData,
      },
      sources: [{
        title: `Exam pattern answered by AI model (not a live web fetch)`,
        subject: `Exam Blueprint & Mark Allocation (${instruction})`,
        path: ''
      }]
    };
  }
}
