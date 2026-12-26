import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import type { AgentId, BackendStatus, MemoryRecord, NewMemory, SearchResult } from "../core/types.js";
import type { ContextStore } from "./store.js";
import { handbookSections } from "./knowledge.js";

/**
 * DEVELOPMENT ADAPTER, NOT MEKO.
 * An isolated, file-backed stand-in so the system can be developed and tested while Meko
 * provisioning is unavailable. Every status and record it produces is labelled backend="dev".
 * Retrieval is a simple keyword-overlap ranking; it does not emulate Meko's semantic search.
 */
export class DevContextStore implements ContextStore {
  readonly mode = "dev" as const;
  private records: MemoryRecord[] = [];
  private turns: unknown[] = [];

  constructor(private readonly file: string | null) {
    if (file && existsSync(file)) {
      const parsed = JSON.parse(readFileSync(file, "utf8")) as { records: MemoryRecord[]; turns: unknown[] };
      this.records = parsed.records ?? [];
      this.turns = parsed.turns ?? [];
    }
  }

  private persist() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify({ records: this.records, turns: this.turns }));
  }

  async status(): Promise<BackendStatus> {
    return {
      mode: "dev",
      live: false,
      endpoint: this.file ? `file://${this.file}` : "memory://ephemeral",
      detail: "Isolated development adapter. Not Meko. Used only until a Meko datapack is reachable.",
      checkedAt: new Date().toISOString(),
    };
  }

  async add(m: NewMemory): Promise<MemoryRecord> {
    const r: MemoryRecord = { ...m, id: `dev-${randomUUID()}`, createdAt: new Date().toISOString(), backend: "dev" };
    this.records.push(r);
    this.persist();
    return r;
  }

  async markSuperseded(r: MemoryRecord): Promise<void> {
    const x = this.records.find((y) => y.id === r.id);
    if (x) x.superseded = true;
    this.persist();
  }

  async search(query: string, opts: { agentId: AgentId; limit?: number }): Promise<SearchResult> {
    const t0 = performance.now();
    const q = tokens(query);
    const hits = this.records
      .map((record, idx) => {
        const doc = tokens(`${record.key} ${record.kind} ${record.text}`);
        let score = 0;
        for (const w of q) if (doc.has(w)) score += 1;
        if (query.includes(record.key)) score += 3;
        if (record.superseded) score *= 0.3;
        return { record, score: score / Math.max(1, q.size), idx };
      })
      .filter((h) => h.score > 0)
      .sort((a, b) => b.score - a.score || b.idx - a.idx)
      .slice(0, opts.limit ?? 6)
      .map(({ record, score }) => ({ record, score }));
    const knowledge = handbookSections()
      .map((s) => { const d = tokens(`${s.title} ${s.text}`); let n = 0; for (const w of q) if (d.has(w)) n++; return { id: `dev-kb:${s.id}`, documentId: s.doc, section: s.title, text: s.text, score: n / Math.max(1, q.size) }; })
      .filter((k) => k.score >= 0.34)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);
    return { hits, knowledge, latencyMs: performance.now() - t0, matchQuality: "n/a (dev adapter)", tool: "dev.search" };
  }

  async listAll(): Promise<MemoryRecord[]> {
    return [...this.records];
  }

  async saveTurn(t: { agentId: AgentId; sessionId: string; title: string; input: string; output: string; reasoning: string; seed: string }) {
    this.turns.push(t);
    this.persist();
  }

  async putArtifact(a: { agentId: AgentId; filename: string; content: string }) {
    const { createHash } = await import("node:crypto");
    const contentHash = createHash("sha256").update(a.content).digest("hex");
    this.turns.push({ artifact: a.filename, contentHash });
    this.persist();
    return { contentHash, stored: "dev-adapter" };
  }

  async trackTokens() {}

  async close() {}
}

const STOP = new Set(["the", "a", "an", "of", "to", "for", "and", "in", "on", "is", "with", "by", "at"]);
function tokens(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .split(/[^a-z0-9-]+/)
      .flatMap((w) => [w, ...w.split("-")])
      .filter((w) => w.length > 1 && !STOP.has(w)),
  );
}
