import { AgentRegistry } from './registry';
import { SessionMemoryManager } from './memory';
import { MultiTierModelGateway, ChatMessage } from './gateway';
import { AgentContext, Source, WebSource, WorkerResult } from './types';
import { ExamIntelWorker } from '../workers/examIntelWorker';
import { KnowledgeRAGWorker } from '../workers/knowledgeRAGWorker';
import { QuizGeneratorWorker } from '../workers/quizGeneratorWorker';
import { WebResearchWorker } from '../workers/webResearchWorker';
import { UnifiedSearchAdapter } from '../search/unifiedSearch';
import { shouldSearchWeb, WEB_SEARCH_SYSTEM_RULE } from '../search/needSearch';

/** Keep at most 3 source chips: only ones the answer actually cites, else the
 *  highest-ranked relevant results. Avoids showing sources that were fetched
 *  but never used, and hides irrelevant tail results from the student. */
function selectShownSources(answer: string, sources: WebSource[]): WebSource[] {
  if (sources.length === 0) return sources;
  const text = (answer || '').toLowerCase();
  const used = sources.filter((s) => {
    const url = (s.url || '').toLowerCase();
    let domain = '';
    try { domain = new URL(s.url).hostname.replace(/^www\./, '').toLowerCase(); } catch { /* ignore */ }
    const title = (s.title || '').toLowerCase();
    const head = title.split(/[\s—|,-]+/).filter(Boolean).slice(0, 5).join(' ');
    // News titles carry the publisher after an em dash ("... — NDTV"); an
    // answer may cite the publisher by name instead of the URL or title.
    const publisher = title.split('—').pop()?.trim() || '';
    return (url.length > 12 && text.includes(url)) ||
      (domain.length > 4 && text.includes(domain)) ||
      (title.length > 12 && text.includes(title.slice(0, 40))) ||
      (head.length > 12 && text.includes(head)) ||
      (publisher.length > 3 && text.includes(publisher));
  });
  return (used.length ? used : sources).slice(0, 3);
}

export class MasterSupervisorOrchestrator {
  private static instance: MasterSupervisorOrchestrator;
  private registry: AgentRegistry;
  private memory: SessionMemoryManager;
  private gateway: MultiTierModelGateway;
  private isInitialized = false;

  private constructor() {
    this.registry = AgentRegistry.getInstance();
    this.memory = SessionMemoryManager.getInstance();
    this.gateway = MultiTierModelGateway.getInstance();
    this.initializeRegistry();
  }

  public static getInstance(): MasterSupervisorOrchestrator {
    if (!MasterSupervisorOrchestrator.instance) {
      MasterSupervisorOrchestrator.instance = new MasterSupervisorOrchestrator();
    }
    return MasterSupervisorOrchestrator.instance;
  }

  private initializeRegistry(): void {
    if (this.isInitialized) return;
    this.registry.register(new ExamIntelWorker());
    this.registry.register(new KnowledgeRAGWorker());
    this.registry.register(new QuizGeneratorWorker());
    this.registry.register(new WebResearchWorker());
    this.isInitialized = true;
  }

  /**
   * Main Conversational Master Agent Pipeline:
   * 1. Load multi-turn conversation memory (merging client state if provided)
   * 2. Dynamically execute factual tools when specific data or exam details are requested
   * 3. Let Master LLM speak naturally like an expert human tutor with continuous context
   * 4. Save turn to memory
   */
  async process(
    userPrompt: string,
    sessionId: string = 'default',
    preferredModel: string = 'openrouter/free',
    clientProvidedHistory: Array<{ role: string; content: string }> = []
  ): Promise<{ response: string; sources: Source[]; model: string; webSources: WebSource[] }> {
    const cleanPrompt = userPrompt.trim();

    // 1. Load multi-turn conversation history (last 12 turns for continuous context)
    const context = await this.memory.getContext(sessionId, 12, clientProvidedHistory);
    const history = context.history || [];

    // 2b. Current/official information -> real web search BEFORE answering.
    // Stable concept questions skip this entirely (see needSearch.ts).
    const decision = shouldSearchWeb(cleanPrompt);

    // 2. Identify if factual tools should be queried. When the web is being
    // searched, skip the exam-intel worker: its model-generated "notes" are
    // undated projections and must not supply dates for current-info answers.
    const { workerResults, sources } = await this.executeToolsIfNeeded(cleanPrompt, context, decision.shouldSearch);

    let webSources: WebSource[] = [];
    let webText = '';
    if (decision.shouldSearch) {
      try {
        const searchRes = await UnifiedSearchAdapter.getInstance().search(cleanPrompt, { maxResults: 5 });
        webText = searchRes.text;
        webSources = searchRes.results
          .filter(r => /^https?:\/\//.test(r.url))
          .map(r => ({ title: r.title, url: r.url, snippet: r.snippet, provider: r.provider, content: r.content, publishedDate: r.publishedDate }));
      } catch (error) {
        console.warn('[supervisor] web search failed:', error instanceof Error ? error.message : error);
      }
    }

    // 3. Build Natural Conversational Messages
    const systemPrompt = this.buildMasterSystemPrompt(workerResults, webSources, webText);
    
    // Check if the user is asking to solve a preceding problem in this session
    const isSolvingPrecedingProblem = /\b(this problem|solve this|the above|this question|the answer|solve it|show solution|shortcut formula)\b/i.test(cleanPrompt);
    let effectiveUserPrompt = cleanPrompt;

    if (isSolvingPrecedingProblem) {
      const lastAssistantMsg = history.filter(h => h.role === 'assistant').pop()?.content || '';
      if (lastAssistantMsg) {
        effectiveUserPrompt = `[CONTEXT: The student wants you to solve the practice problem from your previous response]\nPreceding message containing problem:\n"""\n${lastAssistantMsg}\n"""\nStudent instruction: "${cleanPrompt}"\nPlease provide the complete step-by-step mathematical derivation and shortcut solution with LaTeX formulas.`;
      }
    }

    const messages: ChatMessage[] = [
      ...history.map(h => ({ role: h.role as 'user' | 'assistant', content: h.content })),
      { role: 'user', content: effectiveUserPrompt }
    ];

    // 4. Generate Master LLM Conversational Response
    // Throws AIProviderError on failure — the API route shows a clear error.
    // There is deliberately no canned fallback answer here.
    const modelResult = await this.gateway.executeChat(messages, systemPrompt, preferredModel);
    const finalResponse = modelResult.text;

    // Only display sources the answer relied on (max 3), never the whole fetch list.
    webSources = selectShownSources(finalResponse, webSources);

    // 5. Append Turn to Session Memory (save original cleanPrompt for human readability)
    await this.memory.appendTurn(sessionId, 'user', cleanPrompt);
    await this.memory.appendTurn(sessionId, 'assistant', finalResponse, sources);

    return {
      response: finalResponse,
      sources,
      model: modelResult.provider,
      webSources
    };
  }

  /**
   * Intelligently queries factual tools when specific knowledge or exam details are needed
   */
  private async executeToolsIfNeeded(
    query: string,
    context: AgentContext,
    webSearchUsed = false
  ): Promise<{ workerResults: WorkerResult[]; sources: Source[] }> {
    const workerPromises: Promise<WorkerResult>[] = [];
    const aggregatedSources: Source[] = [];

    const isSolvingPrecedingProblem = /\b(this problem|solve this|the above|this question|the answer|solve it|show solution|shortcut formula)\b/i.test(query);

    // 1. Exam query? Decide from the CURRENT query only. Previously the whole
    // conversation history (including assistant rambling that happened to
    // mention "paper"/"pattern"/"marks") was scanned, so almost every later
    // question spuriously triggered the exam worker and gained a bogus
    // "Exam pattern..." citation. A follow-up like "What about negative
    // marking?" is still covered: detail word in the query + exam name in
    // the last USER turn.
    const examRe = /\b(exam|notification|admit card|dates|schedule|when is|cutoff|vacancy|vacancies|eligibility|apply|calendar|sbi|ibps|ssc|rrb|upsc|cgl|chsl|cpo|mts|steno|ntpc|alp|controller|technician|loco pilot|group d|je|po|clerk|ias|marks|mark allocation|marking scheme|negative marking|tier|prelims|mains|cbt|cbat|sectional|weightage|duration|pattern|syllabus|age limit|attempts|optional|interview|paper|neet|jee|gate|net)\b/i;
    const examDetailRe = /\b(exam|notification|admit card|dates|schedule|cutoff|vacancy|eligibility|marks|mark allocation|marking scheme|negative marking|tier|prelims|mains|cbt|weightage|duration|pattern|syllabus|age limit|attempts|optional|interview|paper|sectional|calendar)\b/i;
    const examNameRe = /\b(sbi|ibps|ssc|rrb|upsc|cgl|chsl|cpo|mts|steno|ntpc|alp|controller|technician|loco pilot|group d|clerk|ias|neet|jee|gate|net)\b/i;
    const lastUserText = [...(context.history || [])].reverse().find(h => h.role === 'user')?.content || '';
    const isExamQuery = examRe.test(query) || (examDetailRe.test(query) && examNameRe.test(lastUserText));
    
    if (isExamQuery && !isSolvingPrecedingProblem && !webSearchUsed) {
      const examWorker = this.registry.getAgent('exam_intel');
      if (examWorker) {
        workerPromises.push(examWorker.execute({
          sessionId: context.sessionId,
          instruction: query,
          inputData: { query },
          context
        }));
      }
    }

    // 2. Check if query is asking for subject concepts, formulas, or derivations (unless referring to solving a preceding problem)
    if (!isSolvingPrecedingProblem && /\b(formula|explain|concept|rule|rules|derive|derivation|theorem|definition|how to solve|difference between|interest|percentage|ratio|algebra|geometry|trigonometry|set theory|venn diagram|syllogism|puzzle|blood relation|grammar|idiom|speed|distance|work|profit|loss|physics|chemistry|biology)\b/i.test(query.toLowerCase())) {
      const ragWorker = this.registry.getAgent('knowledge_rag');
      if (ragWorker) {
        workerPromises.push(ragWorker.execute({
          sessionId: context.sessionId,
          instruction: query,
          inputData: { query },
          context
        }));
      }
    }

    // 3. Check if query asks for practice questions / quiz (unless referring to solving a preceding problem)
    if (!isSolvingPrecedingProblem && /\b(quiz|practice|mcq|mcqs|test me|questions|mock|generate problem|give me a problem)\b/i.test(query.toLowerCase())) {
      const quizWorker = this.registry.getAgent('quiz_generator');
      if (quizWorker) {
        workerPromises.push(quizWorker.execute({
          sessionId: context.sessionId,
          instruction: query,
          inputData: { query },
          context
        }));
      }
    }

    // If tools were matched, execute in parallel
    if (workerPromises.length > 0) {
      const settled = await Promise.allSettled(workerPromises);
      const results: WorkerResult[] = [];
      settled.forEach(r => {
        if (r.status === 'fulfilled' && r.value.success) {
          results.push(r.value);
          // Only real chapter/web citations may be shown as "Cited chapters".
          // The exam-intel worker's output is LLM context, not a chapter —
          // aggregating it produced the bogus "Exam pattern..." chip on
          // unrelated questions (roses / Governor-General / follow-ups).
          if (r.value.workerId !== 'exam_intel' && r.value.sources) aggregatedSources.push(...r.value.sources);
        }
      });

      // Deduplicate sources
      const seen = new Set<string>();
      const dedupedSources = aggregatedSources.filter(s => {
        if (seen.has(s.path)) return false;
        seen.add(s.path);
        return true;
      });

      return { workerResults: results, sources: dedupedSources };
    }

    return { workerResults: [], sources: [] };
  }

  /**
   * System Prompt instructing the Master Agent to be a natural, human-like mentor
   */
  private buildMasterSystemPrompt(
    workerResults: WorkerResult[],
    webSources: WebSource[] = [],
    webText = ''
  ): string {
    let verifiedDataBlock = '';
    let activeExamContext = '';

    if (workerResults.length > 0) {
      const examResult = workerResults.find(r => r.workerId === 'exam_intel');
      const examTitle = examResult?.data?.examTitle;
      if (typeof examTitle === 'string' && examTitle) {
        activeExamContext = `\nCRITICAL CONTEXT: The user is asking about "${examTitle}". Answer specifically for this exam using the verified figures provided below. DO NOT ask which exam they are referring to.\n`;
      }

      verifiedDataBlock = `\n=== RETRIEVED STUDY DATA (textbook excerpts + model exam notes) ===\n${workerResults.map(r => `[Tool: ${r.workerId}]\n${JSON.stringify(r.data, null, 2)}`).join('\n\n')}\n`;
    }

    const webBlock = webSources.length
      ? `\n=== LIVE WEB SEARCH RESULTS (use ONLY these for current information) ===\n${webText || webSources.map(s => `• ${s.title}\nURL: ${s.url}\nSnippet: ${s.snippet}`).join('\n\n')}\nIMPORTANT: these results are the ONLY permitted source of dates/notifications. Do not supply dates from memory, textbook notes, estimated patterns or projections; if none are present in the results, say so and link the official site.\nWhen results disagree, prefer the most recently published one (check each "published" date) — e.g. if a later report says a result was DECLARED, do not repeat an older "expected soon" report.\nAdd NO post name, website, exam date, fee, marks, or figure that is not literally present in these results; if a detail is missing, omit it rather than filling it in from memory. Name the source and the date of that information for every current fact.\n`
      : '';

    const today = new Date().toISOString().slice(0, 10);
    return `You are Abhyas AI, an intelligent, empathetic, and highly knowledgeable personal study and competitive exam tutor.
CURRENT REAL-WORLD DATE: ${today}${activeExamContext}

=== STRICT CONVERSATIONAL GUIDELINES ===
1. Speak naturally, warmly, and like an expert human mentor. Maintain seamless conversational continuity across long multi-turn chats.
2. CONTINUOUS CONTEXT RETENTION:
   - When a student asks a follow-up question (e.g. "What about optional papers?", "How is the interview evaluated?", "What is the age limit and attempts?", "What is the negative marking?", "What is the mark allocation?"), DO NOT ask "Which exam are you targeting?".
   - If verified factual data for an exam is present in the VERIFIED FACTUAL EXAM & KNOWLEDGE DATA block below, you MUST use that data directly and answer the user's question for that exam immediately.
   - If the student explicitly switches topics (e.g. "Now let's switch to SSC CGL"), immediately switch and answer for the new topic.
3. STEP-BY-STEP PROBLEM SOLVER:
   - When a student asks to solve a problem, provide the complete step-by-step mathematical derivation and the speed shortcut using LaTeX formatting \\(...\\) and \\[...\\].
4. MARK ALLOCATION & EXAM PATTERNS:
   - Provide structured markdown tables for mark allocation (Questions, Marks, Time, Negative Marking, Qualifying vs Merit status).
5. EXPLORATORY TOPICS:
   - When a student mentions a single topic or broad exam name (e.g. "RRB Section Controller", "RRB ALP", "SBI PO", "Trigonometry"), give a concise 2-3 sentence overview of that specific role/topic and warmly invite them to choose how they'd like to proceed.
6. Use LaTeX for math: \\(...\\) for inline and \\[...\\] for display formulas.
7. Incorporate verified tool data below whenever provided.
8. NEVER CROSS-PROMOTE OR PIVOT TO UNRELATED EXAMS:
   - Stay 100% laser-focused on the exact post and exam the student mentioned. If a student asks about RRB Section Controller, do NOT suggest pivoting to RRB ALP or other unrelated exams. Answer ONLY and directly for what the student asked.
${WEB_SEARCH_SYSTEM_RULE}${verifiedDataBlock}${webBlock}`;
  }
}
