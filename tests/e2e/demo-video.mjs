/** Records the competition demo (headless) against a running server. Captions are driven by real events. */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4747";
const dir = "docs/video/raw-demo";
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const exe = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath: exe, args: ["--disable-gpu", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir, size: { width: 1440, height: 900 } } });
const page = await ctx.newPage();
const wait = (ms) => page.waitForTimeout(ms);

await page.goto(process.env.OPERATOR_TOKEN ? `${BASE}/?operator=${encodeURIComponent(process.env.OPERATOR_TOKEN)}` : BASE, { waitUntil: "networkidle" });
await page.addStyleTag({ content: `#cap{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99;max-width:960px;padding:14px 22px;border-radius:14px;background:rgba(5,11,28,.92);border:1px solid #e6c47a;color:#fff;font:500 19px/1.4 Inter,sans-serif;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.5);transition:opacity .3s}` });
await page.evaluate(() => {
  const c = document.createElement("div"); c.id = "cap"; document.body.appendChild(c);
  window.__cap = (t) => { c.style.opacity = t ? "1" : "0"; if (t) c.textContent = t; };
  const map = {
    "inventory.shortage": "Gift Intelligence finds a telescope shortage and writes it to the shared Meko datapack",
    "recommendation": null,
    "weather.hazard": "Weather Intelligence reports a severity-5 blizzard over Tokyo",
    "route.update": "Sleigh Logistics retrieved the hazards from Meko and recalculates routes",
    "decision": "Santa Commander arbitrates: doctrine from Meko memory and the handbook in the Meko knowledge base outweigh the schedule",
    "artifact.store": "Audit & Compliance stores the full audit report as a Meko datapack artifact",
    "audit": "Audit & Compliance verifies every decision is evidenced and reflected in routes",
    "agent.restart": "Sleigh Logistics is killed and restarted with empty local state…",
    "context.conflict": "Conflict detected: two agents wrote different values for the same key",
    "context.resolve": "Memory & Context resolves it by domain authority",
  };
  const feed = document.querySelector("#feed");
  new MutationObserver(() => {
    const li = feed.firstElementChild; if (!li) return;
    const ty = li.querySelector(".ty")?.textContent;
    if (/recalled .* from the shared datapack/.test(li.textContent)) return window.__cap("…and recalls Santa's approved decision straight from Meko. Memory survives the restart.");
    if (ty === "recommendation" && /Replace/.test(li.textContent)) return window.__cap("Workshop Operations reads that context and proposes compatible replacement gifts");
    if (ty === "context.retrieve" && /Reindeer|reindeer/.test(li.textContent)) return window.__cap("Reindeer Operations: Comet must rest, a capacity constraint for the plan");
    if (map[ty]) window.__cap(map[ty]);
  }).observe(feed, { childList: true });
});
const cap = (t) => page.evaluate((x) => window.__cap(x), t);

await cap("SantaOps: eight AI agents run Christmas Eve on one shared, persistent Meko context"); await wait(4500);
await cap("The badge is a real health check: LIVE MEKO means connected to Meko Cloud over MCP"); await wait(4000);
await page.evaluate(() => (document.querySelector("#speed").value = "2"));
await cap("Running the Christmas Eve Global Delivery mission live, on the server"); await wait(1500);
await page.click('[data-scn="global-delivery"][data-mode="live"]');
await page.waitForFunction(() => /Mission complete/.test(document.querySelector("#missionBanner")?.textContent ?? ""), null, { timeout: 300000 });
await wait(1500);
await page.evaluate(() => document.querySelector(".memory").scrollIntoView({ behavior: "smooth", block: "start" }));
await cap("Memory Intelligence: agent-to-agent flow through the Meko datapack"); await wait(4500);
for (const [tab, text, ms] of [
  ["retrievals", "Exactly what each agent retrieved from Meko: key, version, author agent and Meko's relevance score", 6500],
  ["tokens", "Estimated prompt sizes (agents are deterministic; no model is billed): targeted Meko retrieval vs full history", 7000],
  ["audit", "Explain this decision: chosen vs rejected options, each piece of Meko memory and knowledge behind it, and the stored audit artifact", 8000],
  ["datapack", "Everything persists in the Meko datapack, with versions and provenance", 5000],
]) { await page.click(`#memTabs [data-tab="${tab}"]`); await cap(text); await wait(ms); }
await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
await cap("Next, a recorded live Meko run (clearly labelled): a stale feed says Berlin is clear, Weather Intelligence says ice storm"); await wait(3000);
await page.click('[data-scn="conflicting-intel"][data-mode="replay"]');
await page.waitForFunction(() => /Conflict resolved/.test(document.querySelector("#missionBanner")?.textContent ?? ""), null, { timeout: 200000 });
await wait(800);
await page.evaluate(() => document.querySelector(".memory").scrollIntoView({ behavior: "smooth", block: "start" }));
await page.click('#memTabs [data-tab="conflicts"]');
await cap("Versions and conflicts: the authoritative agent wins, the stale value is superseded in Meko"); await wait(6000);
await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
await cap("Finally, a recorded live cold restart: every agent starts a brand-new session with no local memory"); await wait(3000);
await page.click('[data-scn="restart-recall"][data-mode="replay"]');
await page.waitForFunction(() => /Restart recall complete/.test(document.querySelector("#missionBanner")?.textContent ?? ""), null, { timeout: 200000 });
await cap((await page.textContent("#feed li:nth-child(2)"))?.includes("4/4") ? "Cold restart recalled 4 of 4 prior decisions and preferences from Meko" : "Cold restart recall complete"); await wait(5000);
await cap("SantaOps: shared memory makes eight agents behave like one organisation. Built on Meko + YugabyteDB."); await wait(5000);
await ctx.close(); await browser.close();
const f = readdirSync(dir).find((x) => x.endsWith(".webm"));
renameSync(`${dir}/${f}`, "docs/video/santaops-demo-raw.webm");
rmSync(dir, { recursive: true, force: true });
console.log("recorded docs/video/santaops-demo-raw.webm");
