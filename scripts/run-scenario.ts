/** CLI: run one scenario and print a compact event log. Usage: npx tsx scripts/run-scenario.ts global-delivery */
import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
const { createContextStore } = await import("../src/context/factory.js");
const { Mission } = await import("../src/agents/runtime.js");
const { scenarioById } = await import("../src/agents/scenarios.js");

const id = process.argv[2] ?? "global-delivery";
const def = scenarioById(id);
if (!def) throw new Error(`unknown scenario ${id}`);
const store = createContextStore();
const m = new Mission(store, { scenarioId: id, seed: 2026, missionId: `M-${id.slice(0, 8)}-${Date.now().toString(36)}` });
await m.init();
await def.run(m);
const r = await m.finish();
for (const e of r.events) console.log(String(e.seq).padStart(3), e.type.padEnd(20), e.agentId.padEnd(18), e.summary);
const full = r.tokens.reduce((n, t) => n + t.fullHistoryTokens, 0);
const tgt = r.tokens.reduce((n, t) => n + t.targetedTokens, 0);
console.log(`\nbackend=${r.backend.mode} live=${r.backend.live} retrievals=${r.tokens.length} tokens full=${full} targeted=${tgt} issues=${r.consistencyIssues.length} wallMs=${r.wallMs}`);
await store.close();
