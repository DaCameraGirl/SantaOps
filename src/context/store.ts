import type { AgentId, BackendStatus, ContextBackendMode, MemoryRecord, NewMemory, SearchResult } from "../core/types.js";

/** The single context interface every agent uses. Implemented by Meko (live) and a local dev adapter. */
export interface ContextStore {
  readonly mode: ContextBackendMode;
  status(): Promise<BackendStatus>;
  add(m: NewMemory): Promise<MemoryRecord>;
  /** Marks a record superseded (Meko memory_update) after a newer version is written. */
  markSuperseded(r: MemoryRecord): Promise<void>;
  search(query: string, opts: { agentId: AgentId; limit?: number; sessionId?: string }): Promise<SearchResult>;
  /** Every SantaOps record in the datapack. Used for the full-history baseline and dashboards. */
  listAll(agentId: AgentId): Promise<MemoryRecord[]>;
  /** Persists one agent turn as a Meko conversation message (decision trace). */
  saveTurn(t: { agentId: AgentId; sessionId: string; title: string; input: string; output: string; reasoning: string; seed: string }): Promise<void>;
  close(): Promise<void>;
}

export class ContextError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}
