import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Self-hosting checks against the real HTTP server (dev backend, never Meko).
const PORT = 4799;
const BASE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), "santaops-srv-"));
const STATE = join(dir, "state.json");
let proc: ChildProcess;

async function start(extra: Record<string, string> = {}) {
  proc = spawn(process.execPath, existsSync("dist/server/local.js") && process.env.SANTAOPS_TEST_DIST ? ["dist/server/local.js"] : ["--import", "tsx", "src/server/local.ts"], {
    env: { ...process.env, PORT: String(PORT), SANTAOPS_CONTEXT_BACKEND: "dev", SANTAOPS_DEV_FILE: join(dir, "dev.json"), SANTAOPS_TRUST_PROXY: "cloudflare", SANTAOPS_STATE_FILE: STATE, SANTAOPS_RUN_COOLDOWN_MS: "0", SANTAOPS_CLIENT_COOLDOWN_MS: "600000", SANTAOPS_DAILY_RUN_CAP: "2", SANTAOPS_OPERATOR_TOKEN: "", SANTAOPS_LOG: "silent", ...extra },
    stdio: "ignore",
    windowsHide: true,
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/api/healthz`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}
async function stop() {
  if (!proc || proc.exitCode !== null) return;
  const done = new Promise((r) => proc.once("exit", r));
  proc.kill();
  await done;
}
const run = (ip: string) => fetch(`${BASE}/api/missions`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify({ scenarioId: "duplicate-gifts" }) });

describe("self-hosted server", () => {
  beforeAll(() => start(), 20_000);
  afterAll(stop);

  it("redirects plain-HTTP Cloudflare visitors to HTTPS and serves HTTPS visitors", async () => {
    const http = await fetch(`${BASE}/api/health?x=1`, { redirect: "manual", headers: { "cf-visitor": '{"scheme":"http"}' } });
    expect(http.status).toBe(301);
    expect(http.headers.get("location")).toMatch(/^https:\/\/127\.0\.0\.1:\d+\/api\/health\?x=1$/);
    const https = await fetch(`${BASE}/recordings/bootstrap.json`, { headers: { "cf-visitor": '{"scheme":"https"}' } });
    expect(https.status).toBe(200);
    const snap = await https.json();
    expect(snap.agents).toHaveLength(8);
    expect(snap.scenarios).toHaveLength(7);
    expect(snap.backend.live).toBe(false);
  });
  it("returns 404 for directory paths instead of crashing", async () => {
    expect((await fetch(`${BASE}/vendor`)).status).toBe(404);
    expect((await fetch(`${BASE}/vendor/`)).status).toBe(404);
    expect((await fetch(`${BASE}/api/healthz`)).status).toBe(200);
  });

  it("liveness does not need Meko and reports counters", async () => {
    const h = await (await fetch(`${BASE}/api/healthz`)).json();
    expect(h.ok).toBe(true);
    expect(h.dailyCap).toBe(2);
  });

  it("applies the per-client cooldown per Cloudflare visitor, not per tunnel", async () => {
    expect((await run("203.0.113.10")).status).toBe(200);
    expect((await run("203.0.113.10")).status).toBe(429);
    expect((await run("203.0.113.11")).status).toBe(200);
  }, 60_000);

  it("keeps the daily cap across a restart", async () => {
    expect(existsSync(STATE)).toBe(true);
    expect(JSON.parse(readFileSync(STATE, "utf8")).n).toBe(2);
    await stop();
    await start();
    const r = await run("203.0.113.12");
    expect(r.status).toBe(429);
    expect((await r.json()).error).toBe("daily_cap");
  }, 60_000);
});
