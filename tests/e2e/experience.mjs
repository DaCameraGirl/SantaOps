/**
 * First-time visitor experience, headless, no Meko calls: mission states (Ready, Running, Completed, Recovered),
 * progress and elapsed time, plain-language narration, the results summary, the judge guide, the separation of
 * API status from replay status, and layout (no wasted panel space, log and memory beside the globe on desktop).
 * Usage: BASE_URL=https://santaops.compassultra.com node tests/e2e/experience.mjs
 */
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4747";
const exe = [process.env.BROWSER_PATH, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true });
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) failed++; };
const stateOf = (p) => p.getAttribute("#missionStatus", "data-state");

for (const [name, opts] of [["desktop", { viewport: { width: 1440, height: 900 } }], ["laptop", { viewport: { width: 1024, height: 768 } }], ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
  const ctx = await browser.newContext(opts); const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(BASE, { waitUntil: "networkidle" });
  check((await stateOf(page)) === "ready" && (await page.textContent("#msState")) === "Ready", `${name}: initial state Ready`);
  check((await page.locator("#msAgents li").count()) === 8, `${name}: 8 agents in the status strip`);
  await page.click("#judgeGuide summary");
  check(/operator pass/.test(await page.textContent("#judgeGuide")) && (await page.locator("#judgeGuide .guide-body").isVisible()), `${name}: judge guide opens and explains live access`);
  await page.click("#judgeGuide summary");
  check(!/RECORDED|REPLAY/i.test(await page.textContent("#backendBadge")), `${name}: header badge shows API status only`);
  await page.locator("#speed").fill("8");

  // Recovered path
  if (name === "phone") await page.click("#msPick");
  await page.click('button[data-scn="agent-failure"][data-mode="replay"]');
  await page.waitForFunction(() => document.querySelector("#missionStatus").dataset.state === "running", null, { timeout: 15000 });
  check(true, `${name}: state becomes Running`);
  await page.waitForFunction(() => /^\d+ \/ \d+$/.test(document.querySelector("#msStep").textContent) && !document.querySelector("#msStep").textContent.startsWith("0 "), null, { timeout: 15000 });
  const now = (await page.textContent("#msNow")) ?? "";
  check(now.length > 20 && !/^[a-z]+\.[a-z]+/.test(now), `${name}: plain-language narration ("${now.slice(0, 60)}…")`);
  check(/Recorded replay|RECORDED LIVE MEKO RUN/.test(await page.textContent(".ms-title")), `${name}: status says it is a recorded replay`);
  if (name !== "phone") {
    const inView = await page.evaluate(() => ["#missionStatus", ".globe-panel", ".feed", ".memory"].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }));
    check(name === "desktop" ? inView.every(Boolean) : inView[0] && inView[1] && inView[2], `${name}: status, globe and log${name === "desktop" ? ", memory" : ""} visible together during playback (${inView})`);
  }
  await page.waitForFunction(() => ["completed", "recovered", "failed"].includes(document.querySelector("#missionStatus").dataset.state), null, { timeout: 90000 });
  check((await stateOf(page)) === "recovered", `${name}: weather failure ends Recovered`);
  check((await page.getAttribute(".ms-progress", "aria-valuenow")) === "100", `${name}: progress reaches 100%`);
  check(/^\d+:\d\d$/.test(await page.textContent("#msElapsed")), `${name}: elapsed time shown (${await page.textContent("#msElapsed")})`);
  check(await page.locator("#msResults").isVisible(), `${name}: results summary shown`);
  const res = (await page.textContent("#msResults")) ?? "";
  check(/recovering from a failure/.test(res) && /simulated fault/.test(res) && /Token reduction/.test(res), `${name}: summary explains the simulated failure and recovery`);
  check(/Simulated fault/.test(await page.textContent("#feed")), `${name}: log labels the failure as simulated`);

  // Completed path
  await page.click(".res-close");
  if (name === "phone") await page.click("#msPick");
  await page.click('button[data-scn="global-delivery"][data-mode="replay"]');
  await page.waitForFunction(() => ["completed", "recovered", "failed"].includes(document.querySelector("#missionStatus").dataset.state) && document.querySelector("#msStep").textContent.startsWith(document.querySelector("#msStep").textContent.split(" / ")[1]), null, { timeout: 120000 });
  const st = await stateOf(page);
  check(st === "completed" || st === "recovered", `${name}: global delivery ends ${st}`);
  check(/Mission completed/.test(await page.textContent("#msResults")), `${name}: completed summary shown`);
  await page.click('#msResults [data-goto="audit"]');
  check((await page.getAttribute('#memTabs [data-tab="audit"]', "aria-selected")) === "true", `${name}: summary links open Decision audit`);

  const layout = await page.evaluate(() => {
    const g = document.querySelector(".globe-panel"), w = document.querySelector(".globe-wrap"), rt = document.querySelector("#routeTable");
    const used = w.getBoundingClientRect().height + rt.getBoundingClientRect().height + 80;
    return { overflow: document.documentElement.scrollWidth - innerWidth, slack: Math.round(g.getBoundingClientRect().height - used) };
  });
  check(layout.overflow === 0, `${name}: no horizontal overflow`);
  check(layout.slack < 120, `${name}: no large empty space in the globe panel (${layout.slack}px slack)`);
  check(errors.length === 0, `${name}: no console errors (${errors.join("; ")})`);
  await ctx.close();
}
await browser.close();
console.log(failed ? `\n${failed} CHECK(S) FAILED` : "\nALL EXPERIENCE CHECKS PASSED");
process.exit(failed ? 1 : 0);
