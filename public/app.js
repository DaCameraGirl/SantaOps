/* SantaOps command center client. Vanilla JS + d3-geo on a 2D canvas (no WebGL) to keep GPU use low. */
const $ = (s) => document.querySelector(s);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const state = { agents: [], world: null, land: null, result: null, playing: false, hazards: new Map(), routes: new Map(), active: new Set(), sleigh: null, flowCounts: new Map(), recordCount: 0 };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const opParam = new URLSearchParams(location.search).get("operator");
if (opParam) { try { sessionStorage.setItem("santaops-operator", opParam); history.replaceState(null, "", location.pathname); } catch {} }
const operatorToken = () => { try { return sessionStorage.getItem("santaops-operator") || ""; } catch { return ""; } };
const api = async (path, opts) => {
  const headers = { "content-type": "application/json" }; if (operatorToken()) headers["x-santaops-operator"] = operatorToken();
  const r = await fetch(path, { headers, ...opts });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.message || body.error || r.statusText), { body, status: r.status });
  return body;
};
const color = (id) => state.agents.find((a) => a.id === id)?.color ?? "#d5dde9";
const nameOf = (id) => state.agents.find((a) => a.id === id)?.name ?? id;

/* ---------------- Snowfall (capped particles, pauses when hidden) ---------------- */
(function snow() {
  const c = $("#snow"), g = c.getContext("2d");
  let W, H, flakes;
  const N = reduceMotion ? 0 : Math.min(140, Math.round(innerWidth / 11));
  const size = () => { W = c.width = innerWidth; H = c.height = innerHeight; };
  size(); addEventListener("resize", size);
  flakes = Array.from({ length: N }, () => ({ x: Math.random() * W, y: Math.random() * H, z: 0.3 + Math.random() * 0.7, p: Math.random() * 6 }));
  let last = 0;
  function tick(t) {
    requestAnimationFrame(tick);
    if (document.hidden || t - last < 33) return; // ~30fps
    const dt = Math.min(64, t - last); last = t;
    g.clearRect(0, 0, W, H);
    for (const f of flakes) {
      f.y += (0.35 + f.z * 0.9) * dt * 0.06; f.p += 0.01 * dt * 0.06;
      f.x += Math.sin(f.p) * 0.3 * f.z;
      if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
      g.globalAlpha = 0.25 + f.z * 0.55;
      g.fillStyle = "#eef4ff";
      g.beginPath(); g.arc(f.x, f.y, f.z * 1.8, 0, 6.283); g.fill();
    }
  }
  if (N) requestAnimationFrame(tick);
})();

/* ---------------- Globe ---------------- */
const globe = { canvas: $("#globe"), rot: [20, -28, 0], target: null, dirty: true, pulse: 0 };
function sizeGlobe() {
  const r = globe.canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  globe.canvas.width = r.width * dpr; globe.canvas.height = r.height * dpr; globe.dpr = dpr; globe.dirty = true;
}
addEventListener("resize", sizeGlobe);
if ("ResizeObserver" in window) new ResizeObserver(() => sizeGlobe()).observe(document.querySelector(".globe-wrap"));
function orderedRegions() { return [...(state.world?.regions ?? [])].sort((a, b) => b.timezoneOffset - a.timezoneOffset); }
function drawGlobe() {
  const cv = globe.canvas, g = cv.getContext("2d"), W = cv.width, H = cv.height;
  const R = Math.min(W, H) * 0.46;
  const proj = d3.geoOrthographic().scale(R).translate([W / 2, H / 2]).rotate(globe.rot).clipAngle(90);
  const path = d3.geoPath(proj, g);
  g.clearRect(0, 0, W, H);
  // atmosphere
  const atm = g.createRadialGradient(W / 2, H / 2, R * 0.9, W / 2, H / 2, R * 1.12);
  atm.addColorStop(0, "rgba(159,208,255,0.18)"); atm.addColorStop(1, "rgba(159,208,255,0)");
  g.fillStyle = atm; g.beginPath(); g.arc(W / 2, H / 2, R * 1.12, 0, 6.283); g.fill();
  const ocean = g.createRadialGradient(W / 2 - R * 0.35, H / 2 - R * 0.35, R * 0.1, W / 2, H / 2, R);
  ocean.addColorStop(0, "#1b3778"); ocean.addColorStop(1, "#081332");
  g.fillStyle = ocean; g.beginPath(); path({ type: "Sphere" }); g.fill();
  g.strokeStyle = "rgba(213,221,233,0.07)"; g.lineWidth = globe.dpr; g.beginPath(); path(d3.geoGraticule10()); g.stroke();
  if (state.land) { g.fillStyle = "#2a3f6e"; g.strokeStyle = "rgba(213,221,233,0.35)"; g.lineWidth = 0.6 * globe.dpr; g.beginPath(); path(state.land); g.fill(); g.stroke(); }
  if (!state.world) return;
  const np = [state.world.northPole.lon, state.world.northPole.lat];
  const regs = orderedRegions();
  // route chain NP -> regions in delivery order
  let prev = np;
  for (const r of regs) {
    const rs = state.routes.get(r.id);
    const line = { type: "LineString", coordinates: [prev, [r.lon, r.lat]] };
    g.setLineDash(rs?.status === "rerouted" ? [5 * globe.dpr, 4 * globe.dpr] : []);
    g.strokeStyle = rs?.status === "rerouted" ? "rgba(159,208,255,0.95)" : rs?.status === "delayed" ? "rgba(240,184,96,0.85)" : "rgba(230,196,122,0.55)";
    g.lineWidth = (rs ? 2 : 1.2) * globe.dpr; g.beginPath(); path(line); g.stroke();
    prev = [r.lon, r.lat];
  }
  g.setLineDash([]);
  // hazards
  for (const [id, h] of state.hazards) {
    const r = regs.find((x) => x.id === id); if (!r) continue;
    const circle = d3.geoCircle().center([r.lon, r.lat]).radius(4 + h.severity * 1.6 + Math.sin(globe.pulse) * 1.2)();
    g.fillStyle = "rgba(196,34,58,0.22)"; g.strokeStyle = "rgba(240,106,122,0.9)"; g.lineWidth = 1.5 * globe.dpr;
    g.beginPath(); path(circle); g.fill(); g.stroke();
  }
  // region markers
  for (const r of regs) {
    const p = proj([r.lon, r.lat]); if (!p || d3.geoDistance([r.lon, r.lat], [-globe.rot[0], -globe.rot[1]]) > 1.57) continue;
    const active = state.active.has(r.id);
    g.fillStyle = active ? "#ffffff" : "#e6c47a"; g.beginPath(); g.arc(p[0], p[1], (active ? 4.5 : 3) * globe.dpr, 0, 6.283); g.fill();
    g.font = `${11 * globe.dpr}px Inter, sans-serif`; g.fillStyle = "rgba(213,221,233,0.85)"; const lbl = r.name.replace(" Sector", ""); const right = p[0] > W * 0.78; g.textAlign = right ? "right" : "left"; g.fillText(lbl, p[0] + (right ? -6 : 6) * globe.dpr, p[1] - 5 * globe.dpr); g.textAlign = "left";
  }
  // north pole + sleigh
  const pp = proj(np); if (pp) { g.fillStyle = "#c4223a"; g.beginPath(); g.arc(pp[0], pp[1], 5 * globe.dpr, 0, 6.283); g.fill(); }
  if (state.sleigh) {
    const s = proj(state.sleigh);
    if (s) { g.shadowColor = "#e6c47a"; g.shadowBlur = 16 * globe.dpr; g.fillStyle = "#fff6dc"; g.beginPath(); g.arc(s[0], s[1], 4.5 * globe.dpr, 0, 6.283); g.fill(); g.shadowBlur = 0; }
  }
}
let gLast = 0;
function globeLoop(t) {
  requestAnimationFrame(globeLoop);
  if (document.hidden) return;
  const busy = state.playing || globe.target || state.hazards.size;
  if (t - gLast < (busy ? 33 : 66)) return; // 30fps while busy, 15fps idle
  gLast = t;
  if (globe.target) {
    const k = 0.08;
    globe.rot[0] += ((((globe.target[0] - globe.rot[0]) % 360) + 540) % 360 - 180) * k;
    globe.rot[1] += (globe.target[1] - globe.rot[1]) * k;
    if (Math.abs(globe.target[1] - globe.rot[1]) < 0.3) globe.target = null;
  } else if (!reduceMotion) globe.rot[0] += 0.12;
  globe.pulse += 0.15;
  drawGlobe();
}
function focusRegion(id) {
  const r = state.world?.regions.find((x) => x.id === id); if (!r) return;
  globe.target = [-r.lon, -Math.max(-50, Math.min(50, r.lat * 0.7))];
}

/* ---------------- Agents ---------------- */
function renderAgents(health = []) {
  $("#agentList").innerHTML = state.agents.map((a) => {
    const h = health.find((x) => x.agentId === a.id);
    const st = h?.status ?? "healthy";
    return `<li class="agent ${state.active.has(a.id) ? "active" : ""}" style="--agent-color:${a.color}" data-agent="${a.id}">
      <span class="dot" aria-hidden="true"></span>
      <div><strong>${esc(a.name)}</strong><small>${esc(a.role)}</small></div>
      <span class="health h-${st}">${st}</span></li>`;
  }).join("");
  const healthy = state.agents.filter((a) => (health.find((x) => x.agentId === a.id)?.status ?? "healthy") !== "degraded").length;
  $("#healthyCount").textContent = `${healthy}/${state.agents.length}`;
}
function setAgentStatus(id, st) {
  const el = document.querySelector(`[data-agent="${id}"] .health`);
  if (el) { el.className = `health h-${st}`; el.textContent = st; }
}
function pulseAgent(id) {
  document.querySelectorAll(".agent.active").forEach((e) => e.classList.remove("active"));
  document.querySelector(`[data-agent="${id}"]`)?.classList.add("active");
}

/* ---------------- Flow graph ---------------- */
const flow = { nodes: new Map() };
function buildFlow() {
  const svg = d3.select("#flow"); svg.selectAll("*").remove();
  const cx = 380, cy = 165, rx = 300, ry = 128;
  svg.append("defs").html(`<radialGradient id="core"><stop offset="0" stop-color="#e6c47a" stop-opacity="0.9"/><stop offset="1" stop-color="#e6c47a" stop-opacity="0"/></radialGradient>`);
  svg.append("g").attr("id", "edges");
  flow.nodes.set("core", { x: cx, y: cy });
  const core = svg.append("g").attr("id", "coreNode");
  core.append("circle").attr("cx", cx).attr("cy", cy).attr("r", 46).attr("fill", "url(#core)").attr("id", "coreGlow");
  core.append("circle").attr("cx", cx).attr("cy", cy).attr("r", 30).attr("fill", "#0e1d42").attr("stroke", "#e6c47a").attr("stroke-width", 1.5);
  core.append("text").attr("x", cx).attr("y", cy - 2).attr("text-anchor", "middle").attr("fill", "#fff").attr("font-size", 11).attr("font-weight", 600).text("Meko");
  core.append("text").attr("x", cx).attr("y", cy + 12).attr("text-anchor", "middle").attr("fill", "#93a1b8").attr("font-size", 9).text("datapack");
  state.agents.forEach((a, i) => {
    const ang = -Math.PI / 2 + (i / state.agents.length) * Math.PI * 2;
    const x = cx + rx * Math.cos(ang), y = cy + ry * Math.sin(ang);
    flow.nodes.set(a.id, { x, y });
    const g = svg.append("g").attr("data-node", a.id);
    g.append("circle").attr("cx", x).attr("cy", y).attr("r", 15).attr("fill", "#08122b").attr("stroke", a.color).attr("stroke-width", 2);
    g.append("text").attr("x", x).attr("y", y + (y > cy ? 30 : -22)).attr("text-anchor", "middle").attr("fill", "#d5dde9").attr("font-size", 11).text(a.name);
  });
  svg.append("g").attr("id", "packets");
}
function flowEdge(from, to, kind) {
  const a = flow.nodes.get(from), b = flow.nodes.get(to); if (!a || !b) return;
  const key = `${from}>${to}`; const n = (state.flowCounts.get(key) ?? 0) + 1; state.flowCounts.set(key, n);
  const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.15, my = (a.y + b.y) / 2 - (b.x - a.x) * 0.15;
  const d = `M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`;
  const stroke = kind === "conflict" ? "#f06a7a" : kind === "write" ? "#e6c47a" : kind === "retrieve" ? "#9fd0ff" : "#d5dde9";
  const edges = d3.select("#edges");
  let p = edges.select(`[data-k="${CSS.escape(key)}"]`);
  if (p.empty()) p = edges.append("path").attr("data-k", key).attr("d", d).attr("fill", "none");
  p.attr("stroke", stroke).attr("stroke-opacity", 0.35).attr("stroke-width", Math.min(6, 0.8 + n * 0.5));
  if (reduceMotion) return;
  const el = p.node(), len = el.getTotalLength();
  const dot = d3.select("#packets").append("circle").attr("r", 4).attr("fill", stroke);
  dot.transition().duration(700).ease(d3.easeCubicInOut).attrTween("transform", () => (t) => { const pt = el.getPointAtLength(t * len); return `translate(${pt.x},${pt.y})`; }).remove();
  if (kind === "conflict") d3.select("#coreGlow").transition().duration(150).attr("r", 62).transition().duration(500).attr("r", 46);
}

/* ---------------- Mission status: state, progress, plain-language narration, results ---------------- */
const STATE_LABEL = { ready: "Ready", loading: "Starting", running: "Running", completed: "Completed", recovered: "Recovered", failed: "Failed" };
const ms = { t0: 0, timer: 0, total: 0, step: 0 };
const fmtElapsed = (ms_) => { const s = Math.max(0, Math.round(ms_ / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
function setMissionState(st) {
  $("#missionStatus").dataset.state = st;
  $("#msState").textContent = STATE_LABEL[st] ?? st;
}
function startClock() { ms.t0 = performance.now(); clearInterval(ms.timer); ms.timer = setInterval(() => ($("#msElapsed").textContent = fmtElapsed(performance.now() - ms.t0)), 250); $("#msElapsed").textContent = "0:00"; }
function stopClock() { clearInterval(ms.timer); $("#msElapsed").textContent = fmtElapsed(performance.now() - ms.t0); }
function setProgress(step, total) {
  ms.step = step; ms.total = total;
  const pct = total ? Math.round((100 * step) / total) : 0;
  $("#msBar").style.width = `${pct}%`; $(".ms-progress").setAttribute("aria-valuenow", String(pct));
  $("#msStep").textContent = total ? `${step} / ${total}` : "–";
}
function renderAgentStrip() {
  $("#msAgents").innerHTML = state.agents.map((a) => `<li data-strip="${a.id}" style="--agent-color:${a.color}"><span class="dot" aria-hidden="true"></span><span class="nm">${esc(a.name)}</span><span class="st">idle</span></li>`).join("");
}
function stripAgent(id, st) {
  const li = document.querySelector(`[data-strip="${id}"]`); if (!li) return;
  if (st) { li.dataset.st = st; li.querySelector(".st").textContent = st; }
}
function stripActive(id) {
  document.querySelectorAll("#msAgents li.on").forEach((x) => x.classList.remove("on"));
  const li = document.querySelector(`[data-strip="${id}"]`); if (!li) return;
  li.classList.add("on"); if (!li.dataset.st || li.dataset.st === "idle") stripAgent(id, "active");
}
const clip = (s, n = 140) => { s = String(s ?? ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
/** Plain-language description of one mission event. */
function narrate(e) {
  const who = nameOf(e.agentId), to = e.toAgent ? nameOf(e.toAgent) : "", d = e.data ?? {};
  switch (e.type) {
    case "mission.start": return `${who} opens the mission: ${e.summary}.`;
    case "agent.session.start": return `${who} starts work and connects to the shared Meko datapack.`;
    case "context.retrieve": if (d.restartRecall !== undefined) return `${who} restarted with no local state. ${e.summary}${d.restartRecall ? ", so nothing was lost." : "."}`;
    {
      const n = (d.records?.length ?? 0) + (d.knowledge?.length ?? 0);
      const tok = d.tokens ? ` It needed ${d.tokens.targeted.toLocaleString()} tokens of context instead of ${d.tokens.full.toLocaleString()} for the full history.` : "";
      return `${who} asks shared memory about “${d.query ?? "its task"}” and gets ${n} relevant item${n === 1 ? "" : "s"}.${tok}`;
    }
    case "context.write": return d.dedup ? `${who} tries to save a fact that is already in shared memory, so the duplicate is skipped.` : `${who} saves to shared memory for the other agents: ${clip(d.text ?? e.summary)}`;
    case "context.version": return `Memory & Context keeps the history: ${d.key ?? "a record"} gets a new version, and the old one is marked superseded.`;
    case "context.conflict": return `Conflict: two agents report different values for ${d.key ?? "the same fact"}. Memory & Context steps in.`;
    case "context.resolve": return `Memory & Context resolves the conflict: ${e.summary}.`;
    case "recommendation": return `${who} recommends${to ? ` to ${to}` : ""}: ${e.summary}.`;
    case "decision": return `${who} decides: ${e.summary}.`;
    case "handoff": return `${who} hands off${to ? ` to ${to}` : ""}: ${e.summary}.`;
    case "weather.hazard": return `Weather Intelligence reports a hazard: ${e.summary}.`;
    case "route.update": return `Sleigh Logistics updates the route: ${e.summary}.`;
    case "agent.failure": return `Simulated fault, injected on purpose for this demo. ${who} reports: ${e.summary}. The system retries before giving up.`;
    case "agent.retry": return `${who} retries: ${e.summary}.`;
    case "agent.degraded": return `${who} is now marked degraded. The other agents carry on using what it already stored in shared memory.`;
    case "agent.restart": return `${who} restarts with an empty working memory and reloads its earlier decisions from Meko.`;
    case "audit": return `Audit & Compliance checks every decision against its evidence: ${e.summary}.`;
    case "artifact.store": return `Audit & Compliance stores the audit report in the Meko datapack as an artifact.`;
    case "mission.complete": return `Mission complete: ${e.summary}.`;
    default: return `${who}: ${e.summary}.`;
  }
}
function missionTitle(id) { return state.scenarios?.find((s) => s.id === id)?.title ?? id; }
function renderResults(res, outcome) {
  const ev = res.events;
  const count = (t) => ev.filter((e) => e.type === t).length;
  const writes = ev.filter((e) => e.type === "context.write" && !e.data?.dedup).length;
  const reads = count("context.retrieve"), conflicts = count("context.resolve"), versions = count("context.version");
  const rerouted = (res.routes ?? []).filter((r) => r.status === "rerouted").length;
  const agentsUsed = new Set(ev.map((e) => e.agentId)).size;
  const full = res.tokens.reduce((n, x) => n + x.fullHistoryTokens, 0), tgt = res.tokens.reduce((n, x) => n + x.targetedTokens, 0);
  const red = full ? (100 * (1 - tgt / full)).toFixed(1) + "%" : "–";
  const auditEv = ev.find((e) => e.type === "audit");
  const auditOk = auditEv ? !(auditEv.data?.issues?.length) : null;
  const failed = (res.health ?? []).filter((h) => h.failures > 0 || h.status !== "healthy");
  const recovery = failed.map((h) => {
    const restarted = h.status === "restarted";
    return `<li><strong>${esc(nameOf(h.agentId))}</strong> ${restarted ? "was restarted on purpose with empty working memory and recovered its earlier decisions from Meko." : `failed ${h.failures} time${h.failures === 1 ? "" : "s"} (a simulated fault). After ${h.retries} retr${h.retries === 1 ? "y" : "ies"} it was marked ${esc(h.status)}, and the other agents completed the mission from what was already in shared memory.`}</li>`;
  }).join("");
  const head = { completed: "Mission completed successfully", recovered: "Mission completed after recovering from a failure", failed: "Mission did not complete" }[outcome];
  const kpis = [
    ["Agents involved", `${agentsUsed} / ${state.agents.length}`], ["Steps", ev.length], ["Memory writes", writes], ["Memory retrievals", reads],
    ["Decisions approved", (res.decisions ?? []).length], ["Conflicts resolved", conflicts], ["Versions created", versions], ["Routes rerouted", `${rerouted} / ${(res.routes ?? []).length}`],
    ["Context tokens", `${tgt.toLocaleString()} vs ${full.toLocaleString()}`], ["Token reduction", red],
    ["Audit", auditOk === null ? "–" : auditOk ? "Passed" : "Issues found"], ["Consistency issues", (res.consistencyIssues ?? []).length],
  ];
  $("#msResults").innerHTML = `<div class="res-head"><h3>${esc(head)}</h3><button type="button" class="res-close" aria-label="Dismiss results summary">Dismiss</button></div>
    <p class="res-sub">${esc(missionTitle(res.scenarioId))} · ${res.recording ? "recorded live Meko run, replayed" : `live run on ${res.backend?.mode === "meko" ? "Meko" : "the development adapter"}`} · mission ${esc(res.missionId)}</p>
    <dl class="res-kpis">${kpis.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
    ${recovery ? `<div class="res-recovery"><h4>${outcome === "recovered" ? "What went wrong, and how the team recovered" : "Resilience check"}</h4><ul>${recovery}</ul></div>` : ""}
    <p class="res-next">See why each decision was made in <button type="button" class="linklike" data-goto="audit">Decision audit</button>, what each agent read in <button type="button" class="linklike" data-goto="retrievals">Context retrieved</button>, and the savings in <button type="button" class="linklike" data-goto="tokens">Token efficiency</button>.</p>`;
  $("#main").dataset.outcome = outcome; $("#msResults").hidden = false;
  $("#msResults .res-close").addEventListener("click", () => ($("#msResults").hidden = true));
  $("#msResults").querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", () => { document.querySelector(`#memTabs button[data-tab="${b.dataset.goto}"]`)?.click(); $(".memory").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" }); }));
}

/* ---------------- Event replay ---------------- */
function feedItem(e) {
  const li = document.createElement("li");
  li.className = `t-${e.type.replace(".", "-")}`;
  li.style.setProperty("--agent-color", color(e.agentId));
  li.innerHTML = `<div class="meta"><span class="ty">${esc(e.type)}</span><span>${esc(e.correlationId.split("-").pop())} · #${e.seq}</span></div><div class="say"><strong>${esc(nameOf(e.agentId))}</strong>${e.toAgent ? ` → ${esc(nameOf(e.toAgent))}` : ""}</div><div class="plain">${esc(narrate(e))}</div>`;
  const feed = $("#feed"); feed.prepend(li);
  while (feed.children.length > 160) feed.lastChild.remove();
}
function applyEvent(e) {
  feedItem(e);
  pulseAgent(e.agentId);
  stripActive(e.agentId); $("#msNow").textContent = narrate(e);
  if (e.type === "agent.failure") stripAgent(e.agentId, "failed"); else if (e.type === "agent.retry") stripAgent(e.agentId, "retrying"); else if (e.type === "agent.degraded") stripAgent(e.agentId, "degraded"); else if (e.type === "agent.restart") stripAgent(e.agentId, "restarted");
  $("#simClock").textContent = e.simTime.slice(11, 19) + " UTC";
  $("#corrNow").textContent = e.correlationId;
  const d = e.data ?? {};
  switch (e.type) {
    case "mission.start": $("#missionBanner").hidden = false; $("#missionBanner").textContent = e.summary; break;
    case "weather.hazard": if (d.severity) state.hazards.set(e.regionId, d); else state.hazards.set(e.regionId, { severity: 5 }); focusRegion(e.regionId); break;
    case "route.update": if (e.regionId) { state.routes.set(e.regionId, d.status ? d : { status: "rerouted" }); focusRegion(e.regionId); renderRoutes(); } break;
    case "handoff": if (e.toAgent) flowEdge(e.agentId === "memory-context" ? "core" : e.agentId, e.toAgent, "handoff"); break;
    case "context.write": flowEdge(e.agentId, "core", "write"); state.recordCount += d.dedup ? 0 : 1; $("#recordCount").textContent = state.recordCount; break;
    case "context.retrieve": flowEdge("core", e.agentId, "retrieve"); break;
    case "context.conflict": flowEdge("core", "memory-context", "conflict"); break;
    case "context.resolve": if (e.toAgent) flowEdge("memory-context", e.toAgent, "handoff"); break;
    case "agent.failure": setAgentStatus(e.agentId, "failed"); break;
    case "agent.degraded": setAgentStatus(e.agentId, "degraded"); break;
    case "agent.restart": setAgentStatus(e.agentId, "restarted"); break;
    case "decision": $("#missionBanner").textContent = e.summary; break;
    case "mission.complete": $("#missionBanner").textContent = `✓ ${e.summary}`; break;
  }
  if (e.type === "recommendation" && e.toAgent) flowEdge(e.agentId, e.toAgent, "handoff");
  // sleigh progress follows the delivery order
  const regs = orderedRegions();
  const idx = Math.min(regs.length - 1, Math.floor((e.seq / Math.max(1, state.result?.events.length ?? 1)) * regs.length));
  const r = regs[idx]; if (r && state.playing) state.sleigh = [r.lon, r.lat];
}
function renderRoutes() {
  const regs = orderedRegions();
  $("#routeTable").innerHTML = regs.map((r) => {
    const s = state.routes.get(r.id);
    return `<li><span>${esc(r.name.replace(" Sector", ""))}</span><span class="st st-${s?.status ?? "scheduled"}">${esc(s?.status ?? "scheduled")}${s?.via?.length ? " · " + esc(s.via[0].replace(" corridor", "")) : ""}</span></li>`;
  }).join("");
}

async function runScenario(id, btn, mode = "live") {
  if (state.playing) return;
  const lockedNote = mode === "live" && state.operatorLocked;
  if (lockedNote) mode = "replay";
  document.querySelectorAll(".scenario-list button").forEach((b) => (b.disabled = true));
  btn.setAttribute("aria-busy", "true");
  // On narrow screens bring the mission status and delivery theatre into view.
  if (matchMedia("(max-width: 1099px)").matches) $("#missionStatus")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  $("#msResults").hidden = true; delete $("#main").dataset.outcome; renderAgentStrip(); setProgress(0, 0);
  $("#msScenario").textContent = missionTitle(id);
  $("#msSource").textContent = mode === "live" ? "Live run · executing on Meko now" : "Recorded replay · loading";
  setMissionState("loading"); startClock();
  $("#msNow").textContent = lockedNote ? "Live Meko runs are operator-only on the public site to protect the free quota, so this plays the recorded live run instead." : mode === "live" ? "Eight agents are working live against the Meko datapack. The full run takes about 20 to 40 seconds; playback starts when it finishes." : "Loading the recorded live Meko run…";
  $("#missionBanner").hidden = false; $("#missionBanner").textContent = mode === "live" ? "Agents working live on Meko…" : "Loading recorded live run…";
  if (mode === "live") setMissionState("running");
  let outcome = "failed";
  try {
    const res = mode === "live" ? await api("/api/missions", { method: "POST", body: JSON.stringify({ scenarioId: id, seed: 2026 }) }) : await api(`/recordings/${id}.json`);
    const rl = $("#replayLabel");
    if (res.recording) { rl.hidden = false; rl.textContent = `RECORDED LIVE MEKO RUN · ${res.recording.recordedAt.slice(0, 16).replace("T", " ")} UTC · ${res.missionId} · replay, no new Meko calls`; $("#msSource").textContent = "Recorded replay · no new Meko calls"; }
    else { rl.hidden = false; rl.textContent = `LIVE RUN · ${res.missionId} · executed just now on ${res.backend.mode === "meko" ? "Meko" : "the DEV adapter"}`; $("#msSource").textContent = `Live run · executed just now on ${res.backend.mode === "meko" ? "Meko" : "the development adapter (not Meko)"}`; }
    state.result = res; state.playing = true; state.hazards.clear(); state.routes.clear(); state.flowCounts.clear();
    d3.select("#edges").selectAll("*").remove(); $("#feed").innerHTML = ""; renderAgents(); renderRoutes();
    if (!res.recording) setBackend(res.backend);
    setMissionState("running");
    const total = res.events.length; let i = 0;
    for (const e of res.events) {
      applyEvent(e); setProgress(++i, total);
      await new Promise((r) => setTimeout(r, reduceMotion ? 60 : 1000 / Number($("#speed").value)));
    }
    for (const r of res.routes) state.routes.set(r.regionId, r);
    renderRoutes(); renderAgents(res.health); renderMemoryTabs(res); if (!state.offline) loadDatapack();
    for (const h of res.health ?? []) stripAgent(h.agentId, h.status === "healthy" ? (h.calls ? "done" : "idle") : h.status);
    document.querySelectorAll("#msAgents li.on").forEach((x) => x.classList.remove("on"));
    const complete = res.events.some((e) => e.type === "mission.complete");
    const hadFault = res.events.some((e) => ["agent.failure", "agent.degraded"].includes(e.type)); // a planned restart is not a failure
    outcome = !complete ? "failed" : hadFault ? "recovered" : "completed";
    $("#msNow").textContent = outcome === "recovered" ? "Mission finished. A simulated fault was handled: the team recovered using shared Meko memory. See the results summary." : outcome === "completed" ? "Mission finished successfully. See the results summary." : "The mission ended before completing.";
    renderResults(res, outcome);
  } catch (err) {
    outcome = "failed";
    const msg = err.status === 429 || err.status === 403 ? `Live runs are rate-limited to protect the Meko quota (${err.body?.error}${err.body?.retryAfterMs ? `, try again in ${Math.ceil(err.body.retryAfterMs / 1000)}s` : ""}). Use “Replay recorded” meanwhile.` : `Mission failed: ${err.message}. Recorded replays are still available.`;
    $("#missionBanner").textContent = msg; $("#msNow").textContent = msg;
  } finally {
    setMissionState(outcome); stopClock();
    state.playing = false; state.sleigh = null; btn.removeAttribute("aria-busy");
    document.querySelectorAll(".scenario-list button").forEach((b) => (b.disabled = false));
  }
}
/* ---------------- Memory Intelligence tabs ---------------- */
function renderMemoryTabs(res) {
  const ret = res.events.filter((e) => e.type === "context.retrieve" && e.data?.records);
  $("#retrievals").innerHTML = ret.length ? ret.map((e) => `<div class="card" style="border-left:3px solid ${color(e.agentId)}">
    <h3><span>${esc(nameOf(e.agentId))}</span><span class="mono dim">${esc(e.data.tool)} · ${esc(e.data.matchQuality)}</span></h3>
    <div class="mono dim">“${esc(e.data.query)}” · ${e.data.latencyMs} ms · ${e.data.tokens.targeted} vs ${e.data.tokens.full} tokens</div>
    ${(e.data.knowledge || []).map((k) => `<div class="rec kb"><code>KNOWLEDGE · ${esc(k.section)}</code> <span class="dim">Meko knowledge base · rerank ${k.score}</span><br>${esc(k.text)}</div>`).join("")}
    ${e.data.records.map((r) => `<div class="rec"><code>${esc(r.key)} v${r.v}</code> <span class="dim">by ${esc(nameOf(r.by))}${r.score ? " · score " + r.score : ""}</span><br>${esc(r.text)}</div>`).join("") || '<div class="rec dim">Nothing stored yet for this query.</div>'}
  </div>`).join("") : '<div class="empty">Run a scenario to see what each agent retrieved.</div>';

  const cv = res.events.filter((e) => ["context.conflict", "context.resolve", "context.version"].includes(e.type) || e.data?.dedup);
  $("#conflicts").innerHTML = cv.length ? cv.map((e) => `<div class="card" style="border-left:3px solid ${e.type === "context.conflict" ? "#f06a7a" : e.type === "context.resolve" ? "#6fd3a8" : "#9fd0ff"}">
    <h3><span>${esc(e.type)}</span><span class="mono dim">#${e.seq}</span></h3><div>${esc(e.summary)}</div>${e.data?.rule ? `<div class="rec">Rule: ${esc(e.data.rule)}</div>` : ""}</div>`).join("") : '<div class="empty">No version changes or conflicts in this scenario. Try “Conflicting Weather Intelligence” or “Changing Recipient Preference”.</div>';

  const t = res.tokens, full = t.reduce((n, x) => n + x.fullHistoryTokens, 0), tgt = t.reduce((n, x) => n + x.targetedTokens, 0);
  const max = Math.max(1, ...t.map((x) => x.fullHistoryTokens));
  $("#tokens").innerHTML = t.length ? `<div class="tok-summary">
      <div class="kpi"><span>Full-history tokens</span><strong>${full.toLocaleString()}</strong></div>
      <div class="kpi"><span>Targeted retrieval</span><strong>${tgt.toLocaleString()}</strong></div>
      <div class="kpi"><span>Reduction</span><strong>${(100 * (1 - tgt / full)).toFixed(1)}%</strong></div>
      <div class="kpi"><span>Retrievals</span><strong>${t.length}</strong></div></div>
    <p class="hint">Measured this run with the cl100k-compatible tokenizer (gpt-tokenizer): the prompt each agent actually received (task + retrieved records) versus the same task with the full ledger and event history. Backend: ${esc(res.backend.mode)}.</p>
    <div class="bars">${t.map((x) => `<div class="bar-row"><span class="lbl" title="${esc(x.step)}">${esc(nameOf(x.agentId))}: ${esc(x.step)}</span>
      <div class="bar-track"><div class="bar-full" style="width:${(100 * x.fullHistoryTokens) / max}%"></div><div class="bar-tgt" style="width:${(100 * x.targetedTokens) / max}%"></div></div>
      <span class="num">${x.targetedTokens} / ${x.fullHistoryTokens}</span></div>`).join("")}</div>` : '<div class="empty">No retrievals measured.</div>';

  const decs = res.decisions, audits = res.events.filter((e) => e.type === "audit"), arts = res.events.filter((e) => e.type === "artifact.store");
  const evid = new Map(); for (const e of ret) { for (const r of e.data.records) evid.set(r.id, `${r.key} v${r.v} (written by ${nameOf(r.by)}): ${r.text}`); for (const k of e.data.knowledge || []) evid.set(`kb:${k.id}`, `Handbook ${k.section} (Meko knowledge base): ${k.text}`); }
  $("#audit").innerHTML = (decs.map((d) => `<div class="card" style="border-left:3px solid #e6c47a">
      <h3><span>${esc(d.subject)}</span><span class="mono dim">${esc(d.id.split("-").pop())}</span></h3>
      <div class="chosen">✓ ${esc(d.chosen.option)} <span class="dim">(${esc(nameOf(d.chosen.agentId))})</span></div>
      ${d.rejected.map((r) => `<div class="rejected">${esc(r.option)}</div>`).join("")}
      <div class="rec">${esc(d.explanation)}</div>
      <div class="rec"><strong>Explain this decision.</strong> ${esc(nameOf(d.chosen.agentId))} proposed it; Santa Commander approved it over ${d.rejected.length} alternative(s). Influenced by memory:<ol class="ev">${d.influencedBy.map((i) => `<li>${esc(evid.get(i) || `memory ${String(i).slice(0, 13)}… (recalled from an earlier mission)`)}</li>`).join("") || "<li>none</li>"}</ol></div></div>`).join("") +
    arts.map((e) => `<div class="card" style="border-left:3px solid #a78bfa"><h3><span>Audit report artifact</span><span class="mono dim">${esc(e.data.stored)}</span></h3><div>${esc(e.data.filename)}</div><div class="rec"><code>sha256 ${esc(e.data.contentHash)}</code></div></div>`).join("") +
    audits.map((e) => `<div class="card" style="border-left:3px solid ${e.data?.issues?.length ? "#f06a7a" : "#6fd3a8"}"><h3><span>Audit & Compliance</span><span class="mono dim">${esc(e.correlationId.split("-").pop())}</span></h3><div>${esc(e.summary)}</div>${e.data?.explanation ? `<div class="rec">${esc(e.data.explanation)}</div>` : ""}</div>`).join("")) || '<div class="empty">No decisions recorded.</div>';
}

async function loadDatapack() {
  try {
    const m = await api("/api/memory");
    state.recordCount = m.count; $("#recordCount").textContent = m.count;
    const feats = `<div class="feats">${["Datapack","Memory · memory_add / memory_update","context_search","Knowledge base · handbook","Conversations · per agent session","Decision traces · reasoning","track_token_usage","Artifacts · audit reports"].map((x) => `<span>${x}</span>`).join("")}</div>`;
    let learn = ""; try { const l = await api("/api/meko/learning"); if (l.available) { const q = l.data?.quality || {}; const todos = Array.isArray(l.data?.todos) ? l.data.todos : []; learn = `<div class="learn" title="Live from Meko selflearning_status"><span>Meko self-learning · last 14 days</span><span>context searches <strong>${esc(q.searches ?? "–")}</strong></span><span>strong matches <strong>${esc(q.high ?? "–")}</strong></span><span>match quality <strong>${esc(q.pct ?? "–")}%</strong> (potential ${esc(q.potential_pct ?? "–")}%)</span><span>open to-dos <strong>${todos.length}</strong>${todos[0]?.id ? ` (${esc(todos.map((x) => x.id).join(", "))})` : ""}</span></div>`; } } catch {}
    $("#datapack").innerHTML = feats + learn + (m.records.length ? `<p class="hint">${m.count} SantaOps records in the ${m.backend === "meko" ? "live Meko datapack" : "development adapter (not Meko)"}. These persist across agent sessions, server restarts and scenarios.</p>
      <div class="dp-wrap"><table class="dp"><thead><tr><th>Key</th><th>v</th><th>Agent</th><th>Kind</th><th>Text</th><th>Mission</th></tr></thead><tbody>
      ${m.records.slice().reverse().map((r) => `<tr class="${r.superseded ? "sup" : ""}"><td class="mono">${esc(r.key)}</td><td>${r.version}</td><td>${esc(nameOf(r.agentId))}</td><td>${esc(r.kind)}</td><td>${esc(r.text)}</td><td class="mono dim">${esc(r.missionId)}</td></tr>`).join("")}
      </tbody></table></div>` : '<div class="empty">The datapack has no SantaOps records yet.</div>');
  } catch (e) { $("#datapack").innerHTML = `<div class="empty">Could not load datapack: ${esc(e.message)}</div>`; }
}

function setBackend(b) {
  const el = $("#backendBadge");
  if (b.mode === "meko" && b.live) { el.className = "badge badge-live"; el.textContent = `API CONNECTED · LIVE MEKO · ${b.datapackName || b.datapackId}`; el.title = `Live API status: this site is connected to the live Meko datapack (${b.endpoint}). Replays never call Meko.`; }
  else if (b.mode === "meko") { el.className = "badge badge-down"; el.textContent = "MEKO UNREACHABLE"; el.title = b.detail; }
  else { el.className = "badge badge-dev"; el.textContent = "DEV ADAPTER · NOT MEKO"; el.title = b.detail; }
}

/* ---------------- Tabs + boot ---------------- */
$("#memTabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tab]"); if (!b) return;
  document.querySelectorAll("#memTabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
  document.querySelectorAll(".tab-body").forEach((x) => (x.hidden = x.dataset.body !== b.dataset.tab));
});

/* Boot is resilient: each request has a timeout and retries; if the live API stays unreachable, the dashboard
   falls back to a static snapshot so the recorded live Meko runs remain explorable, and offers a retry. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(path, { tries = 3, timeoutMs = 8000 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    try { return await api(path, { signal: ctl.signal }); } catch (e) { last = e; if (e.status && e.status < 500 && e.status !== 429) break; } finally { clearTimeout(t); }
    if (i < tries - 1) await sleep(600 * 2 ** i);
  }
  throw last;
}
function setBootStatus(kind, text) {
  const el = $("#bootStatus"); if (!el) return;
  el.hidden = !kind; el.className = `boot-status boot-${kind || "ok"}`;
  el.innerHTML = kind === "offline" ? `<span>${esc(text)}</span><button type="button" id="bootRetry">Retry connection</button>` : `<span>${esc(text || "")}</span>`;
  $("#bootRetry")?.addEventListener("click", () => location.reload());
}
let scenarioClickBound = false;
$("#msPick")?.addEventListener("click", () => $("#scenarios").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" }));
(async function boot() {
  sizeGlobe(); requestAnimationFrame(globeLoop);
  setBootStatus("loading", "Connecting to the SantaOps mission API…");
  $("#scenarioList").innerHTML = '<li class="scn-loading">Loading missions…</li>';
  const landP = getJson("/vendor/land-110m.json");
  let health, world, scenarios, offline = false;
  try { [health, world, scenarios] = await Promise.all([getJson("/api/health"), getJson("/api/world"), getJson("/api/scenarios")]); }
  catch (e) {
    console.warn("Live API unreachable, using static snapshot:", e?.message);
    const snap = await getJson("/recordings/bootstrap.json");
    health = { agents: snap.agents, backend: snap.backend, limits: { operatorRequired: true } }; world = snap.world; scenarios = snap.scenarios; offline = true;
  }
  const land = await landP;
  state.offline = offline;
  state.agents = health.agents; state.operatorLocked = offline || (health.limits?.operatorRequired && !operatorToken()); state.world = world; state.land = topojson.feature(land, land.objects.land);
  state.scenarios = scenarios; setBackend(health.backend); renderAgents(); renderAgentStrip(); buildFlow(); renderRoutes();
  if (offline) { const el = $("#backendBadge"); el.className = "badge badge-down"; el.textContent = "LIVE API OFFLINE · RECORDED RUNS AVAILABLE"; setBootStatus("offline", "The live mission API is temporarily unreachable. Recorded live Meko runs are still available below."); }
  else setBootStatus(null);
  $("#scenarioList").innerHTML = scenarios.map((s) => `<li class="scn"><button data-scn="${s.id}" data-mode="live" aria-label="Run ${esc(s.title)} live on Meko"><strong>${esc(s.title)}</strong>${state.operatorLocked ? `<span class="lock">Live run: operator only</span>` : ""}<small>${esc(s.description)}</small></button><button class="replay" data-scn="${s.id}" data-mode="replay" aria-label="Replay recorded live run of ${esc(s.title)}">▶ Replay recorded</button></li>`).join("");
  if (!scenarioClickBound) { scenarioClickBound = true; $("#scenarioList").addEventListener("click", (e) => { const b = e.target.closest("button[data-scn]"); if (b) runScenario(b.dataset.scn, b, b.dataset.mode); }); }
  renderMemoryTabs({ events: [], tokens: [], decisions: [], backend: health.backend });
  if (offline) $("#datapack").innerHTML = '<div class="empty">The live datapack view needs the mission API. Replay a recorded run to see its shared context records.</div>'; else loadDatapack();
  window.__santaops = { state, runScenario };
})().catch((e) => {
  const el = $("#backendBadge"); el.className = "badge badge-down"; el.textContent = "CONNECTION FAILED";
  $("#scenarioList").innerHTML = '<li class="scn-loading">Missions could not be loaded.</li>';
  setBootStatus("offline", "SantaOps could not reach its server. Check your connection and retry."); console.error(e);
});
