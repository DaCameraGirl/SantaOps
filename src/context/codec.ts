import type { AgentId, ContextBackendMode, MemoryKind, MemoryRecord, NewMemory } from "../core/types.js";
import { AGENT_IDS, MEMORY_KINDS } from "../core/types.js";

/**
 * SantaOps stores each record as plain Meko memory text with a one-line structured header.
 * Meko's memory_add stores text as written (docs.mekodata.ai/concepts/memory), so the header
 * round-trips and lets any agent session (or any other MCP client) recover provenance.
 */
const PREFIX = "SANTAOPS";

export function encodeRecord(m: NewMemory): string {
  const fields = [
    `key=${m.key}`,
    `kind=${m.kind}`,
    `agent=${m.agentId}`,
    `v=${m.version}`,
    `mission=${m.missionId}`,
    `corr=${m.correlationId}`,
    m.supersedes ? `sup=${m.supersedes}` : "",
    m.evidence.length ? `ev=${m.evidence.join(";")}` : "",
  ].filter(Boolean);
  return `${PREFIX}|${fields.join("|")}\n${m.text}`;
}

export function decodeRecord(
  raw: string,
  id: string,
  createdAt: string,
  backend: ContextBackendMode,
): MemoryRecord | null {
  const nl = raw.indexOf("\n");
  const header = nl >= 0 ? raw.slice(0, nl) : raw;
  if (!header.startsWith(PREFIX + "|")) return null;
  const body = nl >= 0 ? raw.slice(nl + 1) : "";
  const f: Record<string, string> = {};
  for (const part of header.split("|").slice(1)) {
    const i = part.indexOf("=");
    if (i > 0) f[part.slice(0, i)] = part.slice(i + 1);
  }
  const agent = f.agent as AgentId;
  const kind = f.kind as MemoryKind;
  if (!f.key || !AGENT_IDS.includes(agent) || !MEMORY_KINDS.includes(kind)) return null;
  const superseded = body.startsWith("[SUPERSEDED]");
  return {
    id,
    key: f.key,
    kind,
    agentId: agent,
    text: superseded ? body.replace(/^\[SUPERSEDED\]\s*/, "") : body,
    version: Number(f.v ?? 1),
    supersedes: f.sup,
    superseded,
    missionId: f.mission ?? "unknown",
    correlationId: f.corr ?? "unknown",
    evidence: f.ev ? f.ev.split(";") : [],
    createdAt,
    backend,
  };
}

/** Compact serialisation used when a record is placed into an agent prompt. */
export function promptLine(r: MemoryRecord): string {
  return `[${r.kind} ${r.key} v${r.version} by ${r.agentId}] ${r.text}`;
}
