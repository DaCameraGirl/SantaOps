import { RECIPIENTS, giftBySku, regionById } from "../core/data.js";
import type { AgentId, Recommendation, SearchHit } from "../core/types.js";
import { arbitrate, findDuplicates, findIncompatible, findShortages, forecast, planRoutes, proposeAlternative, teamCapacity, waypointFor, type Hazard } from "./logic.js";
import type { AgentSession, Mission } from "./runtime.js";

export interface ScenarioDef {
  id: string;
  title: string;
  description: string;
  run: (m: Mission) => Promise<void>;
}

const DOCTRINE_KEY = "doctrine:storm-policy";
const DOCTRINE_TEXT = "Safety overrides schedule: reroute any region whose hazard severity is 4 or higher, and never fly a reindeer below 0.8 readiness.";

/** Retrieval that tolerates Meko's asynchronous indexing: retries a few times until the predicate holds. */
async function recall(s: AgentSession, m: Mission, query: string, task: string, corr: string, ok: (h: SearchHit[]) => boolean) {
  const tries = m.store.mode === "meko" ? 6 : 1;
  let hits: SearchHit[] = [];
  for (let i = 0; i < tries; i++) {
    hits = await s.retrieve(query, task, corr);
    if (ok(hits)) break;
    await new Promise((r) => setTimeout(r, 2500));
  }
  return hits;
}

async function establishDoctrine(m: Mission, corr: string) {
  const santa = m.agent("santa-commander");
  const hits = await santa.retrieve("storm policy doctrine safety overrides schedule", "Load command doctrine before the mission.", corr);
  const kb = santa.lastKnowledge.filter((k) => /NP-SAFE/.test(k.section)).map((k) => `kb:${k.id}`);
  if (kb.length) m.emit("decision", "santa-commander", `Handbook ${santa.lastKnowledge[0]!.section.split(" ")[0]} retrieved from the Meko knowledge base`, { correlationId: corr, data: { influencedBy: kb } });
  const found = hits.find((h) => h.record.key === DOCTRINE_KEY);
  if (found) {
    m.emit("decision", "santa-commander", `Doctrine recalled from a previous mission (${found.record.missionId}, v${found.record.version})`, { correlationId: corr, data: { influencedBy: [found.record.id] } });
    return { safetyFirst: true, ids: [found.record.id, ...kb] };
  }
  const rec = m.latest(DOCTRINE_KEY) ?? (await santa.remember(DOCTRINE_KEY, "decision", DOCTRINE_TEXT, ["commander-standing-order"], corr));
  return { safetyFirst: true, ids: [...(rec ? [rec.id] : []), ...kb] };
}

function hazardsFor(m: Mission): Hazard[] {
  const h = forecast(m.opts.seed, ["JP", "AU", "DE"]);
  h[0] = { regionId: "JP", kind: "blizzard", severity: 5 };
  return h;
}

async function giftPhase(m: Mission, corr: string) {
  const gift = m.agent("gift-intelligence");
  await gift.retrieve("recipient preferences gift constraints delivered history", "Validate the gift manifest against known preferences.", corr);
  const shortages = findShortages(RECIPIENTS);
  for (const s of shortages) {
    m.emit("inventory.shortage", "gift-intelligence", `${giftBySku(s.sku).name}: need ${s.need}, stock ${s.stock}`, { correlationId: corr, toAgent: "workshop-ops", data: s });
    await gift.remember(`inventory:${s.sku}:shortage`, "fact", `Shortage: ${s.sku} demand ${s.need} exceeds stock ${s.stock}.`, ["manifest-scan"], corr, "workshop-ops");
  }
  const incompatible = findIncompatible(RECIPIENTS);
  for (const x of incompatible) {
    const r = RECIPIENTS.find((y) => y.id === x.recipientId)!;
    await gift.remember(`recipient:${r.id}:constraint`, "preference", `${r.alias} (${r.id}) has constraint ${r.constraints.join(", ")}; ${x.sku} is incompatible.`, ["recipient-profile"], corr, "workshop-ops");
  }
  m.emit("handoff", "gift-intelligence", `Handed ${shortages.length} shortage(s) and ${incompatible.length} incompatibility(ies) to Workshop`, { correlationId: corr, toAgent: "workshop-ops" });
  return { shortages, incompatible };
}

async function workshopPhase(m: Mission, corr: string) {
  const ws = m.agent("workshop-ops");
  const hits = await ws.retrieve("inventory shortage recipient constraint incompatible gift compatibility policy", "Find replacements for short or incompatible gifts.", corr);
  const policy = ws.lastKnowledge.filter((k) => /NP-GIFT/.test(k.section)).map((k) => `kb:${k.id}`);
  const reserved = new Map<string, number>();
  const affected = new Set<string>();
  for (const h of hits) {
    const mm = h.record.key.match(/^recipient:(R-\d+):constraint$/);
    if (mm) affected.add(mm[1]!);
    const sm = h.record.key.match(/^inventory:([a-z-]+):shortage$/);
    if (sm) for (const r of RECIPIENTS.filter((x) => x.wishlist.includes(sm[1]!)).slice(giftBySku(sm[1]!).stock)) affected.add(r.id);
  }
  for (const id of [...affected].sort()) {
    const r = RECIPIENTS.find((x) => x.id === id)!;
    const alt = proposeAlternative(r.wishlist[0]!, r, reserved);
    if (!alt) continue;
    m.emit("recommendation", "workshop-ops", `Replace ${r.wishlist[0]} with ${alt.sku} for ${r.alias} (${r.id})`, { correlationId: corr, toAgent: "gift-intelligence", data: { recipientId: r.id, from: r.wishlist[0], to: alt.sku } });
    await ws.remember(`recipient:${r.id}:gift`, "decision", `${r.alias} (${r.id}) receives ${alt.sku} instead of ${r.wishlist[0]}.`, [...hits.filter((h) => h.record.key.includes(r.id) || h.record.key.includes(r.wishlist[0]!)).map((h) => h.record.id), ...policy], corr, "gift-intelligence");
  }
  return affected;
}

async function weatherPhase(m: Mission, corr: string) {
  const wx = m.agent("weather-intel");
  await wx.retrieve("weather hazards storms previous regions", "Compare the new forecast with known hazards.", corr);
  const hazards = hazardsFor(m);
  const hazardIds: string[] = [];
  for (const h of hazards) {
    m.emit("weather.hazard", "weather-intel", `${h.kind} severity ${h.severity} over ${regionById(h.regionId).name}`, { correlationId: corr, regionId: h.regionId, toAgent: "sleigh-logistics", data: { ...h } });
    const rec = await wx.remember(`weather:${h.regionId}`, "event", `${h.kind} severity ${h.severity} over ${h.regionId}.`, ["simulated-forecast-seed-" + m.opts.seed], corr, "sleigh-logistics");
    if (rec) hazardIds.push(rec.id);
  }
  m.emit("handoff", "weather-intel", "Disruption bulletin sent to Logistics and Command", { correlationId: corr, toAgent: "santa-commander" });
  return { hazards, hazardIds };
}

async function logisticsPhase(m: Mission, corr: string, hazards: Hazard[]) {
  const sl = m.agent("sleigh-logistics");
  const hits = await sl.retrieve("weather hazard storm severity doctrine reroute policy", "Recalculate delivery routes for current conditions.", corr);
  const threshold = hits.some((h) => h.record.key === DOCTRINE_KEY) || m.latest(DOCTRINE_KEY) ? 4 : 6;
  m.routes = planRoutes(hazards, threshold);
  for (const r of m.routes.filter((x) => x.status !== "scheduled")) m.emit("route.update", "sleigh-logistics", `${regionById(r.regionId).name}: ${r.status}${r.via.length ? " via " + r.via.join(", ") : ""}, ETA +${r.etaMinutes}m`, { correlationId: corr, regionId: r.regionId, data: { ...r } });
  await sl.remember("route:plan", "decision", `Route plan: ${m.routes.filter((r) => r.status === "rerouted").map((r) => `${r.regionId} via ${r.via[0]}`).join("; ") || "no reroutes"}.`, hits.map((h) => h.record.id), corr, "reindeer-ops");
  return hits;
}

async function reindeerPhase(m: Mission, corr: string) {
  const rd = m.agent("reindeer-ops");
  await rd.retrieve("reindeer readiness rest capacity route plan load", "Assign teams that respect rest requirements.", corr);
  const cap = teamCapacity();
  const demand = 950;
  const short = demand - cap.loadUnits;
  m.emit("recommendation", "reindeer-ops", `${cap.resting.map((r) => r.name).join(", ")} must rest; capacity ${cap.loadUnits}/${demand} load units`, { correlationId: corr, toAgent: "sleigh-logistics", data: { resting: cap.resting.map((r) => r.name), capacity: cap.loadUnits, demand } });
  await rd.remember("reindeer:capacity", "constraint", `${cap.resting.map((r) => r.name).join(", ")} resting; capacity ${cap.loadUnits} of ${demand} load units (shortfall ${Math.max(0, short)}).`, ["readiness-roster"], corr, "sleigh-logistics");
  return { cap, short };
}

async function commandPhase(m: Mission, corr: string, doctrine: { safetyFirst: boolean; ids: string[] }, short: number) {
  const santa = m.agent("santa-commander");
  const hits = await santa.retrieve("doctrine storm policy decision reroute reindeer capacity", "Arbitrate competing recommendations.", corr);
  const recs: Recommendation[] = [
    { agentId: "sleigh-logistics", subject: "JP storm", option: "Hold schedule: fly direct through the Tokyo blizzard", rationale: "Keeps ETA for 6,100 households", priority: 7, evidence: [] },
    { agentId: "weather-intel", subject: "JP storm", option: `Safety reroute via ${waypointFor("JP")} (+22 min)`, rationale: "Severity 5 blizzard", priority: 5, evidence: hits.filter((h) => h.record.key.startsWith("weather:")).map((h) => h.record.id) },
    { agentId: "reindeer-ops", subject: "JP storm", option: "Rest Comet and fly 8-reindeer team with a second run", rationale: `Capacity shortfall ${Math.max(0, short)}`, priority: 6, evidence: hits.filter((h) => h.record.key.startsWith("reindeer:")).map((h) => h.record.id) },
  ];
  for (const r of recs) m.emit("recommendation", r.agentId, r.option, { correlationId: corr, toAgent: "santa-commander", data: { ...r } });
  const { chosen, rejected } = arbitrate(recs, doctrine);
  const influencedBy = [...new Set([...doctrine.ids, ...hits.filter((h) => h.record.key === DOCTRINE_KEY).map((h) => h.record.id), ...chosen.evidence])];
  const explanation = `Chose "${chosen.option}" from ${chosen.agentId}. Doctrine "${DOCTRINE_TEXT.split(":")[0]}" retrieved from shared memory outweighed schedule priority. Reindeer rest is a hard constraint, so the second run is approved alongside.`;
  m.decisions.push({ id: `${m.opts.missionId}-D1`, subject: chosen.subject, chosen, rejected, explanation, influencedBy, correlationId: corr });
  m.emit("decision", "santa-commander", `APPROVED: ${chosen.option}`, { correlationId: corr, data: { influencedBy, rejected: rejected.map((r) => r.option) } });
  await santa.remember("decision:jp-storm", "decision", `Approved ${chosen.option}; rejected ${rejected.map((r) => r.option).join(" | ")}. Comet rests; second run approved.`, influencedBy, corr);
  return chosen;
}

async function propagate(m: Mission, corr: string, to: AgentId[]) {
  for (const a of to) m.emit("handoff", "memory-context", `Shared context update pushed: decision:jp-storm`, { correlationId: corr, toAgent: a });
  const sl = m.agent("sleigh-logistics");
  const hits = await recall(sl, m, "decision jp storm approved reroute", "Confirm the approved route change.", corr, (h) => h.some((x) => x.record.key === "decision:jp-storm"));
  if (hits.some((h) => h.record.key === "decision:jp-storm")) m.routes = m.routes.map((r) => (r.regionId === "JP" ? { ...r, status: "rerouted", via: [waypointFor("JP")] } : r));
}

async function auditPhase(m: Mission, corr: string) {
  const au = m.agent("audit-compliance");
  await au.retrieve("decision evidence route plan doctrine", "Verify decisions are evidenced and consistent.", corr);
  for (const d of m.decisions) {
    if (d.influencedBy.length === 0) m.consistencyIssues.push(`${d.id} has no supporting evidence`);
  }
  const jp = m.routes.find((r) => r.regionId === "JP");
  const approved = m.decisions.find((d) => d.subject === "JP storm");
  if (approved && /reroute/i.test(approved.chosen.option) && jp?.status !== "rerouted") m.consistencyIssues.push("JP route does not reflect the approved reroute");
  const text = m.decisions.map((d) => d.explanation).join(" ") || "No command decisions in this scenario.";
  m.emit("audit", "audit-compliance", m.consistencyIssues.length ? `Audit found ${m.consistencyIssues.length} issue(s)` : "Audit passed: every decision is evidenced and reflected in routes", { correlationId: corr, data: { explanation: text, issues: m.consistencyIssues, decisions: m.decisions.map((d) => ({ id: d.id, influencedBy: d.influencedBy })) } });
  const report = [
    `# SantaOps audit report: ${m.opts.missionId}`, `Scenario: ${m.opts.scenarioId}`, `Result: ${m.consistencyIssues.length ? "ISSUES" : "CONSISTENT"}`, "",
    ...m.decisions.flatMap((d) => [`## ${d.subject}`, `Chosen: ${d.chosen.option} (${d.chosen.agentId})`, ...d.rejected.map((r) => `Rejected: ${r.option} (${r.agentId})`), `Why: ${d.explanation}`, `Evidence: ${d.influencedBy.join(", ")}`, ""]),
    "## Event trace", ...m.events.map((e) => `- ${e.simTime} [${e.correlationId}] ${e.agentId} ${e.type}: ${e.summary}`),
  ].join("\n");
  const art = await au.resilient("artifact_put", () => m.store.putArtifact({ agentId: "audit-compliance", sessionId: au.sessionId, filename: `audit-${m.opts.missionId}.md`, content: report }), null);
  if (art) m.emit("artifact.store", "audit-compliance", `Audit report stored as datapack artifact (sha256 ${art.contentHash.slice(0, 12)}…)`, { correlationId: corr, data: { ...art, filename: `audit-${m.opts.missionId}.md` } });
  await au.remember(`audit:${m.opts.scenarioId}`, "fact", `Audit of ${m.opts.missionId}: ${m.consistencyIssues.length ? m.consistencyIssues.join("; ") : "consistent"}. ${text}`.slice(0, 900), m.decisions.flatMap((d) => d.influencedBy), corr);
}

async function restartProof(m: Mission, corr: string, agent: AgentId, query: string, key: string) {
  const s = m.restart(agent);
  const hits = await recall(s, m, query, "Resume after restart with no local state.", corr, (h) => h.some((x) => x.record.key === key));
  const found = hits.find((h) => h.record.key === key);
  m.emit("context.retrieve", agent, found ? `Restarted session recalled ${key} v${found.record.version} from the shared datapack` : `Restarted session could not find ${key}`, { correlationId: corr, data: { restartRecall: Boolean(found), key, recordId: found?.record.id } });
  return Boolean(found);
}

export const SCENARIOS: ScenarioDef[] = [
  {
    id: "global-delivery",
    title: "Christmas Eve Global Delivery",
    description: "Shortage, replacement gifts, a severe Tokyo blizzard, reroutes, a reindeer capacity constraint, Santa's arbitration, audit, and recall after a Logistics restart.",
    run: async (m) => {
      const c = m.newCorrelation();
      m.emit("mission.start", "santa-commander", "Global delivery operation initiated", { correlationId: c });
      const doctrine = await establishDoctrine(m, c);
      m.emit("handoff", "santa-commander", "Manifest validation delegated", { correlationId: c, toAgent: "gift-intelligence" });
      await giftPhase(m, m.newCorrelation());
      await workshopPhase(m, m.newCorrelation());
      const c2 = m.newCorrelation();
      const { hazards } = await weatherPhase(m, c2);
      await logisticsPhase(m, c2, hazards);
      const { short } = await reindeerPhase(m, c2);
      const c3 = m.newCorrelation();
      await commandPhase(m, c3, doctrine, short);
      await propagate(m, c3, ["sleigh-logistics", "reindeer-ops", "weather-intel", "gift-intelligence"]);
      await auditPhase(m, c3);
      await restartProof(m, m.newCorrelation(), "sleigh-logistics", "decision jp storm approved reroute", "decision:jp-storm");
      m.emit("mission.complete", "santa-commander", "Mission complete", { correlationId: c3 });
    },
  },
  {
    id: "conflicting-intel",
    title: "Conflicting Weather Intelligence",
    description: "Logistics reports clear skies over Berlin from a stale feed while Weather Intelligence reports an ice storm. Memory & Context resolves the conflict by domain authority.",
    run: async (m) => {
      const c = m.newCorrelation();
      m.emit("mission.start", "santa-commander", "Berlin corridor verification", { correlationId: c });
      const sl = m.agent("sleigh-logistics");
      const wx = m.agent("weather-intel");
      await sl.remember("weather:DE", "event", "clear skies over DE (stale feed).", ["logistics-cached-feed"], c);
      await wx.remember("weather:DE", "event", "ice-storm severity 4 over DE.", ["simulated-radar"], c, "sleigh-logistics");
      await sl.remember("weather:DE", "event", "clear skies over DE (stale feed, retry).", ["logistics-cached-feed"], c);
      m.routes = planRoutes([{ regionId: "DE", kind: "ice-storm", severity: 4 }], 4);
      m.emit("route.update", "sleigh-logistics", `Berlin Sector rerouted via ${waypointFor("DE")} after conflict resolution`, { correlationId: c, regionId: "DE" });
      await auditPhase(m, c);
      m.emit("mission.complete", "santa-commander", "Conflict resolved", { correlationId: c });
    },
  },
  {
    id: "agent-failure",
    title: "Weather Agent Failure",
    description: "Weather Intelligence times out repeatedly. The system retries, marks it degraded, and Logistics falls back to the last known hazards in shared memory.",
    run: async (m) => {
      const c = m.newCorrelation();
      m.opts.failures = { "weather-intel": 3 };
      m.emit("mission.start", "santa-commander", "Routine re-forecast", { correlationId: c });
      const wx = m.agent("weather-intel");
      const res = await wx.resilient("forecast", async () => hazardsFor(m), null);
      const sl = m.agent("sleigh-logistics");
      const hits = await sl.retrieve("weather hazard storm severity", "Plan with last known weather.", c);
      const fallback: Hazard[] = res ?? hits.filter((h) => h.record.key.startsWith("weather:")).map((h) => {
        const sev = Number(h.record.text.match(/severity (\d)/)?.[1] ?? 3);
        return { regionId: h.record.key.split(":")[1]!, kind: "blizzard" as const, severity: sev };
      });
      m.emit("decision", "sleigh-logistics", `Planning with ${fallback.length} hazard(s) recovered from shared memory (weather agent degraded)`, { correlationId: c, data: { fromMemory: res === null } });
      m.routes = planRoutes(fallback, 4);
      await sl.remember("route:plan", "decision", `Degraded-mode route plan from remembered hazards: ${fallback.map((h) => h.regionId).join(", ") || "none"}.`, hits.map((h) => h.record.id), c);
      await auditPhase(m, c);
      m.emit("mission.complete", "santa-commander", "Recovered from agent failure", { correlationId: c });
    },
  },
  {
    id: "duplicate-gifts",
    title: "Duplicate Gift Detection",
    description: "A manifest assigns Maya the telescope twice, and Felix's train set was already delivered in a prior mission. Gift Intelligence catches both using shared memory.",
    run: async (m) => {
      const c = m.newCorrelation();
      m.emit("mission.start", "santa-commander", "Manifest de-duplication", { correlationId: c });
      const gift = m.agent("gift-intelligence");
      await gift.remember("recipient:R-06:delivered", "fact", "Felix (R-06) already received train-set-deluxe in mission 2025-final.", ["delivery-ledger-2025"], c);
      const hits = await recall(gift, m, "recipient delivered already received", "Check the manifest for duplicates.", c, (h) => h.some((x) => x.record.key === "recipient:R-06:delivered"));
      const delivered = hits.filter((h) => h.record.key.endsWith(":delivered")).map((h) => ({ recipientId: h.record.key.split(":")[1]!, sku: h.record.text.match(/received ([a-z-]+)/)?.[1] ?? "" }));
      const dups = findDuplicates([{ recipientId: "R-09", sku: "telescope-kit" }, { recipientId: "R-09", sku: "telescope-kit" }, { recipientId: "R-06", sku: "train-set-deluxe" }], delivered);
      for (const d of dups) {
        m.emit("recommendation", "gift-intelligence", `Duplicate: ${d.recipientId} ${d.sku} (${d.reason})`, { correlationId: c, toAgent: "workshop-ops", data: d });
        await gift.remember(`recipient:${d.recipientId}:duplicate`, "fact", `Removed duplicate ${d.sku} for ${d.recipientId}: ${d.reason}.`, hits.map((h) => h.record.id), c, "workshop-ops");
      }
      await auditPhase(m, c);
      m.emit("mission.complete", "santa-commander", `${dups.length} duplicate(s) removed`, { correlationId: c });
    },
  },
  {
    id: "preference-change",
    title: "Changing Recipient Preference",
    description: "Greta changes her wish from the chemistry lab to a crystal garden mid-mission. The preference is versioned, the old version is superseded, and Workshop picks up only the latest.",
    run: async (m) => {
      const c = m.newCorrelation();
      m.emit("mission.start", "santa-commander", "Preference update window", { correlationId: c });
      const gift = m.agent("gift-intelligence");
      await gift.remember("recipient:R-07:preference", "preference", "Greta (R-07) wishes for chemistry-lab.", ["letter-2026-12-01"], c);
      await gift.remember("recipient:R-07:preference", "preference", "Greta (R-07) now wishes for crystal-garden.", ["letter-2026-12-20"], c, "workshop-ops");
      const ws = m.agent("workshop-ops");
      const hits = await recall(ws, m, "Greta R-07 preference wishes", "Build the current gift for R-07.", c, (h) => h.some((x) => x.record.key === "recipient:R-07:preference" && x.record.version >= 2));
      const latest = hits.filter((h) => h.record.key === "recipient:R-07:preference").sort((a, b) => b.record.version - a.record.version)[0];
      m.emit("decision", "workshop-ops", latest ? `Building ${latest.record.text.match(/(chemistry-lab|crystal-garden)/)?.[1]} for R-07 (preference v${latest.record.version})` : "Preference not found", { correlationId: c, data: { version: latest?.record.version } });
      await auditPhase(m, c);
      m.emit("mission.complete", "santa-commander", "Preference change applied", { correlationId: c });
    },
  },
  {
    id: "emergency-reroute",
    title: "Emergency Airspace Closure",
    description: "Mid-flight, Sydney airspace closes. Logistics reroutes in flight, Reindeer Ops checks rest limits, and Santa approves using the stored safety doctrine.",
    run: async (m) => {
      const c = m.newCorrelation();
      m.emit("mission.start", "santa-commander", "In-flight emergency", { correlationId: c });
      const doctrine = await establishDoctrine(m, c);
      const wx = m.agent("weather-intel");
      m.emit("weather.hazard", "weather-intel", "Airspace closure over Sydney Sector", { correlationId: c, regionId: "AU", toAgent: "sleigh-logistics" });
      await wx.remember("weather:AU", "event", "airspace-closure severity 5 over AU.", ["simulated-atc-notice"], c, "sleigh-logistics");
      m.routes = planRoutes([{ regionId: "AU", kind: "airspace-closure", severity: 5 }], 4);
      m.emit("route.update", "sleigh-logistics", `Sydney Sector rerouted via ${waypointFor("AU")}`, { correlationId: c, regionId: "AU" });
      const { short } = await reindeerPhase(m, c);
      const santa = m.agent("santa-commander");
      const { chosen, rejected } = arbitrate([
        { agentId: "sleigh-logistics", subject: "AU closure", option: `Emergency reroute via ${waypointFor("AU")}`, rationale: "Closure", priority: 6, evidence: [] },
        { agentId: "reindeer-ops", subject: "AU closure", option: "Continue direct to save time", rationale: `shortfall ${short}`, priority: 7, evidence: [] },
      ], doctrine);
      m.decisions.push({ id: `${m.opts.missionId}-D1`, subject: "AU closure", chosen, rejected, explanation: `Doctrine from shared memory prioritised safety: ${chosen.option}.`, influencedBy: doctrine.ids, correlationId: c });
      m.emit("decision", "santa-commander", `APPROVED: ${chosen.option}`, { correlationId: c, data: { influencedBy: doctrine.ids } });
      await santa.remember("decision:au-closure", "decision", `Approved ${chosen.option}.`, doctrine.ids, c);
      await auditPhase(m, c);
      m.emit("mission.complete", "santa-commander", "Emergency handled", { correlationId: c });
    },
  },
  {
    id: "restart-recall",
    title: "Cold Restart Recall",
    description: "Every agent starts a brand-new session with no local state and recovers prior decisions, preferences and doctrine from the shared datapack. Run after another scenario.",
    run: async (m) => {
      const c = m.newCorrelation();
      m.emit("mission.start", "santa-commander", "Cold restart of all agents", { correlationId: c });
      const checks: [AgentId, string, string][] = [
        ["santa-commander", "storm policy doctrine safety", DOCTRINE_KEY],
        ["sleigh-logistics", "decision jp storm approved reroute", "decision:jp-storm"],
        ["workshop-ops", "Greta R-07 preference wishes", "recipient:R-07:preference"],
        ["gift-intelligence", "recipient delivered already received", "recipient:R-06:delivered"],
      ];
      let ok = 0;
      for (const [a, q, k] of checks) if (await restartProof(m, c, a, q, k)) ok++;
      m.emit("audit", "audit-compliance", `Cold restart recalled ${ok}/${checks.length} prior context keys`, { correlationId: c, data: { recalled: ok, total: checks.length } });
      m.emit("mission.complete", "santa-commander", "Restart recall complete", { correlationId: c });
    },
  },
];

export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id);
