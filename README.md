# SantaOps: The North Pole Intelligence Command Center

Eight cooperating AI agents run Christmas Eve logistics on **one shared, persistent context in [Meko](https://docs.mekodata.ai/)** (Yugabyte's context engine, built on YugabyteDB). Agents never pass full histories to each other. They write versioned, provenance-tagged memories to a Meko datapack and pull back only the slice they need with `context_search`. When an agent crashes, restarts or a new mission starts days later, the context is still there.

**Live app:** https://santaops.compassultra.com (self-hosted; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)) · **Demo video:** `docs/video/santaops-demo-narrated.mp4` (2:53, narrated) · **Judges:** [docs/JUDGES.md](docs/JUDGES.md)

Built for **ContextCon: Remember Everything** (Meko by YugabyteDB × HackerEarth). It fits Theme 07 (Best auditability) and Theme 08 (Token efficiency).

![Command center](docs/screenshots/desktop-mission-complete.png)

## What it demonstrates (all verified against live Meko Cloud)

| Capability | How SantaOps shows it | Evidence |
|---|---|---|
| Cross-agent context sharing | Gift Intelligence writes a shortage; Workshop retrieves it with `context_search` and proposes replacements | `benchmarks/live/global-delivery.log` |
| Persistent memory across sessions | `restart-recall` runs in a **new process** and recovers 4/4 prior keys from Meko | `benchmarks/live/restart-recall.log` |
| Prior decisions influence new ones | Santa's storm doctrine, stored in one mission, decides a later emergency reroute | `emergency-reroute.log`: "Doctrine recalled from a previous mission" |
| Versioning | `memory_add` writes v2, `memory_update` marks v1 `[SUPERSEDED]`; Workshop builds only the latest preference | `preference-change.log` |
| Conflict resolution | Two agents disagree on Berlin weather; the domain-authority rule keeps Weather Intelligence's value | `conflicting-intel.log` |
| Failure recovery | Weather agent times out 3×, retries then degrades; Logistics plans from hazards remembered in Meko | `agent-failure.log` |
| Traceable decisions | Every decision lists the Meko memory IDs that influenced it; each agent session is a Meko conversation | Decision audit tab |
| Token efficiency | Estimated per retrieval with a real tokenizer vs full history; recorded in Meko via `track_token_usage` | `benchmarks/results.json` |
| Shared knowledge | North Pole Operations Handbook uploaded to the Meko knowledge base; agents cite sections as evidence | `knowledge/`, Decision audit tab |
| Artifacts | Audit & Compliance stores each mission's audit report with `artifact_put`; read back from a new process | `docs/meko-persistence-check.txt` |

## Measured results (reproducible: `npm run bench`)

From `benchmarks/results.json` (live Meko, datapack `SantaOps`, seed 2026, tokenizer `gpt-tokenizer`, cl100k-compatible), Dec 26, 2026 UTC:

| Metric | Live Meko | Keyword dev baseline |
|---|---|---|
| Runs of the global-delivery mission | 10 (1 headline + 9 repeats) | 10 |
| Avg estimated prompt tokens per mission, targeted vs full history | **1,627 vs 73,120 (−97.8%)** | 3,143 vs 59,714 (−94.7%) |
| Mission quality score (7 objective checks, same for both) | **1.0** on every run | 1.0 |
| Retrieval recall@1 / recall@5 / MRR (10 labelled questions) | **0.9 / 0.9 / 0.90** | 0.8 / 0.9 / 0.825 |
| `context_search` latency p50 | 1,150 ms | in-process |

**Methodology (important):** agent decisions are deterministic and rule-based (no LLM calls), so runs are reproducible. Token figures are **estimated prompt sizes**, not billed model usage; they are also recorded per agent in Meko with `track_token_usage`, labelled `model: estimate:cl100k-prompt`. The full-history baseline includes the handbook, all SantaOps records and all mission events. See [docs/BENCHMARK-METHODOLOGY.md](docs/BENCHMARK-METHODOLOGY.md).

**Regression found and fixed:** after the knowledge base and many versions were added, live recall@5 fell to 0.6 and mission quality to 0.86, because superseded versions were filling the top results. Retrieval now over-fetches and keeps the top current records, while old versions stay in Meko for audit. Quality is back to 1.0. The one remaining miss ("Why was Sydney airspace a problem?" → `weather:AU`) is correct versioning: two scenarios alternately rewrite `weather:AU`, and its current version (v7) is a blizzard, so the airspace closure only exists in superseded history. We did not change the question or its expected answer. An earlier Dec 25 run, before this churn, measured recall@5 1.0.
### Theme 08 results table (10 runs each, same inputs, seed 2026)

| | Without Meko (dev keyword adapter, 10 runs) | With Meko (live datapack, 10 runs) |
|---|---|---|
| Total estimated prompt tokens, targeted retrieval | 31,432 | **16,270** |
| Total estimated prompt tokens if the full history were sent | 597,142 | 731,203 |
| Tokens per task (targeted vs full history) | 3,143 vs 59,714 (−94.7%) | **1,627 vs 73,120 (−97.8%)** |
| Mission wall time per task | 0.14 s (in-process) | 21.2 s (network calls to Meko, writes and indexing waits) |
| Estimated input cost per task at $3 per million tokens (targeted vs full history) | $0.0094 vs $0.179 | **$0.0049 vs $0.219** |
| Quality score (7 objective mission checks) | 1.0 on every run | 1.0 on every run |

How to read this: the agents are deterministic and make no LLM calls, so the token figures are estimated prompt sizes, not billed usage. The full-history figure is what each agent's prompt would contain if the whole ledger, handbook and event log were passed instead of a targeted retrieval. It is measured on the same runs. Cost uses the $3 per million input tokens rate from the ContextCon page and is illustrative. Meko is slower in wall time because every retrieval and write is a network call. The Meko column is 1 headline run and 9 repeats from `benchmarks/results.json`. Method: [docs/BENCHMARK-METHODOLOGY.md](docs/BENCHMARK-METHODOLOGY.md).

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the diagram and design decisions, and [docs/MEKO-INTEGRATION.md](docs/MEKO-INTEGRATION.md) for exactly which Meko tools are used and why.

```
Browser (vanilla JS, canvas globe, d3) ──HTTP──► API service (Node/TS, zod-validated)
                                                   │  Mission runtime: 8 agents, retries, timeouts, health
                                                   ▼
                                         ContextStore interface
                                  ┌────────────────┴────────────────┐
                       MekoContextStore (LIVE)            DevContextStore (NOT Meko)
                MCP Streamable HTTP → mcp.mekodata.ai     local JSON file, for offline dev/CI
                REST → api.mekodata.ai (datapack bootstrap)
```

## The agents

| Agent | Responsibility |
|---|---|
| Santa Commander | Loads doctrine from memory, delegates, arbitrates competing recommendations, approves decisions |
| Gift Intelligence | Recipient preferences and constraints, shortages, duplicates (including history from memory) |
| Workshop Operations | Inventory, compatible replacements, bottlenecks |
| Sleigh Logistics | Routes east-to-west following midnight; reroutes hazards using the stored safety threshold |
| Weather Intelligence | Deterministic simulated hazards; broadcasts disruptions |
| Reindeer Operations | Readiness, rest requirements, capacity |
| Memory & Context | Versioning, deduplication, conflict detection and resolution, propagation |
| Audit & Compliance | Checks every decision has evidence and is reflected in routes; writes explanations |

The agents are deterministic policy agents. They reason over the context they retrieve, so runs are reproducible for judging and testing. Meko is the only memory they share.

## Run it

Requirements: Node 20+, a Meko account and API key (Meko portal → Settings → API Keys).

```bash
git clone https://github.com/DaCameraGirl/SantaOps && cd SantaOps
npm install
cp .env.example .env              # set MEKO_API_KEY and SANTAOPS_CONTEXT_BACKEND=meko
npx tsx scripts/meko-rest-datapack.ts create SantaOps   # once: creates the datapack via REST, prints its id
# put the id in MEKO_DATAPACK_ID (optional; otherwise it is found by name)
npm run meko:probe                # proves write + cross-agent read-back on live Meko
npm run dev                       # http://127.0.0.1:4747
```

Run a scenario from the terminal: `npx tsx scripts/run-scenario.ts global-delivery` (also `conflicting-intel`, `agent-failure`, `duplicate-gifts`, `preference-change`, `emergency-reroute`, `restart-recall`).

Without a key, set `SANTAOPS_CONTEXT_BACKEND=dev`. The UI then shows an amber **DEV ADAPTER · NOT MEKO** badge and every record is tagged `backend: "dev"`. Live mode shows a green **LIVE MEKO** badge only after a successful `datapack_describe`.

## Tests

| Suite | Command | Status |
|---|---|---|
| Unit (agent logic, codec, policies) | `npm run test:unit` | 10 passing |
| Integration (all scenarios, determinism, persistence across store instances, API contract, self-hosted server: Cloudflare client IP, cap kept across restart, liveness, directory-path crash fix) | `npm run test:integration` | 17 passing |
| Browser E2E (headless Edge: operator gate, live mission, knowledge + artifact evidence, labelled replay, conflict, restart, console, mobile) | `npm run test:e2e` | 21 checks passing against the production deployment and live Meko |
| Every control (7 live + 7 replay buttons, speed, 6 tabs) on desktop, tablet and phone, public visitor, no Meko calls | `node tests/e2e/controls.mjs` | 58 checks passing against production |
| Live Meko probe | `npm run meko:probe` | write + cross-agent read-back verified, `docs/meko-probe.json` |

## Production

Live at **https://santaops.compassultra.com**. It is self-hosted on a macOS server behind a Cloudflare Tunnel, isolated under launchd with automatic restart and monitoring. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). For production, `npm run build` then `npm start` runs the compiled server.

## Protecting the Meko quota: live runs vs recorded replays

Meko's Free plan has a lifetime allowance of about 1,000 `context_search` calls, so:
- **Run live** executes the mission on the server against Meko. In production it requires an operator token (`SANTAOPS_OPERATOR_TOKEN`, sent as `x-santaops-operator`; open the site once with `?operator=<token>`), which holds across serverless instances and cold starts. Public visitors and judges see every scenario as a labelled recorded live run. Live runs are also rate-limited by a global cooldown, a per-client cooldown and a daily cap (`SANTAOPS_RUN_COOLDOWN_MS`, `SANTAOPS_CLIENT_COOLDOWN_MS`, `SANTAOPS_DAILY_RUN_CAP`), and can be switched off with `SANTAOPS_LIVE_RUNS=off`.
- **Replay recorded** plays a run previously recorded live on Meko (`public/recordings/*.json`, made by `scripts/record-demos.ts`, which refuses to record unless Meko is live). The UI labels it `RECORDED LIVE MEKO RUN · <time> · <mission id> · replay, no new Meko calls`.
- Health and datapack listings are cached server-side (30 s and 120 s), and the cache is invalidated after every live mission.

## Security and data

- `MEKO_API_KEY` lives only in `.env` (git-ignored) or host environment variables. It is sent only server-side as `Authorization: Bearer`; no API response includes it (tested).
- All recipients are fictional codes and first names at city-region level. No real children's data is collected.
- The public deployment rate-limits mission runs (cooldown + daily cap) to protect the Meko free-tier quotas.

## Demo video

`docs/video/santaops-demo.mp4` (2:53, 1920x1080 H.264, captioned, recorded Dec 27, 2026 from the public site; transcript in `docs/video/TRANSCRIPT.md`). Every mission shown is a labelled recorded live Meko run; the fresh live execution is shown only as verified evidence.

## License

Apache-2.0. See [docs/SUBMISSION.md](docs/SUBMISSION.md) and [docs/HACKEREARTH-ANSWERS.md](docs/HACKEREARTH-ANSWERS.md) for the originality statement and known limitations.
