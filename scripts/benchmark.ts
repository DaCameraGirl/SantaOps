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
    const r = await store.search(l.q, { agentId: l.agent, limit: 11, sessionId: `bench:${l.agent}` });
    const live = r.hits.filter((h) => !h.record.superseded).slice(0, 5);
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

/** Quality score: fraction of objective mission checks that pass (same checks for both backends). */
function quality(r: Awaited<ReturnType<typeof mission>>) {
  const checks = [
    r.consistencyIssues.length === 0,
    r.decisions[0]?.chosen.option.includes("Safety reroute") ?? false,
    r.routes.find((x) => x.regionId === "JP")?.status === "rerouted",
    r.events.some((e) => /Replace chemistry-lab with crystal-garden/.test(e.summary)),
    r.events.some((e) => /Replace telescope-kit with planetarium-projector/.test(e.summary)),
    r.events.some((e) => /Restarted session recalled decision:jp-storm/.test(e.summary)),
    (r.decisions[0]?.influencedBy.length ?? 0) > 0,
  ];
  if (process.env.BENCH_DEBUG) console.log(r.missionId, checks.map((c, i) => `${i}:${c ? "ok" : "FAIL"}`).join(" "));
  return checks.filter(Boolean).length / checks.length;
}

async function repeated(store: Store, n: number, prefix: string, saveTurns: boolean) {
  const runs: any[] = [];
  for (let i = 0; i < n; i++) {
    const r = await mission(store, "global-delivery", `${prefix}-${i}`, saveTurns);
    const t = tokenSummary(r);
    runs.push({ missionId: r.missionId, wallMs: r.wallMs, fullHistoryTokens: t.fullHistoryTokens, targetedTokens: t.targetedTokens, reductionPct: t.reductionPct, quality: quality(r) });
  }
  const avg = (k: string) => +(runs.reduce((s, x: any) => s + x[k], 0) / n).toFixed(2);
  return { runs: n, avgFullHistoryTokens: avg("fullHistoryTokens"), avgTargetedTokens: avg("targetedTokens"), avgReductionPct: avg("reductionPct"), avgQuality: avg("quality"), avgWallMs: avg("wallMs"), perRun: runs };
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
const N = Number(process.env.BENCH_RUNS ?? 10);
out.dev = { backend: "dev (keyword adapter, not Meko)", tokens: tokenSummary(devMain!), accuracy: await accuracy(dev), repeated: await repeated(dev, N, "BENCH-DEV-R", true) };

if (process.env.MEKO_API_KEY) {
  const meko = createContextStore({ ...process.env, SANTAOPS_CONTEXT_BACKEND: "meko" });
  const status = await meko.status();
  if (!status.live) throw new Error(`Meko not reachable: ${status.detail}`);
  const tag = Date.now().toString(36);
  const r = await mission(meko, "global-delivery", `BENCH-${tag}`);
  out.meko = { backend: `meko live, datapack ${status.datapackId}`, endpoint: status.endpoint, missionId: r.missionId, wallMs: r.wallMs, tokens: tokenSummary(r), accuracy: await accuracy(meko), repeated: await repeated(meko, N - 1, `BENCH-${tag}-R`, false) };
  out.meko.repeated.note = "N-1 repeated runs after the headline run above (N live runs in total). Repeats skip conversation_add_message to conserve the Meko turn quota; retrieval and writes are identical.";
  await meko.close();
}
mkdirSync("benchmarks", { recursive: true });
writeFileSync("benchmarks/results.json", JSON.stringify(out, null, 2));
for (const k of ["dev", "meko"] as const) if (out[k]?.repeated) console.log(`${k} x${out[k].repeated.runs}: avg tokens ${out[k].repeated.avgTargetedTokens}/${out[k].repeated.avgFullHistoryTokens} (-${out[k].repeated.avgReductionPct}%) quality ${out[k].repeated.avgQuality} wall ${out[k].repeated.avgWallMs}ms`);
for (const k of ["dev", "meko"] as const) if (out[k]) console.log(`${k}: tokens ${out[k].tokens.targetedTokens}/${out[k].tokens.fullHistoryTokens} (-${out[k].tokens.reductionPct}%) recall@1 ${out[k].accuracy.recallAt1} recall@5 ${out[k].accuracy.recallAt5} MRR ${out[k].accuracy.mrr.toFixed(3)} p50 ${out[k].accuracy.latencyP50Ms}ms`);
