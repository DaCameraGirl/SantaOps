import { z } from "zod";

export const AGENT_IDS = [
  "santa-commander",
  "gift-intelligence",
  "workshop-ops",
  "sleigh-logistics",
  "weather-intel",
  "reindeer-ops",
  "memory-context",
  "audit-compliance",
] as const;
export type AgentId = (typeof AGENT_IDS)[number];
export const AgentIdSchema = z.enum(AGENT_IDS);

export const MEMORY_KINDS = ["decision", "fact", "preference", "event", "constraint", "recommendation"] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

/** A SantaOps context record. Stored in Meko as a memory whose text carries a structured header. */
export interface MemoryRecord {
  id: string;
  /** Logical key used for versioning, e.g. "recipient:R-07:preference". */
  key: string;
  kind: MemoryKind;
  agentId: AgentId;
  text: string;
  version: number;
  supersedes?: string;
  superseded?: boolean;
  missionId: string;
  correlationId: string;
  evidence: string[];
  createdAt: string;
  backend: ContextBackendMode;
}

export type NewMemory = Omit<MemoryRecord, "id" | "createdAt" | "backend" | "superseded">;

export type ContextBackendMode = "meko" | "dev";

export interface SearchHit {
  record: MemoryRecord;
  score: number;
}

/** A chunk of an uploaded knowledge-base document (Meko knowledge_base bucket). */
export interface KnowledgeHit {
  id: string;
  documentId: string;
  section: string;
  text: string;
  score: number;
}

export interface SearchResult {
  hits: SearchHit[];
  knowledge: KnowledgeHit[];
  latencyMs: number;
  /** Meko returns a match_quality band for context_search; the dev adapter reports "n/a". */
  matchQuality: string;
  tool: string;
}

export interface BackendStatus {
  mode: ContextBackendMode;
  live: boolean;
  endpoint: string;
  datapackId?: string;
  datapackName?: string;
  detail: string;
  checkedAt: string;
  toolsAvailable?: string[];
}

export type EventType =
  | "mission.start"
  | "mission.complete"
  | "agent.session.start"
  | "agent.session.end"
  | "agent.failure"
  | "agent.retry"
  | "agent.degraded"
  | "agent.restart"
  | "context.retrieve"
  | "context.write"
  | "context.version"
  | "context.conflict"
  | "context.resolve"
  | "handoff"
  | "recommendation"
  | "decision"
  | "audit"
  | "weather.hazard"
  | "route.update"
  | "inventory.shortage"
  | "token.measure"
  | "artifact.store";

export interface OpsEvent {
  seq: number;
  /** Deterministic simulated mission clock (ISO). */
  simTime: string;
  type: EventType;
  agentId: AgentId;
  correlationId: string;
  missionId: string;
  summary: string;
  /** Agent that receives information, for flow visualisation. */
  toAgent?: AgentId;
  regionId?: string;
  data?: Record<string, unknown>;
}

export interface TokenMeasurement {
  agentId: AgentId;
  step: string;
  fullHistoryTokens: number;
  targetedTokens: number;
  retrievedRecords: number;
  historyRecords: number;
}

export interface AgentHealth {
  agentId: AgentId;
  status: "healthy" | "degraded" | "failed" | "restarted";
  calls: number;
  failures: number;
  retries: number;
  lastLatencyMs: number;
  sessionId: string;
}

export interface Recommendation {
  agentId: AgentId;
  subject: string;
  option: string;
  rationale: string;
  priority: number;
  evidence: string[];
}

export interface DecisionRecord {
  id: string;
  subject: string;
  chosen: Recommendation;
  rejected: Recommendation[];
  explanation: string;
  influencedBy: string[];
  correlationId: string;
}

export interface MissionResult {
  missionId: string;
  scenarioId: string;
  backend: BackendStatus;
  events: OpsEvent[];
  decisions: DecisionRecord[];
  tokens: TokenMeasurement[];
  health: AgentHealth[];
  routes: RouteState[];
  startedAt: string;
  wallMs: number;
  consistencyIssues: string[];
}

export interface RouteState {
  regionId: string;
  status: "scheduled" | "en-route" | "rerouted" | "delayed" | "delivered";
  via: string[];
  team: string;
  etaMinutes: number;
}

export const RunScenarioRequest = z.object({
  scenarioId: z.string().min(1).max(64).regex(/^[a-z0-9-]+$/),
  seed: z.number().int().min(0).max(2 ** 31).optional(),
});
export type RunScenarioRequest = z.infer<typeof RunScenarioRequest>;

export const RestartAgentRequest = z.object({ agentId: AgentIdSchema });
