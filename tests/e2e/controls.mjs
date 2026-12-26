/**
 * Every interactive control, as a public visitor (no operator token, so no Meko quota is used):
 * all 7 live buttons (operator-locked -> labelled replay), all 7 "Replay recorded" buttons, the speed
 * slider and all 6 Memory Intelligence tabs, on desktop, tablet and phone. Headless; no visible window.
 * Usage: BASE_URL=http://127.0.0.1:4747 node tests/e2e/controls.mjs
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4747";
const OUT = process.env.SHOT_DIR ?? "artifacts/tmp/controls";
mkdirSync(OUT, { recursive: true });
const exe = [process.env.BROWSER_PATH, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true });
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) failed++; };

const VIEWPORTS = [
  ["desktop", { viewport: { width: 1440, height: 900 } }],
  ["tablet", { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
  ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
];
const TABS = ["flow", "retrievals", "conflicts", "tokens", "audit", "datapack"];

for (const [name, opts] of VIEWPORTS) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator("#speed").fill("8");
  check((await page.locator("#speed").inputValue()) === "8", `${name}: speed slider set to 8`);
  const ids = await page.$$eval('#scenarioList button[data-mode="replay"]', (b) => b.map((x) => x.dataset.scn));
  check(ids.length === 7, `${name}: 7 scenarios`);
  const idle = () => page.waitForFunction(() => [...document.querySelectorAll(".scenario-list button")].every((b) => !b.disabled), null, { timeout: 120000 });
  // Phone and tablet: replay every scenario. Desktop: also press every live button (public -> labelled replay).
  for (const id of ids) {
    for (const mode of name === "desktop" ? ["replay", "live"] : ["replay"]) {
      await page.click(`#scenarioList button[data-scn="${id}"][data-mode="${mode}"]`);
      await page.waitForTimeout(300);
      await idle();
      const label = (await page.textContent("#replayLabel")) ?? "";
      const feed = await page.locator("#feed li").count();
      check(/RECORDED LIVE MEKO RUN/.test(label) && feed > 5, `${name}: ${mode} ${id} -> labelled replay, ${feed} log events`);
    }
  }
  for (const tab of TABS) {
    await page.click(`#memTabs [data-tab="${tab}"]`);
    const body = page.locator(`.tab-body[data-body="${tab}"]`);
    const visible = await body.isVisible();
    const selected = await page.getAttribute(`#memTabs [data-tab="${tab}"]`, "aria-selected");
    const content = tab === "flow" ? await page.locator("#flow *").count() : ((await body.textContent()) ?? "").trim().length;
    check(visible && selected === "true" && content > 0, `${name}: tab ${tab} opens with content`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(overflow <= 1, `${name}: no horizontal overflow (${overflow}px)`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: name !== "desktop" });
  check(errors.length === 0, `${name}: no console errors (${errors.join(" | ")})`);
  await ctx.close();
}
await browser.close();
console.log(failed ? `\n${failed} CHECK(S) FAILED` : "\nALL CONTROL CHECKS PASSED");
process.exit(failed ? 1 : 0);
