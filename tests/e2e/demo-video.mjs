/**
 * Records the competition demo video, headless, from the public site as an ordinary visitor (no operator pass).
 * Every mission shown is a labelled recorded live Meko run; the real live execution is presented only as verified
 * evidence (docs/evidence/public/public-live-mission.json), never as a new live run. Writes the raw WebM and a
 * timestamped transcript (docs/video/TRANSCRIPT.md).
 * Usage: BASE_URL=https://santaops.compassultra.com node tests/e2e/demo-video.mjs
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "https://santaops.compassultra.com";
const live = JSON.parse(readFileSync("docs/evidence/public/public-live-mission.json", "utf8"));
const dir = "docs/video/raw-demo";
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const exe = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath: exe, args: ["--disable-gpu", "--mute-audio"] });
const W = 1920, H = 1080;
const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir, size: { width: W, height: H } } });
const tCtx = Date.now();
const page = await ctx.newPage();
let t0 = Date.now();
const transcript = [];
const wait = (ms) => page.waitForTimeout(ms);
const stamp = () => { const s = Math.round((Date.now() - t0) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

await page.goto(BASE, { waitUntil: "networkidle" });
await page.addStyleTag({ content: `
  #cap{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:99;max-width:1280px;padding:14px 26px;border-radius:14px;background:rgba(5,11,28,.94);border:1px solid #e6c47a;color:#fff;font:500 22px/1.4 Inter,system-ui,sans-serif;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.55);transition:opacity .35s}
  #cap small{display:block;margin-top:4px;font-size:15px;color:#e6c47a;letter-spacing:.04em}
  #card{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%,#122454 0,#050b1c 70%);opacity:0;pointer-events:none;transition:opacity .5s}
  #card.on{opacity:1}
  #card .in{max-width:1240px;padding:0 60px;color:#d5dde9;font:400 25px/1.5 Inter,system-ui,sans-serif}
  #card h1{margin:0 0 6px;font:600 60px/1.1 Fraunces,Georgia,serif;color:#fff}
  #card h2{margin:0 0 22px;font:500 24px/1.3 Inter,system-ui,sans-serif;color:#e6c47a;letter-spacing:.06em;text-transform:uppercase}
  #card ul{margin:0;padding-left:28px} #card li{margin:8px 0} #card strong{color:#fff}
  #card .tag{display:inline-block;margin-top:20px;padding:6px 14px;border:1px solid #6fd3a8;border-radius:999px;color:#6fd3a8;font:500 18px ui-monospace,Consolas,monospace}
`});
await page.evaluate(() => {
  const c = document.createElement("div"); c.id = "cap"; c.style.opacity = "0"; document.body.appendChild(c);
  const k = document.createElement("div"); k.id = "card"; k.innerHTML = '<div class="in"></div>'; document.body.appendChild(k);
});
const cap = async (text, sub = "") => { transcript.push(`[${stamp()}] ${text}${sub ? ` (${sub})` : ""}`); await page.evaluate(([t, s]) => { const c = document.querySelector("#cap"); c.innerHTML = ""; if (!t) { c.style.opacity = "0"; return; } c.textContent = t; if (s) { const sm = document.createElement("small"); sm.textContent = s; c.appendChild(sm); } c.style.opacity = "1"; }, [text, sub]); };
const card = async (html, ms, plain) => { transcript.push(`[${stamp()}] ${plain}`); await page.evaluate((h) => { const k = document.querySelector("#card"); k.querySelector(".in").innerHTML = h; k.classList.add("on"); }, html); await wait(ms); await page.evaluate(() => document.querySelector("#card").classList.remove("on")); await wait(600); };
const top = () => page.evaluate(() => { const y = document.querySelector("#missionStatus").getBoundingClientRect().top + scrollY - 12; scrollTo({ top: y, behavior: "smooth" }); });
const done = () => page.waitForFunction(() => ["completed", "recovered", "failed"].includes(document.querySelector("#missionStatus").dataset.state), null, { timeout: 240000 });
const tab = async (t) => { await page.click(`#memTabs [data-tab="${t}"]`); await wait(400); };
const play = async (id, speed) => { await page.evaluate((s) => (document.querySelector("#speed").value = String(s)), speed); await page.click(`[data-scn="${id}"][data-mode="replay"]`); await wait(300); await top(); };

// 1. Title (the recording before this point is the page load; it is trimmed when encoding)
t0 = Date.now(); writeFileSync("docs/video/.lead-ms", String(t0 - tCtx));
await card(`<h1>SantaOps</h1><h2>North Pole Intelligence Command Center</h2><p>Eight AI agents run Christmas Eve logistics on <strong>one shared, persistent Meko context</strong>: they share what they learn, resolve conflicts, recover from failures, and every decision is traced to the memory behind it.</p><p>ContextCon: Remember Everything · Meko by YugabyteDB</p>`, 7000, "Title: SantaOps, eight AI agents running Christmas Eve logistics on one shared, persistent Meko context.");

// 2. Orientation: API status vs replay
await cap("The header badge is a real health check of this site's API: connected to the live Meko datapack", "API status only, separate from what is playing");
await page.locator("#backendBadge").scrollIntoViewIfNeeded(); await wait(5000);
await page.click("#judgeGuide summary"); await cap("A built-in judge guide explains how to evaluate the app in three minutes"); await wait(5500);
await page.click("#judgeGuide summary");
await cap("Everything played in this video is a RECORDED LIVE MEKO RUN: captured live on Meko earlier, replayed with no new Meko calls", "The mission panel always labels what you are watching"); await top(); await wait(6500);

// 3. Global delivery
await cap("Mission 1, Christmas Eve Global Delivery: shortages, a Tokyo blizzard, reindeer limits, and Santa's arbitration");
await play("global-delivery", 2); await wait(3500);
await cap("The mission panel shows the state, progress, elapsed time and, in plain language, what each agent is doing"); await wait(6000);
await cap("Agents never pass full histories to each other. Each one asks the shared Meko datapack for just the context it needs"); await wait(6500);
await cap("Agent flow: every read and write travels through the Meko datapack in the centre"); await wait(5500);
await cap("Weather Intelligence reports the blizzard. Sleigh Logistics retrieves it from memory and reroutes Tokyo, Sydney and Berlin"); await wait(6500);
await cap("Sleigh Logistics is deliberately restarted with empty memory and recalls Santa's approved decision from Meko"); await done(); await wait(1500);
await cap("The results summary: agents involved, memory reads and writes, decisions, reroutes, audit result and token reduction"); await wait(8000);
await tab("retrievals"); await cap("Context retrieved: exactly which records each agent got from Meko, with key, version, author agent and relevance score"); await wait(7000);
await tab("tokens"); await cap("Token efficiency: targeted Meko retrieval vs the full history, measured per step with a cl100k tokenizer", "Estimated prompt sizes; agents are deterministic and no model is billed"); await wait(7500);
await tab("audit"); await cap("Decision audit: chosen vs rejected options, the Meko memories and handbook sections behind each decision, and the stored audit artifact"); await wait(8500);
await page.click("#msResults .res-close").catch(() => {});

// 4. Conflict
await tab("flow");
await cap("Mission 2, Conflicting Weather Intelligence: a stale feed says Berlin is clear, Weather Intelligence reports an ice storm");
await play("conflicting-intel", 3); await wait(4000);
await cap("Memory & Context detects two values for the same fact and resolves the conflict by domain authority"); await done(); await wait(1500);
await tab("conflicts"); await cap("Versions and conflicts: the authoritative value wins, and the stale one is kept as a superseded version"); await wait(7000);
await page.click("#msResults .res-close").catch(() => {});

// 5. Failure recovery
await tab("flow");
await cap("Mission 3, Weather Agent Failure: timeouts are injected on purpose. This failure is simulated to test resilience");
await play("agent-failure", 3); await wait(5000);
await cap("Weather Intelligence fails three times. After bounded retries it is marked degraded, and the others plan from what it already stored"); await done(); await wait(1500);
await cap("State: RECOVERED. The summary explains what went wrong and how the team recovered from shared memory"); await wait(8000);
await page.click("#msResults .res-close").catch(() => {});

// 6. Cold restart
await cap("Mission 4, Cold Restart Recall: every agent starts a brand-new session with no local state");
await play("restart-recall", 3); await done(); await wait(1200);
await cap("They recover their earlier decisions and preferences from Meko. The memory outlives the processes"); await wait(7000);
await page.click("#msResults .res-close").catch(() => {});
await cap("");

// 7. Verified live execution (evidence, not a new run)
const when = live.capturedAt.slice(0, 16).replace("T", " ");
await card(`<h2>Verified live Meko execution</h2><p>The replays above were recorded live on Meko. Separately, a <strong>fresh live mission</strong> was executed through this public website on <strong>${when} UTC</strong>, and it is not replayed here:</p>
  <ul><li>Mission <strong>${live.missionId}</strong>, Christmas Eve Global Delivery, live on Meko Cloud over MCP</li>
  <li><strong>${live.agentsInvolved} of 8</strong> agents, ${live.events} steps, ${live.contextWrites} memory writes, ${live.contextRetrievals} retrievals</li>
  <li>${live.rerouted} of ${live.routes} routes rerouted, ${live.consistencyIssues} consistency issues, audit passed</li>
  <li><strong>${live.tokens.targeted.toLocaleString("en-US")}</strong> tokens of targeted context vs <strong>${live.tokens.full.toLocaleString("en-US")}</strong> for the full history (−${(100 * (1 - live.tokens.targeted / live.tokens.full)).toFixed(1)}%)</li></ul>
  <span class="tag">Evidence: docs/evidence/public/ in the repository</span>`, 13000,
  `Verified live Meko execution: mission ${live.missionId} ran live on Meko through the public website on ${when} UTC: ${live.agentsInvolved} of 8 agents, ${live.events} steps, ${live.contextWrites} memory writes, ${live.contextRetrievals} retrievals, ${live.rerouted} of ${live.routes} routes rerouted, ${live.consistencyIssues} consistency issues, ${live.tokens.targeted} vs ${live.tokens.full} tokens. Evidence is in docs/evidence/public/.`);

// 8. Real-world applications
await card(`<h2>Beyond Christmas</h2><p>The same architecture of specialist agents, one governed shared context and traced decisions applies to:</p>
  <ul><li><strong>Logistics and supply chain:</strong> inventory, routing, carrier capacity and disruptions handled by cooperating agents that never relearn what another already knows</li>
  <li><strong>Operational intelligence:</strong> incident response and operations centres where every recommendation cites the evidence it used, and conflicting reports resolve by authority</li>
  <li><strong>Resilient multi-agent systems:</strong> agents that crash, restart or degrade and carry on from shared memory, with an audit trail for compliance</li>
  <li><strong>Lower cost at scale:</strong> each agent receives a targeted slice of context instead of the full history</li></ul>`, 14000,
  "Beyond Christmas: the same architecture applies to logistics and supply chain, operational intelligence and incident response, and resilient multi-agent systems that recover from shared memory with a full audit trail, at lower token cost.");

// 9. Close
await card(`<h1>SantaOps</h1><h2>Shared memory makes eight agents behave like one organisation</h2><p>Live site: <strong>santaops.compassultra.com</strong><br>Source: <strong>github.com/DaCameraGirl/SantaOps</strong> (Apache-2.0)</p><p>Built on Meko + YugabyteDB for ContextCon.</p>`, 7000, "Close: live site santaops.compassultra.com, source github.com/DaCameraGirl/SantaOps, built on Meko and YugabyteDB.");

const total = stamp();
await ctx.close(); await browser.close();
const f = readdirSync(dir).find((x) => x.endsWith(".webm"));
renameSync(`${dir}/${f}`, "docs/video/santaops-demo-raw.webm");
rmSync(dir, { recursive: true, force: true });
writeFileSync("docs/video/TRANSCRIPT.md", `# SantaOps demo video transcript\n\nVideo: \`santaops-demo.mp4\` (about ${total}). Recorded headless from the public site, https://santaops.compassultra.com, as an ordinary visitor with no operator pass. No narration audio; the on-screen captions are below.\n\nEvery mission shown is a labelled recorded live Meko run, replayed with no new Meko calls. The one fresh live execution is presented only as verified evidence (\`docs/evidence/public/public-live-mission.json\`).\n\n${transcript.filter((l) => !/\] $/.test(l)).join("\n\n")}\n`);
console.log(`recorded ${total}`);
