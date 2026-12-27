# HackerEarth submission answers (copy-ready, DRAFT, not submitted)

Paste each block into the matching HackerEarth field. Fill the bracketed links once they exist.

---

### Project name
SantaOps: The North Pole Intelligence Command Center

### Tagline
Eight AI agents run Christmas Eve on one shared Meko memory. Less context, the right context, and every decision traced.

### Theme
07 Best auditability (primary). Also relevant: 08 Token efficiency, and the "Best use of shared memory" award.

How SantaOps meets the theme briefs:
- 07 Best auditability: every agent turn, retrieval, memory write and version change is an event with a correlation ID. The 7 recorded live runs hold 10 traced decisions (8 command decisions and 2 conflict resolutions), each linked to the Meko memory IDs behind it. The Decision audit tab gives a plain-language "Explain this decision" walkthrough. Audit & Compliance writes an audit report for every mission and stores it as a Meko artifact. A cold restart resumes from the stored context.
- 08 Token efficiency: 8 agents share one context. There are 10 baseline runs and 10 live Meko runs on the same inputs, and the results table shows total tokens, tokens per task, latency, estimated cost and a quality score (README, "Theme 08 results table"). The methodology note is in `docs/BENCHMARK-METHODOLOGY.md`.

### Links
- Live app: https://santaops.compassultra.com (self-hosted; public visitors replay labelled recorded live Meko runs; live runs are operator-only to protect the free Meko quota; recorded runs stay available if the live API is briefly unreachable)
- Repository: https://github.com/DaCameraGirl/SantaOps
- Demo video (2:53): [VIDEO_URL]

### Problem statement
Multi-agent systems forget. Each agent keeps its own history, so when one agent learns something (a stock shortage, a customer constraint, a safety rule), the others either never hear about it or get the entire conversation history pasted into their prompts. That breaks in three ways. Agents act on stale or contradictory information. Prompts grow with every step, so cost climbs and the relevant facts get buried. And when something goes wrong, nobody can say which piece of information caused a decision. A crashed or restarted agent starts from zero.

Christmas Eve logistics is a vivid, high-pressure version of this. Inventory, recipient preferences, weather, routing and reindeer capacity are all owned by different specialists, and all change in real time.

### Solution
SantaOps is a command center where eight specialised agents (Santa Commander, Gift Intelligence, Workshop Operations, Sleigh Logistics, Weather Intelligence, Reindeer Operations, Memory & Context, Audit & Compliance) coordinate through one Meko datapack instead of through each other's histories.

- Every fact, preference, constraint and decision is written once with `memory_add`. Each record carries a structured header: key, version, author agent, mission, correlation ID and evidence IDs.
- Each agent retrieves only the slice it needs with `context_search`.
- The Memory & Context agent enforces versioning (the old version is marked superseded with `memory_update`), skips duplicate writes, and resolves conflicts by domain authority, then recency.
- Audit & Compliance checks every decision has evidence and is reflected in the routes, and writes a human-readable explanation.
- Each agent session is its own Meko conversation, with reasoning saved through `conversation_add_message`.

Seven executable scenarios demonstrate it:
1. Main delivery mission: a shortage, a severe Tokyo storm, a reindeer capacity limit, and Santa choosing between competing recommendations.
2. Conflicting intelligence, resolved by domain authority.
3. A failed agent, recovered from shared memory.
4. Duplicate gift detection, including history from a previous mission.
5. A changing recipient preference, versioned.
6. Emergency rerouting decided by doctrine stored in an earlier mission.
7. A cold restart in which every agent starts empty and recovers prior context from Meko.

### How we used Meko
- **Datapack:** one `SantaOps` datapack shared by all eight agents (created via the Meko REST Datapack API).
- **Memory:** `memory_add` for every operational fact and decision; `memory_update` to supersede versions; `memory_get_all` for the datapack explorer and baseline.
- **Context search:** `context_search` is the only way agents get context. Meko's relevance scores and `match_quality` bands are shown in the UI for each retrieval.
- **Conversations and traces:** one Meko conversation per agent session (`conversation_create` with `session_id`), and per-agent turn summaries with reasoning via `conversation_add_message`.
- **Session isolation with shared knowledge:** each agent writes under its own `agent_id`, and searches span all agents' memories, so knowledge is shared while authorship stays traceable.
- **Knowledge base:** the North Pole Operations Handbook is uploaded to the datapack's Meko knowledge base; `context_search` returns handbook sections next to memories, and decisions cite them as evidence.
- **Artifacts:** Audit & Compliance stores each mission's audit report with `artifact_put`; it reads back from a new process (`docs/meko-persistence-check.txt`).
- **Token tracking and learning:** each retrieval's estimated prompt size is recorded with `track_token_usage`, and the Datapack tab shows Meko's `selflearning_status` (searches, match quality, open to-dos).
- **Resilience:** timeouts, bounded retries, explicit degraded mode, and no retries on quota or auth errors. The UI badge shows LIVE MEKO only after a successful `datapack_describe`; the offline development adapter is always labelled "DEV ADAPTER · NOT MEKO".

### Measurable results
Measured on live Meko Cloud on Dec 26, 2026 (UTC). Reproducible with `npm run bench`; raw data in `benchmarks/results.json`.
- Estimated prompt size, averaged over 10 live global-delivery missions: 1,627 tokens with targeted Meko retrieval vs 73,120 with the full history (−97.8%); estimated input cost per task $0.0049 vs $0.219 at $3 per million tokens. Mission wall time 21.2 s with Meko (network calls) vs 0.14 s in-process. Keyword baseline without Meko, 10 runs: 3,143 vs 59,714 (−94.7%).
- Output quality stays equal: 7 objective mission checks score 1.0 on every run, with and without Meko.
- Retrieval accuracy on 10 labelled questions: recall@1 0.9, recall@5 0.9, MRR 0.90 (keyword baseline: 0.8 / 0.9 / 0.825). The one miss is correct versioning: the expected fact now exists only in a superseded version.
- `context_search` latency: p50 1,150 ms.
- Persistence: a cold restart in a new process recalled 4 of 4 prior decisions and preferences. A restarted Logistics agent recalled Santa's approved reroute. A doctrine stored in one mission decided a later one.
- Failure recovery: after three timeouts, Logistics planned from three hazards remembered in Meko.
- Tests: 28 unit and integration tests. On the public site (Dec 27, 2026): 23 deployment checks, 21 headless browser checks including a live Meko mission, 58 control checks covering every button and tab on desktop, tablet and phone, 17 connection-state checks (API down falls back to recorded runs, with retry), and 59 first-visitor experience checks (mission states, narration, results summary, judge guide, layout). Live mission evidence from the public site: `docs/evidence/public/`.

Methodology: the agents' decisions are deterministic and rule-based (no LLM calls), so runs are reproducible. Token figures are estimated prompt sizes, measured with a cl100k-compatible tokenizer, not billed model usage. Full details are in `docs/BENCHMARK-METHODOLOGY.md`.

### Real-world applications
The same pattern of specialist agents, one governed shared context and traced decisions carries directly beyond the Christmas theme:
- Logistics and supply chain: inventory, routing, carrier capacity and disruptions handled by cooperating agents that never relearn what another agent already knows.
- Operational intelligence: incident response and operations centres where every recommendation cites the evidence it used, and conflicting reports resolve by authority.
- Resilient multi-agent systems: agents that crash, restart or degrade and carry on from shared memory, with an audit trail for compliance.
- Lower cost at scale: each agent receives a targeted slice of context instead of the full history (about 98% fewer context tokens in our live runs).

### Architecture
Browser dashboard (vanilla JS, 2D canvas globe with Natural Earth data, d3) → Node/TypeScript API (zod-validated contracts, correlation IDs, run lock, rate limits, caching) → mission runtime (eight agent sessions with retries, timeouts and health) → `ContextStore` interface → Meko Cloud via MCP Streamable HTTP (`mcp.mekodata.ai/mcp`), with REST for datapack bootstrap. Diagram: `docs/ARCHITECTURE.md` (rendered: `docs/architecture.png`). Self-hosted behind a Cloudflare Tunnel; recorded live runs are served as static files, so judges can explore them even if the live API is briefly unavailable.

### Tech stack
TypeScript, Node.js, Meko (MCP + REST) on YugabyteDB, @modelcontextprotocol/sdk, zod, gpt-tokenizer, d3, topojson-client, Natural Earth (world-atlas), Vitest, Playwright (headless). Self-hosted on macOS (launchd) behind a Cloudflare Tunnel.

### Challenges
On a fresh Meko account, every MCP tool required a `conversation_id`, while `conversation_create` required a `datapack_id`, and datapack creation had been returning HTTP 500. We solved it with the documented REST endpoint `POST /api/v1/datapacks`, then ran everything over MCP. We also had to handle Meko's asynchronous indexing, so recall paths retry briefly, and its free-tier lifetime quotas, so the app uses caching, rate limits and labelled recorded replays.

### Limitations
- Agents are deterministic rule-based policies, not LLM agents. This is intentional for reproducibility, so token savings are estimates of prompt size.
- Weather, logistics and all recipients are synthetic and fictional.
- The benchmark is small (10 labelled questions, one mission) and synthetic.
- Public live runs are rate-limited to protect Meko free-tier quotas; recorded live runs are clearly labelled.
- Promotion to collective memory is not used yet; self-learning is read-only (status shown, no to-dos acted on).

### Originality
Built from scratch for ContextCon on Dec 25–26, 2026, by Angela Nelson (DaCameraGirl) with AI-assisted development. It doesn't fork any existing project. Open-source dependencies are listed in the README. Synthetic data only.

### Team
Angela Nelson (solo).
