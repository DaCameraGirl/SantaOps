/**
 * Pure, deterministic decision logic for each specialised agent. No I/O here: agents call these
 * with the context they retrieved from the shared datapack, which keeps decisions testable.
 */
import { INVENTORY, REINDEER, REGIONS, type Gift, type Recipient, type Reindeer, giftBySku } from "../core/data.js";
import type { Recommendation, RouteState } from "../core/types.js";

// ---------- Gift Intelligence ----------
const CONFLICTS: Record<string, string> = { "latex-allergy": "latex-gloves", "no-batteries-lithium": "lithium-battery" };

export function isCompatible(gift: Gift, r: Recipient): boolean {
  return !r.constraints.some((c) => CONFLICTS[c] && gift.attributes.includes(CONFLICTS[c]!));
}

export function findShortages(recipients: Recipient[], inventory: Gift[] = INVENTORY) {
  const demand = new Map<string, number>();
  for (const r of recipients) for (const s of r.wishlist) demand.set(s, (demand.get(s) ?? 0) + 1);
  return [...demand.entries()]
    .map(([sku, need]) => ({ sku, need, stock: inventory.find((g) => g.sku === sku)?.stock ?? 0 }))
    .filter((x) => x.stock < x.need)
    .sort((a, b) => a.sku.localeCompare(b.sku));
}

export function findIncompatible(recipients: Recipient[]) {
  return recipients.flatMap((r) => r.wishlist.filter((s) => !isCompatible(giftBySku(s), r)).map((sku) => ({ recipientId: r.id, sku })));
}

export function findDuplicates(assignments: { recipientId: string; sku: string }[], alreadyDelivered: { recipientId: string; sku: string }[]) {
  const seen = new Set<string>();
  const dups: { recipientId: string; sku: string; reason: string }[] = [];
  for (const a of assignments) {
    const k = `${a.recipientId}:${a.sku}`;
    if (seen.has(k)) dups.push({ ...a, reason: "assigned twice in this mission" });
    else if (alreadyDelivered.some((d) => d.recipientId === a.recipientId && d.sku === a.sku)) dups.push({ ...a, reason: "already delivered in a previous mission (from shared memory)" });
    seen.add(k);
  }
  return dups;
}

// ---------- Workshop Operations ----------
export function proposeAlternative(sku: string, r: Recipient, reserved = new Map<string, number>()): Gift | null {
  const g = giftBySku(sku);
  for (const alt of g.alternatives) {
    const a = giftBySku(alt);
    const left = a.stock - (reserved.get(alt) ?? 0);
    if (left > 0 && isCompatible(a, r)) {
      reserved.set(alt, (reserved.get(alt) ?? 0) + 1);
      return a;
    }
  }
  return null;
}

export function bottlenecks(inventory: Gift[] = INVENTORY) {
  return inventory.filter((g) => g.dailyCapacity < 8).map((g) => ({ sku: g.sku, dailyCapacity: g.dailyCapacity }));
}

// ---------- Weather Intelligence (simulated) ----------
export interface Hazard {
  regionId: string;
  kind: "blizzard" | "ice-storm" | "high-winds" | "airspace-closure";
  severity: number;
}

/** Deterministic hazard model: a seeded LCG picks severities so every run with the same seed is identical. */
export function forecast(seed: number, regionIds: string[]): Hazard[] {
  let s = seed >>> 0;
  const next = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const kinds: Hazard["kind"][] = ["blizzard", "ice-storm", "high-winds"];
  return regionIds.map((regionId) => ({ regionId, kind: kinds[Math.floor(next() * 3)]!, severity: 3 + Math.floor(next() * 3) }));
}

// ---------- Reindeer Operations ----------
export function teamCapacity(team: Reindeer[] = REINDEER, minReadiness = 0.8) {
  const ready = team.filter((r) => r.readiness >= minReadiness);
  const resting = team.filter((r) => r.readiness < minReadiness);
  return { ready, resting, loadUnits: ready.reduce((n, r) => n + r.maxLoadUnits, 0) };
}

// ---------- Sleigh Logistics ----------
/** Deliveries run east to west following midnight; hazardous regions are routed via a safe waypoint. */
export function planRoutes(hazards: Hazard[], safetyThreshold: number, teamLabel = "Team Blitzen"): RouteState[] {
  const ordered = [...REGIONS].sort((a, b) => b.timezoneOffset - a.timezoneOffset);
  let eta = 0;
  return ordered.map((reg) => {
    const h = hazards.find((x) => x.regionId === reg.id);
    eta += 38;
    if (h && h.severity >= safetyThreshold) {
      eta += 22;
      return { regionId: reg.id, status: "rerouted", via: [waypointFor(reg.id)], team: teamLabel, etaMinutes: eta };
    }
    if (h) return { regionId: reg.id, status: "delayed", via: [], team: teamLabel, etaMinutes: (eta += 9) };
    return { regionId: reg.id, status: "scheduled", via: [], team: teamLabel, etaMinutes: eta };
  });
}

export function waypointFor(regionId: string): string {
  const map: Record<string, string> = { JP: "Sapporo corridor", AU: "Brisbane corridor", DE: "Copenhagen corridor", UK: "Dublin corridor", "US-E": "Atlanta corridor", NZ: "Christchurch corridor", IN: "Hyderabad corridor", KE: "Mombasa corridor", BR: "Rio corridor", "US-W": "Portland corridor", CA: "Edmonton corridor", AK: "Fairbanks corridor" };
  return map[regionId] ?? "polar corridor";
}

// ---------- Santa Commander ----------
/**
 * Chooses between competing recommendations. Doctrine retrieved from shared memory
 * (e.g. "safety overrides schedule") changes the weighting, so prior decisions influence this one.
 */
export function arbitrate(recs: Recommendation[], doctrine: { safetyFirst: boolean }): { chosen: Recommendation; rejected: Recommendation[] } {
  const scored = recs.map((r) => ({ r, s: r.priority + (doctrine.safetyFirst && /safety|reroute/i.test(r.option) ? 10 : 0) }));
  scored.sort((a, b) => b.s - a.s || a.r.agentId.localeCompare(b.r.agentId));
  return { chosen: scored[0]!.r, rejected: scored.slice(1).map((x) => x.r) };
}

// ---------- Memory & Context: conflict resolution ----------
export const AUTHORITY: Record<string, string> = {
  weather: "weather-intel",
  route: "sleigh-logistics",
  inventory: "workshop-ops",
  recipient: "gift-intelligence",
  reindeer: "reindeer-ops",
  doctrine: "santa-commander",
  decision: "santa-commander",
};

/** Resolution policy: the domain's authoritative agent wins; otherwise the newer version wins. */
export function resolveConflict<T extends { agentId: string; version: number; key: string }>(a: T, b: T): { winner: T; rule: string } {
  const domain = a.key.split(":")[0] ?? "";
  const auth = AUTHORITY[domain];
  if (auth && a.agentId !== b.agentId) {
    if (a.agentId === auth) return { winner: a, rule: `authority: ${auth} owns '${domain}' context` };
    if (b.agentId === auth) return { winner: b, rule: `authority: ${auth} owns '${domain}' context` };
  }
  return b.version >= a.version ? { winner: b, rule: "recency: higher version wins" } : { winner: a, rule: "recency: higher version wins" };
}
