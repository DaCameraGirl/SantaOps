/**
 * Reproducible benchmark. Writes benchmarks/results.json.
 * 1. Token efficiency: runs the global-delivery mission and measures, for every agent retrieval,
 *    tokens of (task + retrieved records) vs (task + full ledger and event history), using gpt-tokenizer.
 * 2. Retrieval accuracy: labelled queries with a known correct record key; recall@1/@5 and MRR.
 *    Compared between the live Meko datapack and the keyword dev adapter seeded with identical missions.
 * Usage: npm run bench   (uses Meko if MEKO_API_KEY is set; always also runs the dev baseline)
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
process.env.SANTAOPS_LOG = "silent";
const { DevContextStore } = await import("../src/context/devStore.js");
const { createContextStore } = await import("../src/context/factory.js");
const { Mission } = await import("../src/agents/runtime.js");
const { scenarioById } = await import("../src/agents/scenarios.js");
type Store = import("../src/context/store.js").ContextStore;

const LABELLED: { q: string; key: string; agent: any }[] = [
  { q: "What is our policy when storms threaten deliveries?", key: "doctrine:storm-policy", agent: "sleigh-logistics" },
  { q: "Which route change did Santa approve for the Tokyo blizzard?", key: "decision:jp-storm", agent: "reindeer-ops" },
  { q: "Are we short on any gifts?", key: "inventory:telescope-kit:shortage", agent: "workshop-ops" },
  { q: "Does Greta have any allergies or restrictions?", key: "recipient:R-07:constraint", agent: "workshop-ops" },
  { q: "What gift is Greta getting now?", key: "recipient:R-07:preference", agent: "workshop-ops" },
  { q: "What did Felix already receive last year?", key: "recipient:R-06:delivered", agent: "gift-intelligence" },
  { q: "Which reindeer are resting and what is our capacity?", key: "reindeer:capacity", agent: "sleigh-logistics" },
  { q: "What is the weather over Berlin?", key: "weather:DE", agent: "sleigh-logistics" },
  { q: "Why was Sydney airspace a problem?", key: "weather:AU", agent: "santa-commander" },
  { q: "What replacement does Maya get instead of the telescope?", key: "recipient:R-09:gift", agent: "gift-intelligence" },
];

async function mission(store: Store, id: string, mid: string, saveTurns = true) {
  const m = new Mission(store, { scenarioId: id, seed: 2026, missionId: mid, saveTurns });
  await m.init();
  await scenarioById(id)!.run(m);
  return m.finish();
}

async function accuracy(store: Store) {
  const rows = [];
  for (const l of LABELLED) {
    const r = await store.search(l.q, { agentId: l.agent, limit: 5, sessionId: `bench:${l.agent}` });
    const live = r.hits.filter((h) => !h.record.superseded);
    const rank = live.findIndex((h) => h.record.key === l.key) + 1;
    rows.push({ query: l.q, expected: l.key, rank: rank || null, top: live[0]?.record.key ?? null, latencyMs: Math.round(r.latencyMs), matchQuality: r.matchQuality });
  }
  const n = rows.length;
  const lat = rows.map((r) => r.latencyMs).sort((a, b) => a - b);
  return {
    recallAt1: rows.filter((r) => r.rank === 1).length / n,
    recallAt5: rows.filter((r) => r.rank !== null).length / n,
    mrr: rows.reduce((s, r) => s + (r.rank ? 1 / r.rank : 0), 0) / n,
    latencyP50Ms: lat[Math.floor(n / 2)],
    latencyMaxMs: lat[n - 1],
    rows,
  };
}

function tokenSummary(r: Awaited<ReturnType<typeof mission>>) {
  const full = r.tokens.reduce((n, t) => n + t.fullHistoryTokens, 0);
  const tgt = r.tokens.reduce((n, t) => n + t.targetedTokens, 0);
  return { retrievals: r.tokens.length, fullHistoryTokens: full, targetedTokens: tgt, reductionPct: +(100 * (1 - tgt / full)).toFixed(1), perStep: r.tokens };
}

const SEED_SCENARIOS = ["global-delivery", "duplicate-gifts", "preference-change", "emergency-reroute", "conflicting-intel"];
const out: any = { generatedAt: new Date().toISOString(), tokenizer: "gpt-tokenizer (cl100k_base-compatible)", seed: 2026, labelledQueries: LABELLED.length };

// Dev baseline (keyword adapter, in-memory, identical missions)
const dev = new DevContextStore(null);
let devMain;
for (const s of SEED_SCENARIOS) { const r = await mission(dev, s, `BENCH-DEV-${s}`); if (s === "global-delivery") devMain = r; }
out.dev = { backend: "dev (keyword adapter, not Meko)", tokens: tokenSummary(devMain!), accuracy: await accuracy(dev) };

if (process.env.MEKO_API_KEY) {
  const meko = createContextStore({ ...process.env, SANTAOPS_CONTEXT_BACKEND: "meko" });
  const status = await meko.status();
  if (!status.live) throw new Error(`Meko not reachable: ${status.detail}`);
  const tag = Date.now().toString(36);
  const r = await mission(meko, "global-delivery", `BENCH-${tag}`);
  out.meko = { backend: `meko live, datapack ${status.datapackId}`, endpoint: status.endpoint, missionId: r.missionId, wallMs: r.wallMs, tokens: tokenSummary(r), accuracy: await accuracy(meko) };
  await meko.close();
}
mkdirSync("benchmarks", { recursive: true });
writeFileSync("benchmarks/results.json", JSON.stringify(out, null, 2));
for (const k of ["dev", "meko"] as const) if (out[k]) console.log(`${k}: tokens ${out[k].tokens.targetedTokens}/${out[k].tokens.fullHistoryTokens} (-${out[k].tokens.reductionPct}%) recall@1 ${out[k].accuracy.recallAt1} recall@5 ${out[k].accuracy.recallAt5} MRR ${out[k].accuracy.mrr.toFixed(3)} p50 ${out[k].accuracy.latencyP50Ms}ms`);
