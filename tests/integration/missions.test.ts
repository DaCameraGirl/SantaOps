import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DevContextStore } from "../../src/context/devStore.js";
import { Mission } from "../../src/agents/runtime.js";
import { SCENARIOS, scenarioById } from "../../src/agents/scenarios.js";
import { handleApi } from "../../src/server/service.js";
import type { ContextStore } from "../../src/context/store.js";

process.env.SANTAOPS_LOG = "silent";

async function run(store: ContextStore, id: string, missionId = `T-${id}`) {
  const m = new Mission(store, { scenarioId: id, seed: 2026, missionId });
  await m.init();
  await scenarioById(id)!.run(m);
  return m.finish();
}
const strip = (r: Awaited<ReturnType<typeof run>>) => r.events.map(({ seq, type, agentId, summary }) => ({ seq, type, agentId, summary: summary.replace(/dev-[0-9a-f-]+/g, "<id>").replace(/sha256 [0-9a-f]+/g, "sha256 <hash>") }));

describe("global-delivery mission", () => {
  it("executes all ten mission steps with correct cross-agent context", async () => {
    const r = await run(new DevContextStore(null), "global-delivery");
    const types = r.events.map((e) => e.type);
    for (const t of ["mission.start", "inventory.shortage", "recommendation", "weather.hazard", "route.update", "decision", "handoff", "audit", "agent.restart", "mission.complete"]) expect(types).toContain(t);
    expect(r.decisions).toHaveLength(1);
    expect(r.decisions[0]!.chosen.option).toMatch(/Safety reroute/);
    expect(r.decisions[0]!.influencedBy.length).toBeGreaterThan(0);
    expect(r.consistencyIssues).toEqual([]);
    expect(r.routes.find((x) => x.regionId === "JP")?.status).toBe("rerouted");
    // Workshop acted on context written by Gift Intelligence (cross-agent sharing)
    const ws = r.events.find((e) => e.type === "context.retrieve" && e.agentId === "workshop-ops")!;
    expect((ws.data!.records as { by: string }[]).some((x) => x.by === "gift-intelligence")).toBe(true);
    expect(r.events.some((e) => /Restarted session recalled decision:jp-storm/.test(e.summary))).toBe(true);
    expect(r.backend.mode).toBe("dev");
    expect(r.events.some((e) => e.type === "artifact.store")).toBe(true);
    expect(r.decisions[0]!.influencedBy.some((i) => String(i).startsWith("kb:"))).toBe(true);
  });

  it("is deterministic for the same seed", async () => {
    const a = await run(new DevContextStore(null), "global-delivery", "SAME");
    const b = await run(new DevContextStore(null), "global-delivery", "SAME");
    expect(strip(a)).toEqual(strip(b));
    expect(a.tokens.map((t) => t.targetedTokens)).toEqual(b.tokens.map((t) => t.targetedTokens));
  });

  it("targeted retrieval uses fewer tokens than full history", async () => {
    const r = await run(new DevContextStore(null), "global-delivery");
    const full = r.tokens.reduce((n, t) => n + t.fullHistoryTokens, 0);
    const tgt = r.tokens.reduce((n, t) => n + t.targetedTokens, 0);
    expect(tgt).toBeLessThan(full);
    for (const t of r.tokens) expect(t.targetedTokens).toBeLessThanOrEqual(t.fullHistoryTokens);
  });
});

describe("persistence across process restarts", () => {
  it("a new store instance on the same file recalls previous missions", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "santaops-")), "ctx.json");
    await run(new DevContextStore(file), "global-delivery", "P1");
    await run(new DevContextStore(file), "preference-change", "P2");
    await run(new DevContextStore(file), "duplicate-gifts", "P3");
    const cold = await run(new DevContextStore(file), "restart-recall", "P4");
    expect(cold.events.find((e) => e.type === "audit")!.summary).toBe("Cold restart recalled 4/4 prior context keys");
  });

  it("doctrine stored in one mission influences a later one", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "santaops-")), "ctx.json");
    await run(new DevContextStore(file), "global-delivery", "Q1");
    const r = await run(new DevContextStore(file), "emergency-reroute", "Q2");
    expect(r.events.some((e) => /Doctrine recalled from a previous mission \(Q1/.test(e.summary))).toBe(true);
    expect(r.decisions[0]!.chosen.option).toMatch(/Emergency reroute/);
  });
});

describe("other scenarios", () => {
  it("conflicting intel resolves by authority and keeps the authoritative value", async () => {
    const r = await run(new DevContextStore(null), "conflicting-intel");
    expect(r.events.filter((e) => e.type === "context.conflict")).toHaveLength(2);
    expect(r.events.filter((e) => e.type === "context.resolve").every((e) => /authority: weather-intel/.test(e.summary))).toBe(true);
  });
  it("agent failure retries, degrades, and recovers from shared memory", async () => {
    const store = new DevContextStore(null);
    await run(store, "global-delivery", "F0");
    const r = await run(store, "agent-failure", "F1");
    const wx = r.health.find((h) => h.agentId === "weather-intel")!;
    expect(wx.status).toBe("degraded");
    expect(wx.retries).toBe(2);
    expect(r.events.some((e) => /3 hazard\(s\) recovered from shared memory/.test(e.summary))).toBe(true);
  });
  it("duplicate gifts are caught, including history from memory", async () => {
    const r = await run(new DevContextStore(null), "duplicate-gifts");
    expect(r.events.filter((e) => e.type === "recommendation" && /Duplicate/.test(e.summary))).toHaveLength(2);
  });
  it("preference changes are versioned and only the latest is used", async () => {
    const r = await run(new DevContextStore(null), "preference-change");
    expect(r.events.some((e) => e.type === "context.version" && /v1 -> v2/.test(e.summary))).toBe(true);
    expect(r.events.some((e) => /Building crystal-garden for R-07 \(preference v2\)/.test(e.summary))).toBe(true);
  });
  it("every scenario completes without consistency issues", async () => {
    const store = new DevContextStore(null);
    for (const s of SCENARIOS) {
      const r = await run(store, s.id, `ALL-${s.id}`);
      expect(r.events.at(-1)!.type).toBe("mission.complete");
      expect(r.consistencyIssues).toEqual([]);
    }
  });
});

describe("API contract", () => {
  process.env.SANTAOPS_CONTEXT_BACKEND = "dev";
  process.env.SANTAOPS_DEV_FILE = "memory";
  it("rejects invalid scenario ids", async () => {
    expect((await handleApi("POST", "/api/missions", JSON.stringify({ scenarioId: "../etc" }))).status).toBe(400);
    expect((await handleApi("POST", "/api/missions", "not json")).status).toBe(400);
    expect((await handleApi("POST", "/api/missions", JSON.stringify({ scenarioId: "nope" }))).status).toBe(404);
  });
  it("health never exposes secrets and returns a correlation id", async () => {
    process.env.MEKO_API_KEY = "";
    const r = await handleApi("GET", "/api/health", undefined);
    expect(r.status).toBe(200);
    expect(r.headers?.["x-correlation-id"]).toMatch(/[0-9a-f-]{36}/);
    expect(JSON.stringify(r.body)).not.toMatch(/mko_tkn_/);
  });
  it("runs a mission through the API", async () => {
    const r = await handleApi("POST", "/api/missions", JSON.stringify({ scenarioId: "duplicate-gifts" }));
    expect(r.status).toBe(200);
  });
});
