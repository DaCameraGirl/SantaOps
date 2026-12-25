import { randomUUID } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createContextStore } from "../context/factory.js";
import type { ContextStore } from "../context/store.js";
import { Mission } from "../agents/runtime.js";
import { SCENARIOS, scenarioById } from "../agents/scenarios.js";
import { RunScenarioRequest, type MissionResult } from "../core/types.js";
import { AGENT_PROFILES } from "../agents/profiles.js";
import { log } from "../core/log.js";
import { INVENTORY, NORTH_POLE, RECIPIENTS, REGIONS, REINDEER } from "../core/data.js";

let store: ContextStore | null = null;
const getStore = () => (store ??= createContextStore());

let running = false;
let lastRunAt = 0;
let runsToday = { day: "", n: 0 };
const recent: MissionResult[] = [];

const COOLDOWN_MS = Number(process.env.SANTAOPS_RUN_COOLDOWN_MS ?? 20_000);
const DAILY_CAP = Number(process.env.SANTAOPS_DAILY_RUN_CAP ?? 40);

export interface ApiResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

function json(status: number, body: unknown, correlationId: string): ApiResponse {
  return { status, body, headers: { "content-type": "application/json", "x-correlation-id": correlationId, "cache-control": "no-store" } };
}

export async function handleApi(method: string, path: string, rawBody: string | undefined): Promise<ApiResponse> {
  const cid = randomUUID();
  const t0 = performance.now();
  try {
    const res = await route(method, path, rawBody, cid);
    log.info("api", { cid, method, path, status: res.status, ms: Math.round(performance.now() - t0) });
    return res;
  } catch (e) {
    log.error("api.error", { cid, method, path, error: (e as Error).message });
    return json(500, { error: "internal_error", message: (e as Error).message, correlationId: cid }, cid);
  }
}

async function route(method: string, path: string, rawBody: string | undefined, cid: string): Promise<ApiResponse> {
  if (method === "GET" && path === "/api/health") {
    const status = await getStore().status();
    return json(200, { ok: true, backend: status, running, agents: AGENT_PROFILES, limits: { cooldownMs: COOLDOWN_MS, dailyCap: DAILY_CAP, runsToday: runsToday.n } }, cid);
  }
  if (method === "GET" && path === "/api/scenarios") {
    return json(200, SCENARIOS.map(({ id, title, description }) => ({ id, title, description })), cid);
  }
  if (method === "GET" && path === "/api/world") {
    return json(200, { northPole: NORTH_POLE, regions: REGIONS, recipients: RECIPIENTS, inventory: INVENTORY, reindeer: REINDEER, synthetic: true }, cid);
  }
  if (method === "GET" && path === "/api/missions/recent") {
    return json(200, recent.slice(-5), cid);
  }
  if (method === "GET" && path === "/api/memory") {
    const records = await getStore().listAll("memory-context");
    return json(200, { backend: getStore().mode, count: records.length, records: records.slice(-300) }, cid);
  }
  if (method === "GET" && path === "/api/benchmark") {
    const f = join(process.cwd(), "benchmarks", "results.json");
    if (!existsSync(f)) return json(404, { error: "no_benchmark", message: "Run npm run bench" }, cid);
    return json(200, JSON.parse(readFileSync(f, "utf8")), cid);
  }
  if (method === "POST" && path === "/api/missions") {
    let parsed: RunScenarioRequest;
    try {
      parsed = RunScenarioRequest.parse(JSON.parse(rawBody || "{}"));
    } catch (e) {
      return json(400, { error: "invalid_request", message: (e as Error).message, correlationId: cid }, cid);
    }
    const def = scenarioById(parsed.scenarioId);
    if (!def) return json(404, { error: "unknown_scenario", correlationId: cid }, cid);
    if (running) return json(409, { error: "mission_in_progress", correlationId: cid }, cid);
    const now = Date.now();
    const day = new Date().toISOString().slice(0, 10);
    if (runsToday.day !== day) runsToday = { day, n: 0 };
    if (now - lastRunAt < COOLDOWN_MS) return json(429, { error: "cooldown", retryAfterMs: COOLDOWN_MS - (now - lastRunAt), correlationId: cid }, cid);
    if (runsToday.n >= DAILY_CAP) return json(429, { error: "daily_cap", message: "Live run budget for today is used; view recorded runs instead.", correlationId: cid }, cid);
    running = true;
    lastRunAt = now;
    runsToday.n++;
    try {
      const m = new Mission(getStore(), { scenarioId: def.id, seed: parsed.seed ?? 2026, missionId: `M-${def.id.slice(0, 8)}-${now.toString(36)}` });
      await m.init();
      await def.run(m);
      const result = await m.finish();
      recent.push(result);
      if (recent.length > 10) recent.shift();
      return json(200, result, cid);
    } finally {
      running = false;
    }
  }
  return json(404, { error: "not_found", correlationId: cid }, cid);
}
