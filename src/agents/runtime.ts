import { encode } from "gpt-tokenizer";
import type {
  AgentHealth, AgentId, DecisionRecord, EventType, MemoryKind, MemoryRecord, MissionResult, OpsEvent, RouteState, SearchHit, TokenMeasurement,
} from "../core/types.js";
import { AGENT_IDS } from "../core/types.js";
import type { ContextStore } from "../context/store.js";
import { promptLine } from "../context/codec.js";
import { handbookFullText } from "../context/knowledge.js";
import type { KnowledgeHit } from "../core/types.js";
import { resolveConflict } from "./logic.js";
import { log } from "../core/log.js";

export interface MissionOptions {
  scenarioId: string;
  seed: number;
  missionId: string;
  /** Inject N consecutive failures into an agent's next resilient calls (failure-recovery scenarios). */
  failures?: Partial<Record<AgentId, number>>;
  callTimeoutMs?: number;
  retries?: number;
  /** Save one Meko conversation turn per agent per mission (decision trace). Default true. */
  saveTurns?: boolean;
}

const SIM_START = Date.parse("2026-12-24T10:00:00Z");

/** One mission run: owns the event log, agent sessions, shared ledger view and measurements. */
export class Mission {
  readonly events: OpsEvent[] = [];
  readonly tokens: TokenMeasurement[] = [];
  readonly decisions: DecisionRecord[] = [];
  readonly consistencyIssues: string[] = [];
  routes: RouteState[] = [];
  /** Every record this mission knows exists (prior datapack contents + this mission's writes). */
  readonly ledger: MemoryRecord[] = [];
  private sessions = new Map<AgentId, AgentSession>();
  private corr = 0;
  private seqNo = 0;
  private turnLog = new Map<AgentId, string[]>();
  private readonly t0 = performance.now();

  constructor(readonly store: ContextStore, readonly opts: MissionOptions) {}

  async init() {
    try {
      const prior = await this.store.listAll("memory-context");
      this.ledger.push(...prior);
    } catch (e) {
      log.warn("mission.init.listAll_failed", { error: (e as Error).message });
    }
  }

  newCorrelation(): string {
    return `${this.opts.missionId}-c${String(++this.corr).padStart(3, "0")}`;
  }

  emit(type: EventType, agentId: AgentId, summary: string, extra: Partial<OpsEvent> = {}): OpsEvent {
    const seq = ++this.seqNo;
    const ev: OpsEvent = {
      seq,
      simTime: new Date(SIM_START + seq * 47_000).toISOString(),
      type,
      agentId,
      correlationId: extra.correlationId ?? `${this.opts.missionId}-c000`,
      missionId: this.opts.missionId,
      summary,
      ...extra,
    };
    this.events.push(ev);
    const lines = this.turnLog.get(agentId) ?? [];
    lines.push(`${type}: ${summary}`);
    this.turnLog.set(agentId, lines);
    return ev;
  }

  agent(id: AgentId): AgentSession {
    let s = this.sessions.get(id);
    if (!s) {
      s = new AgentSession(this, id, `${this.opts.missionId}:${id}:s1`);
      this.sessions.set(id, s);
      this.emit("agent.session.start", id, `Session ${s.sessionId} opened`, { data: { sessionId: s.sessionId } });
    }
    return s;
  }

  /** Simulates killing an agent process: its in-memory state is discarded and a fresh session begins. */
  restart(id: AgentId): AgentSession {
    const old = this.sessions.get(id);
    const n = old ? Number(old.sessionId.match(/:s(\d+)$/)?.[1] ?? 1) + 1 : 1;
    const s = new AgentSession(this, id, `${this.opts.missionId}:${id}:s${n}`);
    s.health.status = "restarted";
    this.sessions.set(id, s);
    this.emit("agent.restart", id, `Session restarted with empty local state (${s.sessionId})`, { data: { sessionId: s.sessionId, previous: old?.sessionId } });
    return s;
  }

  /** Text an agent would need if there were no targeted retrieval: the full history. */
  fullHistory(): string {
    return [
      handbookFullText(),
      ...this.ledger.map(promptLine),
      ...this.events.map((e) => `${e.simTime} ${e.agentId} ${e.type} ${e.summary} ${e.data ? JSON.stringify(e.data) : ""}`),
    ].join("\n");
  }

  latest(key: string): MemoryRecord | undefined {
    return this.ledger.filter((r) => r.key === key && !r.superseded).sort((a, b) => b.version - a.version)[0];
  }

  async finish(): Promise<MissionResult> {
    if (this.opts.saveTurns !== false) {
      for (const [agentId, lines] of this.turnLog) {
        const s = this.sessions.get(agentId);
        if (!s || lines.length === 0) continue;
        try {
          await this.store.saveTurn({
            agentId,
            sessionId: s.sessionId,
            title: `SantaOps ${this.opts.scenarioId} / ${agentId}`,
            input: `Mission ${this.opts.missionId} scenario ${this.opts.scenarioId}`,
            output: lines.slice(-12).join("\n"),
            reasoning: lines.filter((l) => /decision|recommendation|conflict|resolve/.test(l)).join("\n").slice(0, 2000) || "operational log",
            seed: `${this.opts.missionId}:${agentId}`,
          });
        } catch (e) {
          log.warn("mission.saveTurn_failed", { agentId, error: (e as Error).message });
        }
      }
    }
    return {
      missionId: this.opts.missionId,
      scenarioId: this.opts.scenarioId,
      backend: await this.store.status(),
      events: this.events,
      decisions: this.decisions,
      tokens: this.tokens,
      health: AGENT_IDS.map((id) => this.sessions.get(id)?.health ?? emptyHealth(id)),
      routes: this.routes,
      startedAt: new Date().toISOString(),
      wallMs: Math.round(performance.now() - this.t0),
      consistencyIssues: this.consistencyIssues,
    };
  }
}

function emptyHealth(agentId: AgentId): AgentHealth {
  return { agentId, status: "healthy", calls: 0, failures: 0, retries: 0, lastLatencyMs: 0, sessionId: "-" };
}

export class AgentSession {
  readonly health: AgentHealth;
  /** Context this session has retrieved. Discarded on restart. */
  readonly local: SearchHit[] = [];
  /** Knowledge-base chunks returned by the most recent retrieval. */
  lastKnowledge: KnowledgeHit[] = [];

  constructor(private readonly m: Mission, readonly agentId: AgentId, readonly sessionId: string) {
    this.health = { agentId, status: "healthy", calls: 0, failures: 0, retries: 0, lastLatencyMs: 0, sessionId };
  }

  /** Targeted retrieval from the shared datapack, with a measured comparison against sending full history. */
  async retrieve(query: string, task: string, correlationId: string, limit = 6): Promise<SearchHit[]> {
    const res = await this.resilient(`retrieve:${query}`, () => this.m.store.search(query, { agentId: this.agentId, limit: limit + 6, sessionId: this.sessionId }), { hits: [], knowledge: [], latencyMs: 0, matchQuality: "degraded", tool: "none" });
    // Over-fetch, then keep the top current (non-superseded) records: old versions stay in Meko for audit
    // but must not crowd the latest version out of the agent's context.
    const hits = res.hits.filter((h) => !h.record.superseded).slice(0, limit);
    for (const h of hits) if (!this.m.ledger.some((r) => r.id === h.record.id)) this.m.ledger.push(h.record);
    this.local.push(...hits);
    this.lastKnowledge = res.knowledge;
    const targeted = encode(`${task}\n${res.knowledge.map((k) => `[knowledge ${k.section}] ${k.text}`).join("\n")}\n${hits.map((h) => promptLine(h.record)).join("\n")}`).length;
    const full = encode(`${task}\n${this.m.fullHistory()}`).length;
    this.m.tokens.push({ agentId: this.agentId, step: query, fullHistoryTokens: full, targetedTokens: targeted, retrievedRecords: hits.length, historyRecords: this.m.ledger.length + this.m.events.length });
    this.m.store.trackTokens({ agentId: this.agentId, sessionId: this.sessionId, name: `targeted_prompt:${query.slice(0, 40)} (full-history baseline ${full})`, tokens: targeted }).catch(() => {});
    this.m.emit("context.retrieve", this.agentId, `Retrieved ${hits.length} record(s)${res.knowledge.length ? ` + ${res.knowledge.length} knowledge section(s)` : ""} for "${query}" via ${res.tool}`, {
      correlationId,
      data: { query, tool: res.tool, matchQuality: res.matchQuality, latencyMs: Math.round(res.latencyMs), knowledge: res.knowledge.map((k) => ({ id: k.id, section: k.section, text: k.text, score: Number(k.score.toFixed(3)) })), records: hits.map((h) => ({ id: h.record.id, key: h.record.key, v: h.record.version, by: h.record.agentId, score: Number(h.score.toFixed(3)), text: h.record.text })), tokens: { targeted, full } },
    });
    return hits;
  }

  /**
   * Versioned write to shared context, mediated by the Memory & Context policy:
   * identical text is not re-added (memory_add has no duplicate check), a differing value from another
   * agent is a conflict resolved by authority/recency, and the loser is marked superseded via memory_update.
   */
  async remember(key: string, kind: MemoryKind, text: string, evidence: string[], correlationId: string, toAgent?: AgentId): Promise<MemoryRecord | null> {
    const prev = this.m.latest(key);
    if (prev && prev.text === text) {
      this.m.emit("context.write", this.agentId, `Skipped duplicate write for ${key} (already v${prev.version})`, { correlationId, data: { key, dedup: true } });
      return prev;
    }
    const candidate = { key, kind, agentId: this.agentId, text, version: (prev?.version ?? 0) + 1, supersedes: prev?.id, missionId: this.m.opts.missionId, correlationId, evidence };
    if (prev && prev.agentId !== this.agentId && prev.missionId === this.m.opts.missionId) {
      const { winner, rule } = resolveConflict<{ agentId: string; version: number; key: string }>(prev, candidate);
      this.m.emit("context.conflict", "memory-context", `Conflict on ${key}: ${prev.agentId} says "${prev.text}" vs ${this.agentId} says "${text}"`, { correlationId, data: { key, a: { by: prev.agentId, v: prev.version, text: prev.text }, b: { by: this.agentId, v: candidate.version, text } } });
      if (winner === prev) {
        this.m.emit("context.resolve", "memory-context", `Kept ${prev.agentId}'s v${prev.version}; rule ${rule}`, { correlationId, toAgent: this.agentId, data: { key, rule, kept: prev.id } });
        return prev;
      }
      this.m.emit("context.resolve", "memory-context", `Accepted ${this.agentId}'s v${candidate.version}; rule ${rule}`, { correlationId, toAgent: prev.agentId, data: { key, rule } });
    }
    const rec = await this.resilient(`write:${key}`, () => this.m.store.add(candidate), null);
    if (!rec) return null;
    this.m.ledger.push(rec);
    if (prev) {
      prev.superseded = true;
      await this.m.store.markSuperseded(prev).catch((e) => log.warn("supersede_failed", { error: (e as Error).message }));
      this.m.emit("context.version", "memory-context", `${key} advanced v${prev.version} -> v${rec.version}`, { correlationId, data: { key, from: prev.id, to: rec.id } });
    }
    this.m.emit("context.write", this.agentId, `Wrote ${kind} ${key} v${rec.version}`, { correlationId, toAgent, data: { key, id: rec.id, v: rec.version, text, evidence, backend: rec.backend } });
    return rec;
  }

  /** Timeout + bounded retry + graceful degradation around any agent operation. */
  async resilient<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
    const retries = this.m.opts.retries ?? 2;
    const timeoutMs = this.m.opts.callTimeoutMs ?? 20_000;
    for (let attempt = 0; attempt <= retries; attempt++) {
      this.health.calls++;
      const t = performance.now();
      try {
        const injected = this.m.opts.failures?.[this.agentId] ?? 0;
        if (injected > 0) {
          this.m.opts.failures![this.agentId] = injected - 1;
          throw new Error(`injected timeout after ${timeoutMs}ms`);
        }
        const out = await withTimeout(fn(), timeoutMs);
        this.health.lastLatencyMs = Math.round(performance.now() - t);
        return out;
      } catch (e) {
        this.health.failures++;
        this.m.emit("agent.failure", this.agentId, `${label} failed: ${(e as Error).message}`, { data: { attempt } });
        if (attempt < retries) {
          this.health.retries++;
          this.m.emit("agent.retry", this.agentId, `Retrying ${label} (attempt ${attempt + 2}/${retries + 1})`);
        }
      }
    }
    this.health.status = "degraded";
    this.m.emit("agent.degraded", this.agentId, `${label} unavailable; continuing in degraded mode`);
    return fallback;
  }
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([p, new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error(`timeout after ${ms}ms`)), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}
