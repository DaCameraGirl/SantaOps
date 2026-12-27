/**
 * Public deployment checks over the real Cloudflare path. Makes no Meko calls: live runs are refused
 * before any Meko work (operator gate), and the page loads use cached reads.
 * Usage: PUBLIC_URL=https://santaops.compassultra.com node tests/e2e/public.mjs
 */
import tls from "node:tls";

const URL_ = process.env.PUBLIC_URL ?? "https://santaops.compassultra.com";
const host = new URL(URL_).hostname;
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) failed++; };

const viaTls = URL_.startsWith("https:"); // http:// only for a private dry run through an SSH forward
if (viaTls) {
// TLS certificate presented by Cloudflare for the hostname.
const cert = await new Promise((res, rej) => {
  const s = tls.connect({ host, port: 443, servername: host }, () => { const c = s.getPeerCertificate(); res({ c, authorized: s.authorized, err: s.authorizationError }); s.end(); });
  s.on("error", rej);
});
check(cert.authorized, `TLS certificate trusted (${cert.err ?? "ok"})`);
const days = Math.round((new Date(cert.c.valid_to) - Date.now()) / 86400000);
check(days > 7, `certificate valid for ${days} more days, issuer ${cert.c.issuer?.O ?? "?"}`);

// Plain HTTP must not serve the app unencrypted.
const http = await fetch(`http://${host}/`, { redirect: "manual" }).catch((e) => ({ status: 0, e }));
check([301, 302, 307, 308].includes(http.status) || http.status === 0, `http:// redirects or refuses (${http.status})`);
}

const page = await fetch(URL_);
check(page.status === 200 && /SantaOps/.test(await page.text()), "home page served over HTTPS");
for (const [h, v] of [["x-content-type-options", "nosniff"], ["x-frame-options", "DENY"], ["referrer-policy", "no-referrer"]]) check(page.headers.get(h) === v, `header ${h}: ${page.headers.get(h)}`);
if (viaTls) check(Boolean(page.headers.get("cf-ray")), "served through Cloudflare (cf-ray present)");

const hz = await (await fetch(`${URL_}/api/healthz`)).json();
check(hz.ok === true, `liveness ok, uptime ${hz.uptimeS}s, runs today ${hz.runsToday}/${hz.dailyCap}`);
const health = await (await fetch(`${URL_}/api/health`)).json();
check(health.backend?.mode === "meko" && health.backend?.live === true, `backend LIVE MEKO (${health.backend?.datapackName})`);
check(health.limits?.operatorRequired === true, "live runs require the operator token");
check(!JSON.stringify(health).includes("mko_tkn_"), "no API key material in health output");
for (const p of ["/recordings/index.json", "/recordings/global-delivery.json", "/api/scenarios", "/api/world", "/api/memory"]) check((await fetch(URL_ + p)).status === 200, `GET ${p}`);
for (const p of ["/vendor", "/../.env", "/.env", "/app.env", "/api/nope"]) { const s = (await fetch(URL_ + p)).status; check(s === 404 || s === 400, `GET ${p} -> ${s}`); }

const post = (headers = {}) => fetch(`${URL_}/api/missions`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ scenarioId: "duplicate-gifts" }) });
check((await post()).status === 403, "anonymous live run refused (403)");
check((await post({ "x-santaops-operator": "wrong" })).status === 403, "wrong operator token refused (403)");
check((await post({ "cf-connecting-ip": "203.0.113.9" })).status === 403, "spoofed CF-Connecting-IP gains nothing (403)");
const big = await fetch(`${URL_}/api/missions`, { method: "POST", headers: { "content-type": "application/json" }, body: "x".repeat(20000) });
check(big.status === 413 || big.status === 403 || big.status === 400, `oversized body rejected (${big.status})`);
const hz2 = await (await fetch(`${URL_}/api/healthz`)).json();
check(hz2.liveRuns === hz.liveRuns && hz2.rejected >= hz.rejected + 2, `no live runs started; origin counted rejections (Cloudflare blocks the spoofed-IP request at the edge) (${hz.rejected} -> ${hz2.rejected})`);

console.log(failed ? `\n${failed} CHECK(S) FAILED` : "\nALL PUBLIC CHECKS PASSED");
process.exit(failed ? 1 : 0);
