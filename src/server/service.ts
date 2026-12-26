import { randomUUID, timingSafeEqual, createHash } from "node:crypto";
import { readFileSync, existsSync, writeFileSync, renameSync } from "node:fs";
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
/** Daily live-run counter. Persisted when SANTAOPS_STATE_FILE is set (self-hosted), so restarts cannot reset the cap. */
const STATE_FILE = process.env.SANTAOPS_STATE_FILE ?? "";
let runsToday = { day: "", n: 0 };
if (STATE_FILE && existsSync(STATE_FILE)) {
  try { const s = JSON.parse(readFileSync(STATE_FILE, "utf8")); if (typeof s?.day === "string" && Number.isFinite(s?.n)) runsToday = { day: s.day, n: Number(s.n) }; } catch { log.warn("state.unreadable", { file: STATE_FILE }); }
}
function saveState() {
  if (!STATE_FILE) return;
  try { writeFileSync(STATE_FILE + ".tmp", JSON.stringify(runsToday)); renameSync(STATE_FILE + ".tmp", STATE_FILE); } catch (e) { log.warn("state.write_failed", { error: (e as Error).message }); }
}
const startedAt = Date.now();
const counters = { requests: 0, errors: 0, liveRuns: 0, rejected: 0 };
const recent: MissionResult[] = [];

const COOLDOWN_MS = Number(process.env.SANTAOPS_RUN_COOLDOWN_MS ?? 20_000);
const DAILY_CAP = Number(process.env.SANTAOPS_DAILY_RUN_CAP ?? 40);
const PER_CLIENT_MS = Number(process.env.SANTAOPS_CLIENT_COOLDOWN_MS ?? 120_000);
const LIVE_RUNS = (process.env.SANTAOPS_LIVE_RUNS ?? "on") !== "off";
/**
 * When set (production), live runs require this token in "x-santaops-operator". This is the quota guard
 * that holds across serverless instances and cold starts, because it needs no shared state.
 */
const OPERATOR_TOKEN = process.env.SANTAOPS_OPERATOR_TOKEN ?? "";
function operatorOk(given: string | undefined): boolean {
  if (!OPERATOR_TOKEN) return true;
  if (!given) return false;
  const a = createHash("sha256").update(given).digest(), b = createHash("sha256").update(OPERATOR_TOKEN).digest();
  return timingSafeEqual(a, b);
}
const clientLast = new Map<string, number>();

/** Small TTL cache so page views do not spend Meko calls; invalidated after every mission. */
const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

export interface ApiResponse {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

function json(status: number, body: unknown, correlationId: string): ApiResponse {
  return { status, body, headers: { "content-type": "application/json", "x-correlation-id": correlationId, "cache-control": "no-store" } };
}

export async function handleApi(method: string, path: string, rawBody: string | undefined, client = "local", operator?: string): Promise<ApiResponse> {
  const cid = randomUUID();
  const t0 = performance.now();
  try {
    counters.requests++;
    const res = await route(method, path, rawBody, cid, client, operator);
    if (res.status === 403 || res.status === 429 || res.status === 409) counters.rejected++;
    log.info("api", { cid, method, path, status: res.status, ms: Math.round(performance.now() - t0) });
    return res;
  } catch (e) {
    counters.errors++;
    log.error("api.error", { cid, method, path, error: (e as Error).message });
    return json(500, { error: "internal_error", message: (e as Error).message, correlationId: cid }, cid);
  }
}

async function route(method: string, path: string, rawBody: string | undefined, cid: string, client: string, operator?: string): Promise<ApiResponse> {
  if (method === "GET" && path === "/api/healthz") {
    // Liveness for the service monitor: never calls Meko, so monitoring spends no quota.
    return json(200, { ok: true, uptimeS: Math.round((Date.now() - startedAt) / 1000), running, runsToday: runsToday.n, dailyCap: DAILY_CAP, ...counters }, cid);
  }
  if (method === "GET" && path === "/api/health") {
    const status = await cached("status", 30_000, () => getStore().status());
    return json(200, { ok: true, backend: status, running, agents: AGENT_PROFILES, limits: { liveRuns: LIVE_RUNS, operatorRequired: Boolean(OPERATOR_TOKEN), cooldownMs: COOLDOWN_MS, clientCooldownMs: PER_CLIENT_MS, dailyCap: DAILY_CAP, runsToday: runsToday.n } }, cid);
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
    const records = await cached("memory", 120_000, () => getStore().listAll("memory-context"));
    return json(200, { backend: getStore().mode, count: records.length, records: records.slice(-300) }, cid);
  }
  if (method === "GET" && path === "/api/meko/learning") {
    const s = getStore() as any;
    if (typeof s.learningStatus !== "function") return json(200, { backend: "dev", available: false }, cid);
    try {
      const data = await cached("learning", 600_000, () => s.learningStatus());
      return json(200, { backend: "meko", available: true, data }, cid);
    } catch (e) {
      return json(200, { backend: "meko", available: false, message: (e as Error).message.slice(0, 200) }, cid);
    }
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
    if (!operatorOk(operator)) return json(403, { error: "operator_required", message: "Live Meko runs are operator-only on this deployment to protect the free-tier quota. Use the recorded live runs.", correlationId: cid }, cid);
    if (!LIVE_RUNS) return json(403, { error: "live_runs_disabled", message: "Live runs are paused to protect the Meko quota. Use the recorded live runs.", correlationId: cid }, cid);
    const lastClient = clientLast.get(client) ?? 0;
    if (Date.now() - lastClient < PER_CLIENT_MS) return json(429, { error: "client_cooldown", retryAfterMs: PER_CLIENT_MS - (Date.now() - lastClient), correlationId: cid }, cid);
    if (running) return json(409, { error: "mission_in_progress", correlationId: cid }, cid);
    const now = Date.now();
    const day = new Date().toISOString().slice(0, 10);
    if (runsToday.day !== day) runsToday = { day, n: 0 };
    if (now - lastRunAt < COOLDOWN_MS) return json(429, { error: "cooldown", retryAfterMs: COOLDOWN_MS - (now - lastRunAt), correlationId: cid }, cid);
    if (runsToday.n >= DAILY_CAP) return json(429, { error: "daily_cap", message: "Live run budget for today is used; view recorded runs instead.", correlationId: cid }, cid);
    running = true;
    lastRunAt = now;
    clientLast.set(client, now);
    runsToday.n++;
    counters.liveRuns++;
    saveState();
    try {
      const m = new Mission(getStore(), { scenarioId: def.id, seed: parsed.seed ?? 2026, missionId: `M-${def.id.slice(0, 8)}-${now.toString(36)}` });
      await m.init();
      await def.run(m);
      const result = await m.finish();
      cache.clear();
      recent.push(result);
      if (recent.length > 10) recent.shift();
      return json(200, result, cid);
    } finally {
      running = false;
    }
  }
  return json(404, { error: "not_found", correlationId: cid }, cid);
}
