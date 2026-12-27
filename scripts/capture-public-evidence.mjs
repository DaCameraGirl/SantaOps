/**
 * Captures evidence of one complete live Meko mission run through the public website (operator only),
 * plus desktop and phone screenshots. Headless. The operator token is read from the environment and never printed.
 * Usage: BASE_URL=https://santaops.compassultra.com OPERATOR_TOKEN=... node scripts/capture-public-evidence.mjs
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "https://santaops.compassultra.com";
const OP = process.env.OPERATOR_TOKEN; if (!OP) { console.error("OPERATOR_TOKEN is required"); process.exit(2); }
const OUT = process.env.OUT_DIR ?? "docs/evidence/public";
mkdirSync(OUT, { recursive: true });
const exe = [process.env.BROWSER_PATH, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
let mission = null;
page.on("response", async (r) => { if (r.url().endsWith("/api/missions") && r.request().method() === "POST") { try { mission = await r.json(); } catch {} } });
await page.goto(`${BASE}/?operator=${encodeURIComponent(OP)}`, { waitUntil: "networkidle" });
await page.locator("#speed").fill("8");
await page.click('button[data-scn="global-delivery"][data-mode="live"]');
await page.waitForFunction(() => /^✓/.test(document.querySelector("#missionBanner")?.textContent ?? ""), null, { timeout: 240000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/public-live-mission-desktop.png` });
await page.screenshot({ path: `${OUT}/public-live-mission-desktop-full.png`, fullPage: true });
const ui = await page.evaluate(() => ({ badge: document.querySelector("#backendBadge")?.textContent, clock: document.querySelector("#simClock")?.textContent, healthy: document.querySelector("#healthyCount")?.textContent, records: document.querySelector("#recordCount")?.textContent, url: location.href }));
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const pp = await phone.newPage(); await pp.goto(BASE, { waitUntil: "networkidle" });
await pp.click('button[data-scn="global-delivery"][data-mode="replay"]'); await pp.waitForTimeout(6000);
await pp.screenshot({ path: `${OUT}/public-replay-phone.png` });
await browser.close();
if (!mission) { console.error("no mission response captured"); process.exit(1); }
const summary = {
  capturedAt: new Date().toISOString(), site: BASE, ui,
  missionId: mission.missionId, scenarioId: mission.scenarioId, backend: { mode: mission.backend?.mode, live: mission.backend?.live, datapackName: mission.backend?.datapackName, endpoint: mission.backend?.endpoint },
  events: mission.events?.length, completed: mission.events?.some((e) => e.type === "mission.complete"),
  agentsInvolved: [...new Set(mission.events?.map((e) => e.agentId))].length,
  contextWrites: mission.events?.filter((e) => e.type === "context.write").length,
  contextRetrievals: mission.events?.filter((e) => e.type === "context.retrieve").length,
  decisions: mission.decisions?.length, routes: mission.routes?.length, rerouted: mission.routes?.filter((r) => r.status === "rerouted").length,
  tokens: mission.tokens?.reduce((a, t) => ({ targeted: a.targeted + t.targetedTokens, full: a.full + t.fullHistoryTokens }), { targeted: 0, full: 0 }),
  consistencyIssues: mission.consistencyIssues?.length, wallMs: mission.wallMs,
};
writeFileSync(`${OUT}/public-live-mission.json`, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
