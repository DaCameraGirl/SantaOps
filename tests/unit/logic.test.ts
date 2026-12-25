import { describe, expect, it } from "vitest";
import { RECIPIENTS, giftBySku } from "../../src/core/data.js";
import { arbitrate, findDuplicates, findIncompatible, findShortages, forecast, isCompatible, planRoutes, proposeAlternative, resolveConflict, teamCapacity } from "../../src/agents/logic.js";
import { decodeRecord, encodeRecord } from "../../src/context/codec.js";

describe("gift intelligence", () => {
  it("finds the telescope shortage", () => {
    expect(findShortages(RECIPIENTS)).toEqual([{ sku: "telescope-kit", need: 2, stock: 1 }]);
  });
  it("flags allergy and battery incompatibilities", () => {
    expect(findIncompatible(RECIPIENTS)).toEqual([
      { recipientId: "R-03", sku: "drone-mini" },
      { recipientId: "R-07", sku: "chemistry-lab" },
    ]);
  });
  it("detects in-mission and historical duplicates", () => {
    const d = findDuplicates([{ recipientId: "A", sku: "x" }, { recipientId: "A", sku: "x" }, { recipientId: "B", sku: "y" }], [{ recipientId: "B", sku: "y" }]);
    expect(d.map((x) => x.recipientId)).toEqual(["A", "B"]);
  });
});

describe("workshop", () => {
  it("proposes a compatible alternative and reserves stock", () => {
    const greta = RECIPIENTS.find((r) => r.id === "R-07")!;
    const alt = proposeAlternative("chemistry-lab", greta);
    expect(alt?.sku).toBe("crystal-garden");
    expect(isCompatible(alt!, greta)).toBe(true);
    expect(isCompatible(giftBySku("chemistry-lab"), greta)).toBe(false);
  });
});

describe("weather + logistics + reindeer", () => {
  it("forecast is deterministic per seed", () => {
    expect(forecast(7, ["JP", "AU"])).toEqual(forecast(7, ["JP", "AU"]));
    expect(forecast(7, ["JP", "AU"])).not.toEqual(forecast(8, ["JP", "AU"]));
  });
  it("reroutes only at or above the safety threshold", () => {
    const routes = planRoutes([{ regionId: "JP", kind: "blizzard", severity: 5 }, { regionId: "DE", kind: "high-winds", severity: 3 }], 4);
    expect(routes.find((r) => r.regionId === "JP")?.status).toBe("rerouted");
    expect(routes.find((r) => r.regionId === "DE")?.status).toBe("delayed");
    expect(routes.find((r) => r.regionId === "UK")?.status).toBe("scheduled");
    expect(routes[0]!.regionId).toBe("NZ");
  });
  it("rests reindeer below readiness 0.8", () => {
    const c = teamCapacity();
    expect(c.resting.map((r) => r.name)).toEqual(["Comet"]);
    expect(c.loadUnits).toBe(910);
  });
});

describe("commander + memory policy", () => {
  const recs = [
    { agentId: "sleigh-logistics" as const, subject: "s", option: "Hold schedule", rationale: "", priority: 7, evidence: [] },
    { agentId: "weather-intel" as const, subject: "s", option: "Safety reroute", rationale: "", priority: 5, evidence: [] },
  ];
  it("doctrine from memory flips the decision", () => {
    expect(arbitrate(recs, { safetyFirst: false }).chosen.option).toBe("Hold schedule");
    expect(arbitrate(recs, { safetyFirst: true }).chosen.option).toBe("Safety reroute");
  });
  it("resolves conflicts by authority then recency", () => {
    const a = { key: "weather:DE", agentId: "weather-intel", version: 1 };
    const b = { key: "weather:DE", agentId: "sleigh-logistics", version: 2 };
    expect(resolveConflict(a, b).winner).toBe(a);
    const c = { key: "misc:x", agentId: "x", version: 1 }, d = { key: "misc:x", agentId: "y", version: 2 };
    expect(resolveConflict(c, d).winner).toBe(d);
  });
});

describe("codec", () => {
  it("round-trips provenance through plain memory text", () => {
    const m = { key: "decision:jp-storm", kind: "decision" as const, agentId: "santa-commander" as const, text: "Approved reroute.", version: 2, supersedes: "abc", missionId: "M1", correlationId: "M1-c003", evidence: ["e1", "e2"] };
    const r = decodeRecord(encodeRecord(m), "id1", "t", "meko")!;
    expect(r).toMatchObject({ ...m, id: "id1", backend: "meko", superseded: false });
    const sup = decodeRecord(encodeRecord(m).replace("\n", "\n[SUPERSEDED] "), "id1", "t", "meko")!;
    expect(sup.superseded).toBe(true);
    expect(sup.text).toBe("Approved reroute.");
    expect(decodeRecord("random user memory", "x", "t", "meko")).toBeNull();
  });
});
