export interface Source {
  title: string;
  subject: string;
  path: string;
}

export interface NormalizedSearchResult {
  title: string;
  url: string;
  snippet: string;
  content?: string;
  score?: number;
  publishedDate?: string;
  provider: string;
}

/** A web result passed back to the chat UI for display as a source link. */
export interface WebSource {
  title: string;
  url: string;
  snippet: string;
  provider: string;
  content?: string;
  publishedDate?: string;
  /** 1-based number shown to the model and on the UI chip ([1], [2], …). */
  citation?: number;
  /** Which exam a comparison source was fetched for (unset for single-exam answers). */
  examLabel?: string;
}

export interface AgentContext {
  sessionId: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  userProfile?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface WorkerResult<T = Record<string, unknown>> {
  success: boolean;
  workerId: string;
  data: T;
  sources: Source[];
  error?: string;
}

export interface AgentExecutionParams<TInput = Record<string, unknown>> {
  sessionId: string;
  instruction: string;
  inputData: TInput;
  context: AgentContext;
  signal?: AbortSignal;
}

export interface DomainAgentPlugin<TInput = Record<string, unknown>, TOutput = Record<string, unknown>> {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly domainCategory: string;
  
  // Pure execution logic (decided by the Master LLM)
  execute: (params: AgentExecutionParams<TInput>) => Promise<WorkerResult<TOutput>>;
}

export interface MasterPlanTask {
  subagent: string;
  instruction: string;
}

export interface MasterPlan {
  thought: string;
  action: 'direct_chat' | 'call_subagent' | 'parallel_call';
  tasks: MasterPlanTask[];
}

export interface OrchestratorState {
  sessionId: string;
  userPrompt: string;
  plan: MasterPlan;
  currentStep: 'PLANNING' | 'DISPATCHING' | 'SYNTHESIZING' | 'COMPLETE' | 'ERROR';
  executionHistory: Array<{
    step: string;
    timestamp: number;
    payload: unknown;
  }>;
  finalSynthesis?: string;
  sources: Source[];
  error?: string;
}
