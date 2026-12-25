# SantaOps: The North Pole Intelligence Command Center

Eight cooperating AI agents run Christmas Eve logistics on **one shared, persistent context in [Meko](https://docs.mekodata.ai/)** (Yugabyte's context engine, built on YugabyteDB). Agents never pass full histories to each other. They write versioned, provenance-tagged memories to a Meko datapack and pull back only the slice they need with `context_search`. When an agent crashes, restarts or a new mission starts days later, the context is still there.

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
| Token efficiency | Measured per retrieval with a real tokenizer, against sending the full history | `benchmarks/results.json` |

## Measured results (reproducible: `npm run bench`)

From `benchmarks/results.json` (live Meko, datapack `SantaOps`, seed 2026, tokenizer `gpt-tokenizer`, cl100k-compatible):

| Metric | Live Meko | Keyword dev baseline |
|---|---|---|
| Prompt tokens, global-delivery mission (10 retrievals) | **1,840** targeted vs 44,121 full history (**−95.8%**) | 1,243 vs 31,620 (−96.1%) |
| Retrieval recall@1 (10 labelled questions) | **0.9** | 0.8 |
| Retrieval recall@5 | **1.0** | 0.9 |
| Mean reciprocal rank | **0.95** | 0.825 |
| `context_search` latency p50 | 559 ms | n/a (in-process) |

Notes: the full-history baseline is what each agent would get if the whole ledger and event log were sent instead of targeted retrieval. The Meko datapack also held records from earlier runs (a noisier corpus) while the baseline was seeded fresh; Meko still ranked better. Labelled questions use natural language that does not repeat the record keys. These are our measurements on synthetic data, not general claims.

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
| Integration (all scenarios, determinism, persistence across store instances, API contract) | `npm run test:integration` | 13 passing |
| Browser E2E (headless Edge/Chromium: mission, tabs, conflict, restart, console, mobile overflow) | `npm run test:e2e` | 12 checks passing against live Meko |
| Live Meko probe | `npm run meko:probe` | write + cross-agent read-back verified, `docs/meko-probe.json` |

## Security and data

- `MEKO_API_KEY` lives only in `.env` (git-ignored) or host environment variables. It is sent only server-side as `Authorization: Bearer`; no API response includes it (tested).
- All recipients are fictional codes and first names at city-region level. No real children's data is collected.
- The public deployment rate-limits mission runs (cooldown + daily cap) to protect the Meko free-tier quotas.

## Demo video

`docs/video/santaops-demo.mp4` (2 min 30 s, captioned, recorded headless against live Meko).

## License

Apache-2.0. See [docs/SUBMISSION.md](docs/SUBMISSION.md) for the originality statement and known limitations.
