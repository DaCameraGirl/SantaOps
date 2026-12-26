/**
 * Records one LIVE Meko run of each scenario into public/recordings/<id>.json for zero-quota replay.
 * Refuses to run unless the backend is live Meko, so recordings are never dev-adapter output.
 * Usage: npx tsx scripts/record-demos.ts [scenarioId ...]
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
process.env.SANTAOPS_LOG = "silent";
const { createContextStore } = await import("../src/context/factory.js");
const { Mission } = await import("../src/agents/runtime.js");
const { SCENARIOS } = await import("../src/agents/scenarios.js");

const store = createContextStore({ ...process.env, SANTAOPS_CONTEXT_BACKEND: "meko" });
const status = await store.status();
if (!status.live) throw new Error(`Refusing to record: Meko is not live (${status.detail})`);
const only = process.argv.slice(2);
// restart-recall last so it recalls what the others wrote
const order = [...SCENARIOS].sort((a, b) => Number(a.id === "restart-recall") - Number(b.id === "restart-recall"));
mkdirSync("public/recordings", { recursive: true });
const index = [];
for (const s of order) {
  if (only.length && !only.includes(s.id)) continue;
  const m = new Mission(store, { scenarioId: s.id, seed: 2026, missionId: `REC-${s.id.slice(0, 8)}-${Date.now().toString(36)}` });
  await m.init();
  await s.run(m);
  const r = await m.finish();
  const rec = { recording: { label: "Recorded live Meko run", recordedAt: new Date().toISOString(), datapackId: status.datapackId, endpoint: status.endpoint }, ...r };
  writeFileSync(`public/recordings/${s.id}.json`, JSON.stringify(rec));
  index.push({ id: s.id, missionId: r.missionId, recordedAt: rec.recording.recordedAt, events: r.events.length });
  console.log(`recorded ${s.id}: ${r.events.length} events, backend=${r.backend.mode} live=${r.backend.live}`);
}
if (!only.length) writeFileSync("public/recordings/index.json", JSON.stringify(index, null, 2));
await store.close();
