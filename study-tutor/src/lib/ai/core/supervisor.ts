import { AgentRegistry } from './registry';
import { SessionMemoryManager } from './memory';
import { MultiTierModelGateway, ChatMessage } from './gateway';
import { AgentContext, NormalizedSearchResult, Source, WebSource, WorkerResult } from './types';
import { ExamIntelWorker } from '../workers/examIntelWorker';
import { KnowledgeRAGWorker } from '../workers/knowledgeRAGWorker';
import { QuizGeneratorWorker } from '../workers/quizGeneratorWorker';
import { WebResearchWorker } from '../workers/webResearchWorker';
import { UnifiedSearchAdapter } from '../search/unifiedSearch';
import { shouldSearchWeb, WEB_SEARCH_SYSTEM_RULE } from '../search/needSearch';
import { resolveFollowUpQuestion } from '../search/resolveQuery';
import { detectExamComparison, ExamComparison, resultMatchesSubject } from '../search/examComparison';
import { guardStatusClaims, buildSearchReturnedNothingFreshAnswer } from '../search/statusGuard';

/** Newest-first ordering key for a search result (RSS pubDate / ISO date). */
function publishedTime(s: WebSource): number {
  const t = Date.parse(s.publishedDate || '');
  return Number.isFinite(t) ? t : 0;
}

function publisherOf(s: WebSource): string {
  try { return new URL(s.url).hostname.replace(/^www\./, ''); } catch { return s.provider || 'source'; }
}

/** For a comparison, prefer pages that actually discuss the shared field
 *  (syllabus / exam pattern) over dated news about some other exam stage. */
function aspectRelevance(r: NormalizedSearchResult, aspect: string): number {
  const hay = `${r.title || ''} ${r.snippet || ''} ${r.content || ''}`.toLowerCase();
  let score = 0;
  if (/syllabus/.test(aspect) && /\bsyllabus\b/.test(hay)) score += 5;
  if (/pattern/.test(aspect) && /\b(?:exam\s+pattern|pattern|question\s+paper)\b/.test(hay)) score += 5;
  if (/\bofficial\b|\bgov\.in\b|\bac\.in\b/.test(hay)) score += 1;
  return score;
}

/** The exact block the model sees: numbered, dated, newest-first, with the
 *  key text from each result. The UI chips reuse the same [n] numbers. */
function buildNumberedWebList(sources: WebSource[]): string {
  return sources.map((s) => {
    const date = s.publishedDate?.trim() || 'publication date not stated';
    const key = (s.content || s.snippet || '').slice(0, 1200);
    const exam = s.examLabel ? `Exam: ${s.examLabel}\n` : '';
    return `[${s.citation}] ${s.title}\n${exam}Publisher: ${publisherOf(s)}\nPublished: ${date}\nURL: ${s.url}\nKey text: ${key || '(no text available)'}`;
  }).join('\n\n');
}

/** Show at most 3 chips: prefer the numbered items the answer actually cited
 *  so every [n] in the answer is matchable on screen. Fall back to text
 *  matching for models that ignore the numbering. Citation numbers are kept. */
function selectShownSources(answer: string, sources: WebSource[], comparisonLabels: string[] = []): WebSource[] {
  if (sources.length === 0) return sources;
  const cited = new Set([...answer.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));
  const byNumber = sources.filter((s) => typeof s.citation === 'number' && cited.has(s.citation));

  let candidates: WebSource[];
  if (byNumber.length) {
    candidates = byNumber;
  } else {
    const text = (answer || '').toLowerCase();
    const used = sources.filter((s) => {
      const url = (s.url || '').toLowerCase();
      let domain = '';
      try { domain = new URL(s.url).hostname.replace(/^www\./, '').toLowerCase(); } catch { /* ignore */ }
      const title = (s.title || '').toLowerCase();
      const head = title.split(/[\s—|,-]+/).filter(Boolean).slice(0, 5).join(' ');
      const publisher = title.split('—').pop()?.trim() || '';
      return (url.length > 12 && text.includes(url)) ||
        (domain.length > 4 && text.includes(domain)) ||
        (title.length > 12 && text.includes(title.slice(0, 40))) ||
        (head.length > 12 && text.includes(head)) ||
        (publisher.length > 3 && text.includes(publisher));
    });
    candidates = used.length ? used : sources;
  }

  // A comparison answer must show sources for BOTH exams, even if the model
  // cited only one side. The UI shows up to three chips.
  if (comparisonLabels.length > 1) {
    const picked: WebSource[] = [];
    for (const label of comparisonLabels) {
      const match = candidates.find(s => s.examLabel === label) || sources.find(s => s.examLabel === label);
      if (match && !picked.includes(match)) picked.push(match);
    }
    for (const s of candidates) {
      if (picked.length >= 3) break;
      if (!picked.includes(s)) picked.push(s);
    }
    return picked.slice(0, 3);
  }
  return candidates.slice(0, 3);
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

    // Resolve follow-ups (e.g. "and its syllabus") so search and tools keep the topic.
    const resolvedQuery = resolveFollowUpQuestion(cleanPrompt, history);
    const queryForSearch = resolvedQuery.resolved;

    // A comparison names two exams: each needs its own search, otherwise the
    // single query string lets one exam dominate the fetched results.
    const comparison = detectExamComparison(queryForSearch);

    // 2b. Current/official information -> real web search BEFORE answering.
    // Stable concept questions skip this entirely (see needSearch.ts).
    const decision = shouldSearchWeb(queryForSearch);

    // 2. Identify if factual tools should be queried. When the web is being
    // searched, skip the exam-intel worker: its model-generated "notes" are
    // undated projections and must not supply dates for current-info answers.
    const { workerResults, sources } = await this.executeToolsIfNeeded(queryForSearch, context, decision.shouldSearch);

    let webSources: WebSource[] = [];
    let webText = '';
    let searchFailed = false;
    const examsWithoutSources: string[] = [];
    if (decision.shouldSearch) {
      if (comparison) {
        // Search each exam separately and interleave balanced, labelled results
        // into ONE numbered list the model and the UI chips share.
        const perExam = await Promise.all(comparison.subjects.map(async (subject) => {
          try {
            const res = await UnifiedSearchAdapter.getInstance().search(
              `${subject.label} ${comparison.aspect}`, { maxResults: 10 }
            );
            return { subject, results: res.results };
          } catch (error) {
            examsWithoutSources.push(subject.label);
            console.warn(`[supervisor] web search failed for ${subject.label}:`, error instanceof Error ? error.message : error);
            return { subject, results: [] };
          }
        }));
        const combined: WebSource[] = [];
        for (const { subject, results } of perExam) {
          const forExam = results
            .filter(r => /^https?:\/\//.test(r.url) && resultMatchesSubject(r, subject))
            .sort((a, b) =>
              (aspectRelevance(b, comparison.aspect) - aspectRelevance(a, comparison.aspect)) ||
              publishedTime(b) - publishedTime(a))
            .slice(0, 2)
            .map(r => ({
              title: r.title, url: r.url, snippet: r.snippet, provider: r.provider,
              content: r.content, publishedDate: r.publishedDate, examLabel: subject.label
            }));
          combined.push(...forExam);
        }
        webSources = combined.slice(0, 6).map((s, i) => ({ ...s, citation: i + 1 }));
        webText = buildNumberedWebList(webSources);
        for (const subject of comparison.subjects) {
          if (!webSources.some(s => s.examLabel === subject.label) && !examsWithoutSources.includes(subject.label)) {
            examsWithoutSources.push(subject.label);
          }
        }
      } else {
        try {
          const searchRes = await UnifiedSearchAdapter.getInstance().search(queryForSearch, { maxResults: 5 });
          // One canonical, newest-first numbered list drives BOTH the model
          // prompt and the UI chips, so a cited [n] always matches a chip.
          webSources = searchRes.results
            .filter(r => /^https?:\/\//.test(r.url))
            .map(r => ({ title: r.title, url: r.url, snippet: r.snippet, provider: r.provider, content: r.content, publishedDate: r.publishedDate }))
            .sort((a, b) => publishedTime(b) - publishedTime(a))
            .slice(0, 3)
            .map((s, i) => ({ ...s, citation: i + 1 }));
          webText = buildNumberedWebList(webSources);
        } catch (error) {
          searchFailed = true;
          console.warn('[supervisor] web search failed:', error instanceof Error ? error.message : error);
        }
      }
    }

    // 3. Build Natural Conversational Messages
    const systemPrompt = this.buildMasterSystemPrompt(workerResults, webSources, webText, resolvedQuery, comparison, examsWithoutSources);

    // Check if the user is asking to solve a preceding problem in this session
    const isSolvingPrecedingProblem = /\b(this problem|solve this|the above|this question|the answer|solve it|show solution|shortcut formula)\b/i.test(cleanPrompt);
    let effectiveUserPrompt = resolvedQuery.inherited ? queryForSearch : cleanPrompt;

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

    // Never let the model upgrade an "expected" status into a "declared" one:
    // a status verb survives only if the cited source itself confirms it.
    let finalResponse = guardStatusClaims(modelResult.text, webSources);

    // A current-information answer must never paper over a failed or empty
    // search, and must always say when the information was checked. For a
    // comparison, a half with no sources is stated explicitly, never dropped.
    if (decision.shouldSearch) {
      if (searchFailed || webSources.length === 0) {
        finalResponse = buildSearchReturnedNothingFreshAnswer();
      } else {
        if (comparison && examsWithoutSources.length) {
          const covered = comparison.subjects
            .filter(s => !examsWithoutSources.includes(s.label))
            .map(s => s.label);
          const note = covered.length
            ? `_Verification note: the ${covered.join(' and ')} half is from current sources; the ${examsWithoutSources.join(' and ')} half is from general knowledge, so confirm it on that exam's official website before relying on it._`
            : `_Verification note: current search did not return usable sources for ${examsWithoutSources.join(' and ')}, so both halves are from general knowledge — confirm details on each exam's official website._`;
          finalResponse += `\n\n${note}`;
        }
        if (!/as of|checked on|updated on|information (?:is )?from|ke hisaab se/i.test(finalResponse)) {
          const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
          finalResponse = `${finalResponse}\n\n_Information checked on ${today}._`;
        }
      }
    }

    // Only display sources the answer relied on (max 3), never the whole fetch list.
    // Comparison answers keep at least one chip per exam so both halves are cited.
    webSources = selectShownSources(
      finalResponse, webSources, comparison ? comparison.subjects.map(s => s.label) : []
    );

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
    webText = '',
    resolvedQuery?: { resolved: string; topic: string | null; inherited: boolean },
    comparison?: ExamComparison | null,
    examsWithoutSources: string[] = []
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
      ? `\n=== LIVE WEB SEARCH RESULTS (numbered, newest first — cite as [n]) ===\n${webText || buildNumberedWebList(webSources)}\nThese numbered items are the ONLY permitted source of dates, notifications and figures. Cite every current fact as [n] using the numbers above. When items disagree, lead with the newest dated item and name the disagreement in ONE line. Never cite a publisher, website, date or figure that is not in this list; omit missing details instead of filling them from memory.\n`
      : '';

    const inheritedBlock = resolvedQuery?.inherited && resolvedQuery.topic
      ? `\nINHERITED TOPIC (follow-up): The student's latest message refers to "${resolvedQuery.topic}". Interpret short follow-ups (e.g. "and its syllabus") in that context and answer for that topic.\n`
      : '';

    const comparisonBlock = comparison
      ? `\nCOMPARISON QUESTION — COVER BOTH EXAMS: The student explicitly asked to compare ${comparison.subjects.map(s => s.label).join(' and ')} (field: ${comparison.aspect}). Answer with a side-by-side section or a markdown table using the SAME comparable fields for EACH exam. Never answer only the first exam and never merge the two into one generic answer. Attribution rule: a numbered source labelled "Exam: X" may only be cited for X — never attach one exam's citation to the other exam's facts.
   - The numbered sources are supplementary, not a gate. Search results are usually news about a different stage (notification, admit card, result), so do NOT refuse the comparison, and do NOT say the syllabus/pattern is unavailable, merely because no source spells it out.
   - CITED EXAMS: if a numbered source covers an exam, that exam's column MUST be filled from that source and cited with [n]. A column that cites a source must NOT contain "(general knowledge — check the official notification)" or any similar disclaimer.
   - UNSOURCED EXAMS ONLY: the general-knowledge disclaimer is allowed ONLY for an exam with NO numbered source at all. Use at most ONE such disclaimer sentence in the entire answer, and never write a disclaimer that contradicts a [n] citation in the same answer (for example, never call an exam's details "general knowledge" in an answer that cites a source for that same exam).
   - Structural fields (${comparison.aspect}, stages, subjects, marks, eligibility, selection process) may be completed from established knowledge ONLY for an exam that has no numbered source; never use it to override or pad a column that has a matching source.
   - Reserve source-backed answers for volatile facts (dates, vacancies, cut-offs, results) and mark them with their [n] citation.\n`
      : '';

    // A comparison half without a usable web source is NOT a reason to give the
    // student half an answer: the same syllabus/pattern question asked on its own
    // is answered from established knowledge. Keep that ability, but confine the
    // general-knowledge disclaimer to that unsourced half only.
    const missingExamBlock = examsWithoutSources.length
      ? `\nUNSOURCED EXAM(S): no current web result covers ${examsWithoutSources.join(' and ')}. You may fill only those exam(s)' columns from your own established knowledge (exactly as you would if asked alone). Any general-knowledge disclaimer must apply ONLY to these unsourced exam(s), must appear at most ONCE in the whole answer, and must never appear on a column that cites a numbered source. Do not cite any numbered source for the unsourced exam(s) and do not copy facts across from another exam.\n`
      : '';

    const today = new Date().toISOString().slice(0, 10);
    return `You are Abhyas AI, an intelligent, empathetic, and highly knowledgeable personal study and competitive exam tutor.
CURRENT REAL-WORLD DATE: ${today}${activeExamContext}${inheritedBlock}${comparisonBlock}${missingExamBlock}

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
   - Exception: when the student explicitly asks to compare two named exams, both exams ARE the request — follow the COMPARISON QUESTION rule above and cover both side by side.
${WEB_SEARCH_SYSTEM_RULE}${verifiedDataBlock}${webBlock}`;
  }
}
