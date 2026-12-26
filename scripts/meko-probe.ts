/**
 * Verifies real Meko Cloud connectivity using only documented MCP tools. Prints no secrets.
 * Writes docs/meko-probe.json with the evidence (tool list, datapacks visible, write/read round trip).
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
process.env.SANTAOPS_LOG ??= "silent";
const { MekoContextStore } = await import("../src/context/mekoStore.js");

const key = process.env.MEKO_API_KEY;
if (!key) {
  console.error("MEKO_API_KEY is not set in .env. Create one in the Meko portal: Settings > API Keys.");
  process.exit(2);
}
const store = new MekoContextStore({ url: process.env.MEKO_MCP_URL || "https://mcp.mekodata.ai/mcp", apiKey: key, datapackId: process.env.MEKO_DATAPACK_ID, datapackName: process.env.MEKO_DATAPACK_NAME || "SantaOps", timeoutMs: 20000, retries: 1 });
const evidence: Record<string, unknown> = { at: new Date().toISOString(), endpoint: process.env.MEKO_MCP_URL || "https://mcp.mekodata.ai/mcp" };
const step = async (name: string, fn: () => Promise<unknown>) => {
  const t = performance.now();
  try {
    const out = await fn();
    evidence[name] = { ok: true, ms: Math.round(performance.now() - t), out };
    console.log(`OK   ${name} (${Math.round(performance.now() - t)} ms)`);
    return out;
  } catch (e) {
    evidence[name] = { ok: false, error: (e as Error).message.slice(0, 500) };
    console.log(`FAIL ${name}: ${(e as Error).message.slice(0, 300)}`);
    return undefined;
  }
};

const list: any = await step("status_first", () => store.status()).then(async () => step("datapack_list", async () => store.call("datapack_list", { conversation_id: (store as any).conversations.values().next().value })));
const dps: any[] = Array.isArray(list) ? list : list?.datapacks ?? list?.items ?? [];
evidence.datapacks = dps.map((d) => ({ id: d.id ?? d.datapack_id, name: d.name }));
console.log("     datapacks:", JSON.stringify(evidence.datapacks));
const status = await step("status", () => store.status());
console.log("     tools:", store.diagnostics.tools.join(", "));
const marker = `probe-${Date.now().toString(36)}`;
const rec: any = await step("memory_add", () => store.add({ key: `probe:${marker}`, kind: "fact", agentId: "memory-context", text: `SantaOps connectivity probe ${marker}.`, version: 1, missionId: "PROBE", correlationId: marker, evidence: ["meko-probe"] }));
console.log("     memory id:", rec?.id);
let found = false;
for (let i = 0; i < 8 && !found; i++) {
  const r: any = await step(`context_search#${i + 1}`, () => store.search(`connectivity probe ${marker}`, { agentId: "audit-compliance" }));
  found = Boolean(r?.hits?.some((h: any) => h.record.key === `probe:${marker}`));
  if (!found) await new Promise((r) => setTimeout(r, 3000));
}
evidence.crossAgentReadBack = found;
console.log(found ? "OK   cross-agent read-back: written by memory-context, found by audit-compliance" : "FAIL read-back not found yet");
evidence.status = status;
mkdirSync("docs", { recursive: true });
// Redact account identity (emails, owner names, user ids) before writing evidence that may be published.
const redact = (k: string, v: unknown) => (/email|owner_name|user_id|user_name/i.test(k) ? "[redacted]" : v);
writeFileSync("docs/meko-probe.json", JSON.stringify(evidence, redact, 2));
await store.close();
process.exit(found ? 0 : 1);
