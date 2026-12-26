import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AgentId, BackendStatus, KnowledgeHit, MemoryRecord, NewMemory, SearchHit, SearchResult } from "../core/types.js";
import { decodeRecord, encodeRecord } from "./codec.js";
import { ContextError, type ContextStore } from "./store.js";
import { log } from "../core/log.js";

export interface MekoConfig {
  url: string;
  apiKey: string;
  datapackId?: string;
  datapackName?: string;
  timeoutMs: number;
  retries: number;
}

/**
 * Real Meko Cloud integration over MCP (Streamable HTTP), using only documented tools:
 * datapack_list, datapack_describe, memory_add, memory_update, memory_get_all, context_search,
 * memory_search, conversation_create, conversation_add_message.
 * Reference: https://docs.mekodata.ai/reference/mcp-server/
 * The API key is sent only server-side as "Authorization: Bearer <key>" with a User-Agent, as documented.
 */
export class MekoContextStore implements ContextStore {
  readonly mode = "meko" as const;
  private client: Client | null = null;
  private connecting: Promise<Client> | null = null;
  private datapackId: string | undefined;
  private datapackName: string | undefined;
  private tools: string[] = [];
  private conversations = new Map<string, string>();
  private lastError = "";
  private readonly restBase = process.env.MEKO_REST_URL || "https://api.mekodata.ai/api/v1";

  constructor(private readonly cfg: MekoConfig) {
    this.datapackId = cfg.datapackId || undefined;
  }

  private async connect(): Promise<Client> {
    if (this.client) return this.client;
    if (!this.connecting) {
      this.connecting = (async () => {
        const transport = new StreamableHTTPClientTransport(new URL(this.cfg.url), {
          requestInit: {
            headers: { Authorization: `Bearer ${this.cfg.apiKey}`, "User-Agent": "SantaOps/1.0 (+https://github.com/DaCameraGirl/SantaOps)" },
          },
        });
        const client = new Client({ name: "santaops", version: "1.0.0" });
        await client.connect(transport, { timeout: this.cfg.timeoutMs });
        const listed = await client.listTools(undefined, { timeout: this.cfg.timeoutMs });
        this.tools = listed.tools.map((t) => t.name);
        this.client = client;
        return client;
      })().catch((e) => {
        this.connecting = null;
        throw e;
      });
    }
    return this.connecting;
  }

  /** Calls one Meko MCP tool with timeout and bounded exponential-backoff retries. */
  async call(name: string, args: Record<string, unknown>): Promise<any> {
    let attempt = 0;
    for (;;) {
      try {
        const client = await this.connect();
        const res = await client.callTool({ name, arguments: args }, undefined, { timeout: this.cfg.timeoutMs });
        const parsed = parseToolResult(res);
        if (res.isError || (parsed && typeof parsed === "object" && "error" in parsed && parsed.error)) {
          const msg = typeof parsed === "object" ? JSON.stringify(parsed).slice(0, 400) : String(parsed);
          if (/free_tier_limit_reached/.test(msg)) throw new ContextError(`Meko quota reached (${name}): ${msg}`, false);
          if (/unauthori[sz]ed|invalid.*key|expired|401|403/i.test(msg)) throw new ContextError(`Meko rejected the API key (expired or revoked?) on ${name}`, false);
          throw new ContextError(`Meko ${name} error: ${msg}`, /timeout|5\d\d|unavailable|rate|429|too many/i.test(msg));
        }
        return parsed;
      } catch (e) {
        const err = e as Error;
        const retryable = e instanceof ContextError ? e.retryable : true;
        this.lastError = err.message;
        if (!retryable || attempt >= this.cfg.retries) throw e;
        attempt++;
        log.warn("meko.retry", { tool: name, attempt, error: err.message });
        if (!(e instanceof ContextError)) {
          this.client = null;
          this.connecting = null;
        }
        await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
      }
    }
  }

  /**
   * Meko Cloud requires conversation_id on tool calls (error "conversation_id_required").
   * Each agent session gets its own stored conversation (deduplicated by session_id), so every
   * retrieval and write is traced to the agent session that made it.
   */
  private async conv(agentId: string, sessionId: string, datapackId?: string): Promise<string> {
    const k = `${datapackId ?? "-"}|${sessionId}`;
    const hit = this.conversations.get(k);
    if (hit) return hit;
    const c = await this.call("conversation_create", { agent_id: agentId, session_id: sessionId, title: `SantaOps ${sessionId}`, ...(datapackId ? { datapack_id: datapackId } : {}) });
    const id = extractId(c, ["conversation_id", "id"]);
    if (!id) throw new ContextError(`conversation_create returned no id: ${JSON.stringify(c).slice(0, 200)}`, false);
    this.conversations.set(k, id);
    return id;
  }

  private async dp(): Promise<string> {
    if (this.datapackId) return this.datapackId;
    // MCP tools require a conversation, and conversations require a datapack, so discovery uses the
    // documented REST Datapack API (GET /datapacks) at https://api.mekodata.ai/api/v1.
    const r = await fetch(`${this.restBase}/datapacks?limit=100`, { headers: { Authorization: `Bearer ${this.cfg.apiKey}`, "User-Agent": "SantaOps/1.0" }, signal: AbortSignal.timeout(this.cfg.timeoutMs) });
    if (!r.ok) throw new ContextError(`GET /datapacks returned ${r.status}`, r.status >= 500 || r.status === 429);
    const list: any[] = ((await r.json()) as any)?.data?.items ?? [];
    const want = (this.cfg.datapackName ?? "SantaOps").toLowerCase();
    const pick = list.find((d) => String(d.name ?? "").toLowerCase() === want) ?? list.find((d) => d.is_default || d.default) ?? list[0];
    if (!pick) throw new ContextError("No Meko datapack is visible to this API key (datapack_list returned none).", false);
    this.datapackId = String(pick.id ?? pick.datapack_id);
    this.datapackName = String(pick.name ?? "");
    return this.datapackId;
  }

  async status(): Promise<BackendStatus> {
    const base = { mode: "meko" as const, endpoint: this.cfg.url, checkedAt: new Date().toISOString() };
    try {
      const id = await this.dp();
      const d = await this.call("datapack_describe", { datapack_id: id, conversation_id: await this.conv("memory-context", "santaops-system", id) });
      this.datapackName = String(d?.name ?? d?.datapack?.name ?? (this.datapackName || this.cfg.datapackName || ""));
      return { ...base, live: true, datapackId: id, datapackName: this.datapackName, detail: "Connected to Meko Cloud MCP.", toolsAvailable: this.tools };
    } catch (e) {
      return { ...base, live: false, datapackId: this.datapackId, detail: `Meko unreachable: ${(e as Error).message}`, toolsAvailable: this.tools };
    }
  }

  async add(m: NewMemory): Promise<MemoryRecord> {
    const datapack_id = await this.dp();
    const text = encodeRecord(m);
    const res = await this.call("memory_add", {
      text,
      conversation_id: await this.conv(m.agentId, `${m.missionId}:${m.agentId}`, datapack_id),
      agent_id: m.agentId,
      run_id: m.missionId,
      datapack_id,
      metadata: JSON.stringify({ app: "santaops", key: m.key, kind: m.kind, version: m.version, correlation_id: m.correlationId }),
    });
    const id = extractId(res) ?? `pending-${m.correlationId}-${m.key}-v${m.version}`;
    return { ...m, id, createdAt: new Date().toISOString(), backend: "meko" };
  }

  async markSuperseded(r: MemoryRecord): Promise<void> {
    if (r.id.startsWith("pending-")) return;
    const datapack_id = await this.dp();
    const { id: _i, createdAt: _c, backend: _b, superseded: _s, ...rest } = r;
    await this.call("memory_update", { memory_id: r.id, agent_id: r.agentId, datapack_id, conversation_id: await this.conv(r.agentId, `${r.missionId}:${r.agentId}`, datapack_id), text: encodeRecord(rest).replace("\n", "\n[SUPERSEDED] ") });
  }

  async search(query: string, opts: { agentId: AgentId; limit?: number; sessionId?: string }): Promise<SearchResult> {
    const datapack_id = await this.dp();
    const t0 = performance.now();
    const res = await this.call("context_search", { query, agent_id: opts.agentId, datapack_id, conversation_id: await this.conv(opts.agentId, opts.sessionId ?? `adhoc:${opts.agentId}`, datapack_id), limit: opts.limit ?? 6 });
    const items = bucket(res, "memory");
    const hits: SearchHit[] = [];
    for (const it of items) {
      const rec = decodeRecord(textOf(it), String(it.id ?? it.memory_id ?? ""), String(it.created_at ?? it.createdAt ?? ""), "meko");
      if (rec) hits.push({ record: rec, score: Number(it.score ?? it.relevance ?? 0) });
    }
    const knowledge: KnowledgeHit[] = bucket(res, "knowledge_base").slice(0, 2).map((k: any) => {
      const txt = String(k.chunk_text ?? k.text ?? "");
      const nl = txt.indexOf("\n");
      const section = nl > 0 ? txt.slice(0, nl).replace(/^Section:\s*/, "").split(">").pop()!.trim() : "";
      return { id: String(k.id), documentId: String(k.document_id ?? ""), section, text: (nl > 0 ? txt.slice(nl + 1) : txt).trim(), score: Number(k.rerank_score ?? k.score ?? 0) };
    }).filter((k: KnowledgeHit) => k.score >= 0.5);
    return { hits, knowledge, latencyMs: performance.now() - t0, matchQuality: String(res?.match_quality ?? "unknown"), tool: "context_search" };
  }

  async listAll(agentId: AgentId): Promise<MemoryRecord[]> {
    const datapack_id = await this.dp();
    const out: MemoryRecord[] = [];
    for (let page = 1; page <= 50; page++) {
      const res = await this.call("memory_get_all", { datapack_id, agent_id: agentId, page, page_size: 100, conversation_id: await this.conv(agentId, "santaops-system", datapack_id) });
      const items: any[] = res?.results ?? res?.memories ?? res?.items ?? (Array.isArray(res) ? res : []);
      for (const it of items) {
        const rec = decodeRecord(textOf(it), String(it.id ?? it.memory_id ?? ""), String(it.created_at ?? ""), "meko");
        if (rec) out.push(rec);
      }
      const total = Number(res?.total_pages ?? 1);
      if (page >= total || items.length === 0) break;
    }
    return out;
  }

  async saveTurn(t: { agentId: AgentId; sessionId: string; title: string; input: string; output: string; reasoning: string; seed: string }) {
    const datapack_id = await this.dp();
    const conv = await this.conv(t.agentId, t.sessionId, datapack_id);
    await this.call("conversation_add_message", {
      conversation_id: conv,
      agent_id: t.agentId,
      datapack_id,
      input: t.input,
      output: t.output,
      reasoning: t.reasoning,
      seed: t.seed,
    });
  }

  async putArtifact(a: { agentId: AgentId; sessionId: string; filename: string; content: string }) {
    const datapack_id = await this.dp();
    const r = await this.call("artifact_put", { datapack_id, conversation_id: await this.conv(a.agentId, a.sessionId, datapack_id), agent_id: a.agentId, filename: a.filename, content_type: "text/markdown", content_base64: Buffer.from(a.content).toString("base64") });
    return { contentHash: String(r?.content_hash ?? ""), stored: `meko artifact ${String(r?.artifact_id ?? "")}` };
  }

  async trackTokens(t: { agentId: AgentId; sessionId: string; name: string; tokens: number }) {
    const datapack_id = await this.dp();
    await this.call("track_token_usage", { datapack_id, conversation_id: await this.conv(t.agentId, t.sessionId, datapack_id), name: t.name, input_tokens: t.tokens, output_tokens: 0, total_tokens: t.tokens, model: "estimate:cl100k-prompt" });
  }

  /** Meko self-learning summary for this datapack (read-only). */
  async learningStatus() {
    const datapack_id = await this.dp();
    return this.call("selflearning_status", { datapack_id, conversation_id: await this.conv("memory-context", "santaops-system", datapack_id) });
  }

  get diagnostics() {
    return { tools: this.tools, lastError: this.lastError, datapackId: this.datapackId };
  }

  async close() {
    await this.client?.close().catch(() => {});
    this.client = null;
    this.connecting = null;
  }
}

function parseToolResult(res: any): any {
  if (res?.structuredContent) return res.structuredContent;
  const txt = (res?.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
  if (!txt) return res;
  try {
    return JSON.parse(txt);
  } catch {
    return { text: txt };
  }
}

function extractId(res: any, keys = ["id", "memory_id"]): string | undefined {
  if (!res || typeof res !== "object") return undefined;
  for (const k of keys) if (typeof res[k] === "string" || typeof res[k] === "number") return String(res[k]);
  const arr = res.results ?? res.memories ?? res.items;
  if (Array.isArray(arr) && arr[0]) return extractId(arr[0], keys);
  for (const v of Object.values(res)) if (v && typeof v === "object") { const x = extractId(v, keys); if (x) return x; }
  return undefined;
}

function textOf(it: any): string {
  return String(it?.memory ?? it?.text ?? it?.content ?? it?.data ?? "");
}

function bucket(res: any, name: string): any[] {
  const b = res?.[name] ?? res?.results?.[name] ?? res?.buckets?.[name];
  if (Array.isArray(b)) return b;
  if (b && Array.isArray(b.results)) return b.results;
  if (b && Array.isArray(b.items)) return b.items;
  if (name === "memory" && Array.isArray(res?.results)) return res.results;
  return [];
}
