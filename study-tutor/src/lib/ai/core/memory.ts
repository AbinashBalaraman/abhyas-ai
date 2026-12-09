import { conversationHistory } from './conversation';
import { getChatHistory, saveChatMessage } from '../../db';
import { AgentContext, OrchestratorState, Source } from './types';

export interface MemoryTurn {
  role: 'user' | 'assistant';
  content: string;
  sources?: Source[];
}

export class SessionMemoryManager {
  private static instance: SessionMemoryManager;
  
  // In-memory fast store for multi-turn serverless & local continuity
  private sessionTurns = new Map<string, MemoryTurn[]>();

  private memoryCache = new Map<string, {
    preferences: Record<string, any>;
    lastCheckpoint?: OrchestratorState;
    updatedAt: number;
  }>();

  private constructor() {}

  public static getInstance(): SessionMemoryManager {
    if (!SessionMemoryManager.instance) {
      SessionMemoryManager.instance = new SessionMemoryManager();
    }
    return SessionMemoryManager.instance;
  }

  async transcript(sessionId: string): Promise<MemoryTurn[]> {
    const persisted = await getChatHistory(sessionId);
    // A configured DB is the durable record. The in-process fallback is best effort.
    if (persisted.length) return persisted.map(m => ({
      role: m.role === 'user' ? 'user' : 'assistant', content: m.content, sources: m.sources
    }));
    return this.sessionTurns.get(sessionId) || [];
  }

  private remember(id: string, turns: MemoryTurn[]) {
    // Bound fallback storage on long-lived instances as well as per session.
    this.sessionTurns.delete(id);
    this.sessionTurns.set(id, turns.slice(-30));
    if (this.sessionTurns.size > 100) {
      const oldest = this.sessionTurns.keys().next().value;
      if (oldest !== undefined) this.sessionTurns.delete(oldest);
    }
  }

  // 1. Short-Term Conversational Memory (Rolling Context Window)
  async getContext(
    sessionId: string,
    windowSize: number = 12,
    clientProvidedHistory: Array<{ role: string; content: string }> = []
  ): Promise<AgentContext> {
    try {
      // The browser sends the visible transcript. Prefer that branch over a possibly
      // stale process cache even if it has the same number of turns.
      let turns: MemoryTurn[] = this.sessionTurns.get(sessionId) || [];
      if (clientProvidedHistory.length) {
        turns = conversationHistory(clientProvidedHistory);
        if (!this.sessionTurns.has(sessionId)) this.remember(sessionId, turns);
      } else if (!turns.length) {
        turns = conversationHistory(await getChatHistory(sessionId));
        if (turns.length) this.remember(sessionId, turns);
      }

      const recentHistory = turns.slice(-windowSize);
      const cached = this.memoryCache.get(sessionId);

      return {
        sessionId,
        history: recentHistory,
        userProfile: cached?.preferences || {},
        metadata: {
          totalTurns: turns.length,
          updatedAt: Date.now()
        }
      };
    } catch (error) {
      return {
        sessionId,
        history: [],
        userProfile: {},
      };
    }
  }

  // 2. Append Turn to In-Memory Store and Persistent Database
  async appendTurn(
    sessionId: string,
    role: 'user' | 'ai' | 'assistant',
    content: string,
    sources: Source[] = []
  ): Promise<void> {
    const normRole: 'user' | 'assistant' = role === 'user' ? 'user' : 'assistant';
    
    // 1. Instant in-memory append (guarantees fast context retention)
    const existing = this.sessionTurns.get(sessionId) || [];
    existing.push({ role: normRole, content, sources });
    this.remember(sessionId, existing);

    // 2. Async persistent database write
    try {
      await saveChatMessage(normRole === 'assistant' ? 'ai' : 'user', content, sources, sessionId);
    } catch (e: any) {
      // Database optional
    }
  }

  // 3. Long-Term Preferences & Learned Entities Store
  setPreference(sessionId: string, key: string, value: any): void {
    const existing = this.memoryCache.get(sessionId) || { preferences: {}, updatedAt: Date.now() };
    existing.preferences[key] = value;
    existing.updatedAt = Date.now();
    this.memoryCache.set(sessionId, existing);
  }

  getPreference<T = any>(sessionId: string, key: string, defaultValue?: T): T | undefined {
    const existing = this.memoryCache.get(sessionId);
    return (existing?.preferences[key] as T) ?? defaultValue;
  }

  // 4. Working Memory State Checkpoints
  saveCheckpoint(sessionId: string, state: OrchestratorState): void {
    const existing = this.memoryCache.get(sessionId) || { preferences: {}, updatedAt: Date.now() };
    existing.lastCheckpoint = state;
    existing.updatedAt = Date.now();
    this.memoryCache.set(sessionId, existing);
  }

  getCheckpoint(sessionId: string): OrchestratorState | undefined {
    return this.memoryCache.get(sessionId)?.lastCheckpoint;
  }
}
