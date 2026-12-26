/**
 * End-to-end browser test (headless, no visible window). Requires the server on BASE_URL.
 * Runs the main mission through the real UI, asserts the rendered results, checks console errors,
 * and captures desktop + mobile screenshots into docs/screenshots.
 * Usage: BASE_URL=http://127.0.0.1:4747 node tests/e2e/browser.mjs [--video]
 */
import { chromium } from "playwright-core";
import { mkdirSync, existsSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4747";
const video = process.argv.includes("--video");
const out = "docs/screenshots";
mkdirSync(out, { recursive: true });
const exe = [process.env.BROWSER_PATH, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find((p) => p && existsSync(p));
const browser = await chromium.launch({ headless: true, executablePath: exe, args: ["--disable-gpu", "--mute-audio"] });
const failures = [];
const check = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"} ${msg}`); if (!cond) failures.push(msg); };

try {
  // ---------- Desktop ----------
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, ...(video ? { recordVideo: { dir: "docs/video/raw", size: { width: 1440, height: 900 } } } : {}) });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  const OP = process.env.OPERATOR_TOKEN;
  // Operator gate: anonymous visitors cannot start live runs but can replay recordings.
  if (OP) {
    const anon = await fetch(`${BASE}/api/missions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ scenarioId: "duplicate-gifts" }) });
    check(anon.status === 403, `anonymous live run rejected (${anon.status})`);
    const bad = await fetch(`${BASE}/api/missions`, { method: "POST", headers: { "content-type": "application/json", "x-santaops-operator": "wrong" }, body: JSON.stringify({ scenarioId: "duplicate-gifts" }) });
    check(bad.status === 403, `wrong operator token rejected (${bad.status})`);
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.waitForSelector("#scenarioList button");
    check((await page.locator(".lock").count()) === 7, "public visitor sees live runs as operator-only");
    await page.click('[data-scn="duplicate-gifts"][data-mode="live"]');
    await page.waitForFunction(() => /RECORDED LIVE MEKO RUN/.test(document.querySelector("#replayLabel")?.textContent ?? ""), null, { timeout: 30000 });
    check(true, "public live click falls back to the labelled recorded replay");
    await page.waitForFunction(() => /duplicate\(s\) removed/.test(document.querySelector("#missionBanner")?.textContent ?? ""), null, { timeout: 60000 });
  }
  await page.goto(OP ? `${BASE}/?operator=${encodeURIComponent(OP)}` : BASE, { waitUntil: "networkidle" });
  await page.waitForSelector("#scenarioList button");
  if (OP) check((await page.locator(".lock").count()) === 0 && !page.url().includes("operator="), "operator token accepted and removed from the URL");
  check((await page.locator('#scenarioList button[data-mode="live"]').count()) === 7, "7 scenarios listed");
  check((await page.locator("#agentList .agent").count()) === 8, "8 agents in roster");
  const badge = await page.textContent("#backendBadge");
  check(/LIVE MEKO|DEV ADAPTER/.test(badge ?? ""), `backend badge shown: ${badge}`);
  await page.screenshot({ path: `${out}/desktop-idle.png` });

  await page.evaluate((v) => { document.querySelector("#speed").value = v; }, video ? "3" : "8");
  await page.click('[data-scn="global-delivery"][data-mode="live"]');
  await page.waitForFunction(() => /Mission complete/.test(document.querySelector("#missionBanner")?.textContent ?? ""), null, { timeout: 240_000 });
  await page.waitForTimeout(800);
  const feedCount = await page.locator("#feed li").count();
  check(feedCount >= 40, `operations log has ${feedCount} events`);
  check((await page.locator("#routeTable .st-rerouted").count()) >= 1, "at least one region shows rerouted");
  await page.screenshot({ path: `${out}/desktop-mission-complete.png` });

  for (const tab of ["retrievals", "conflicts", "tokens", "audit", "datapack", "flow"]) {
    await page.click(`#memTabs [data-tab="${tab}"]`);
    await page.waitForTimeout(250);
    if (tab !== "flow") await page.locator(".memory").screenshot({ path: `${out}/memory-${tab}.png` });
  }
  const audit = await page.textContent("#audit");
  check(/Audit passed/.test(audit ?? ""), "audit tab shows passing audit");
  check(/Audit report artifact/.test(audit ?? ""), "audit report stored as a datapack artifact");
  check(/Meko knowledge base/.test(audit ?? ""), "decision evidence cites the Meko knowledge base");
  check(/KNOWLEDGE/.test((await page.textContent("#retrievals")) ?? ""), "retrievals show knowledge-base sections");
  check(/Influenced by memory/.test(audit ?? ""), "decision shows memory influence");
  const tokens = await page.textContent("#tokens");
  check(/Reduction/.test(tokens ?? ""), "token efficiency rendered");
  const restart = await page.textContent("#feed");
  check(/Restarted session recalled decision:jp-storm/.test(restart ?? ""), "restarted agent recalled prior decision");

  // conflict scenario
  await page.waitForTimeout(Number(process.env.COOLDOWN_WAIT_MS ?? 0));
  await page.click('[data-scn="conflicting-intel"][data-mode="replay"]');
  await page.waitForFunction(() => /Conflict resolved/.test(document.querySelector("#missionBanner")?.textContent ?? ""), null, { timeout: 180_000 });
  await page.click('#memTabs [data-tab="conflicts"]');
  await page.waitForFunction(() => /authority: weather-intel/.test(document.querySelector("#conflicts")?.textContent ?? ""), null, { timeout: 10_000 }).catch(() => {});
  check(/RECORDED LIVE MEKO RUN/.test((await page.textContent("#replayLabel")) ?? ""), "replay is labelled as a recorded live Meko run");
  check(/authority: weather-intel/.test((await page.textContent("#conflicts")) ?? ""), "conflict resolved by domain authority");
  await page.locator(".memory").screenshot({ path: `${out}/memory-conflicts-resolved.png` });
  check(errors.length === 0, `no console errors (${errors.join(" | ")})`);
  await ctx.close();

  // ---------- Mobile ----------
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await m.newPage();
  await mp.goto(BASE, { waitUntil: "networkidle" });
  await mp.waitForSelector("#scenarioList button");
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(overflow <= 1, `no horizontal overflow on mobile (${overflow}px)`);
  await mp.screenshot({ path: `${out}/mobile-top.png` });
  await mp.screenshot({ path: `${out}/mobile-full.png`, fullPage: true });
  await m.close();
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED` : "\nALL BROWSER CHECKS PASSED");
process.exit(failures.length ? 1 : 0);
