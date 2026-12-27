/**
 * Connection states, headless: normal load, live API unreachable (falls back to the static snapshot and
 * recorded live Meko runs, with a retry), and a full outage (clear failure message and retry). No Meko calls.
 * Usage: BASE_URL=https://santaops.compassultra.com node tests/e2e/resilience.mjs
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4747";
const LIVE = new RegExp(process.env.EXPECT_BADGE ?? "LIVE MEKO");
const OUT = process.env.SHOT_DIR ?? "artifacts/tmp/resilience";
mkdirSync(OUT, { recursive: true });
const exe = [process.env.BROWSER_PATH, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true });
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) failed++; };

async function open(block, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  if (block) await page.route(block, (r) => r.abort("connectionrefused"));
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  return { ctx, page, pageErrors };
}

// 1. Normal: loading banner clears, 8 agents, 7 scenarios, live badge.
{
  const { ctx, page, pageErrors } = await open(null);
  await page.waitForSelector("#scenarioList .scn", { timeout: 30000 });
  check(await page.locator("#bootStatus").isHidden(), "normal: loading banner cleared");
  check((await page.locator("#scenarioList .scn").count()) === 7, "normal: 7 mission scenarios");
  check(LIVE.test(await page.textContent("#backendBadge")), `normal: badge "${await page.textContent("#backendBadge")}"`);
  check(pageErrors.length === 0, "normal: no page errors");
  await ctx.close();
}

// 2. Live API unreachable: static snapshot, recorded replays still work, retry offered.
for (const [name, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  const { ctx, page, pageErrors } = await open("**/api/**", viewport);
  await page.waitForSelector("#scenarioList .scn", { timeout: 30000 });
  check(/OFFLINE/.test(await page.textContent("#backendBadge")), `${name} api-down: badge says LIVE API OFFLINE`);
  check(await page.locator("#bootRetry").isVisible(), `${name} api-down: retry button visible`);
  check((await page.locator("#scenarioList .scn").count()) === 7, `${name} api-down: 7 scenarios from snapshot`);
  await page.click('button[data-scn="global-delivery"][data-mode="replay"]');
  await page.waitForFunction(() => document.querySelector("#replayLabel") && !document.querySelector("#replayLabel").hidden, null, { timeout: 30000 });
  check(/RECORDED LIVE MEKO RUN/i.test(await page.textContent("#replayLabel")), `${name} api-down: recorded replay plays and is labelled`);
  await page.screenshot({ path: `${OUT}/${name}-api-down.png` });
  check(pageErrors.length === 0, `${name} api-down: no page errors (${pageErrors.join("; ")})`);
  await ctx.close();
}

// 3. Full outage of data (API and snapshot): clear failure message with retry, then recovery after retry.
{
  const { ctx, page } = await open(/\/(api\/|recordings\/bootstrap)/);
  await page.waitForSelector("#bootRetry", { timeout: 40000 });
  check(/CONNECTION FAILED/.test(await page.textContent("#backendBadge")), "outage: badge says CONNECTION FAILED");
  check(/could not reach/i.test(await page.textContent("#bootStatus")), "outage: explains the failure");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.click("#bootRetry");
  await page.waitForSelector("#scenarioList .scn", { timeout: 30000 });
  check(LIVE.test(await page.textContent("#backendBadge")), "outage: retry recovers to the live API");
  await ctx.close();
}

await browser.close();
console.log(failed ? `\n${failed} CHECK(S) FAILED` : "\nALL RESILIENCE CHECKS PASSED");
process.exit(failed ? 1 : 0);
