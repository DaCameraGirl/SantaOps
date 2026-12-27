# ContextCon submission package (DRAFT, pending Angela's approval; NOT submitted)

## Checklist against official requirements
| Requirement | Status |
|---|---|
| Uses Meko as the context layer, on YugabyteDB | Done: live Meko Cloud datapack `SantaOps` |
| Demo video under 5 minutes | Done: `docs/video/santaops-demo-narrated.mp4` (2:53, spoken narration and captions; captions-only version `docs/video/santaops-demo.mp4`; transcript `docs/video/TRANSCRIPT.md`). Upload to YouTube/Drive (owner action) |
| Public or open-source GitHub repo with setup instructions | Public (Dec 26, 2026), Apache-2.0; setup verified from a logged-out clone (npm ci, build, 27/27 tests) |
| Documentation: architecture and Meko usage (optional) | `docs/ARCHITECTURE.md`, `docs/MEKO-INTEGRATION.md` |
| Measured token or relevance numbers (optional) | `benchmarks/results.json`, summarised in README |
| Live URL (not required by the rules; hosting is unrestricted) | https://santaops.compassultra.com, self-hosted on a macOS server behind a Cloudflare Tunnel. Public and verified Dec 27, 2026 (see docs/DEPLOYMENT.md acceptance results and docs/evidence/public/) |
| Theme 08 deliverable: at least 10 runs with and without Meko, plus a comparison table | Done: 10 keyword-baseline runs and 10 live Meko runs, table in README and `benchmarks/results.json` |

## Final package
| Item | Value |
|---|---|
| Website | https://santaops.compassultra.com (public, verified Dec 27, 2026) |
| Repository | https://github.com/DaCameraGirl/SantaOps (public) |
| Demo video | `docs/video/santaops-demo.mp4` (2:53, 1920x1080 H.264, captioned, recorded Dec 27, 2026 from the public site; transcript in `docs/video/TRANSCRIPT.md`). Every mission shown is a labelled recorded live Meko run; the fresh live execution is shown only as verified evidence. Upload link pending. |
| Architecture | `docs/ARCHITECTURE.md` (diagram also as `docs/architecture.png`), `docs/MEKO-INTEGRATION.md`, `docs/DEPLOYMENT.md` |
| Metrics | README "Theme 08 results table", `docs/BENCHMARK-METHODOLOGY.md`, `benchmarks/results.json` |
| Answers to paste | `docs/HACKEREARTH-ANSWERS.md` |
| Release candidate | tag `v1.0.0-rc2` |

## Title
SantaOps: The North Pole Intelligence Command Center

## Theme
07 Best auditability (primary) and 08 Token efficiency. Also eligible for "Best use of shared memory".

## Short description (≈60 words)
Eight cooperating AI agents run Christmas Eve on one shared Meko datapack. Instead of passing histories around, they write versioned, provenance-tagged memories and retrieve only what they need. Conflicts get resolved, a crashed agent recovers from memory, and a past decision steers the next mission. In our measurements this used 97.8% fewer prompt tokens at equal mission quality.

## Full description
SantaOps is a cinematic command center where Santa Commander, Gift Intelligence, Workshop Operations, Sleigh Logistics, Weather Intelligence, Reindeer Operations, Memory & Context, and Audit & Compliance work a live mission together. Every piece of operational knowledge (a shortage, a gift allergy, a blizzard, a resting reindeer, Santa's safety doctrine) is written once to a Meko datapack with `memory_add`, tagged with author agent, version, mission, correlation ID and evidence. Every agent pulls only the slice it needs with `context_search`.

What makes Meko essential:
- **Cross-agent context**: Workshop proposes replacements from a shortage that Gift Intelligence wrote.
- **Memory that outlives sessions**: Sleigh Logistics is killed mid-mission and recalls Santa's decision from Meko. A cold restart in a new process recovers 4/4 keys.
- **Decisions shaped by history**: a safety doctrine stored in one mission decides a later emergency reroute.
- **Versioning and conflicts**: preference changes are versioned (old ones marked superseded with `memory_update`). Contradictory weather reports get resolved by domain authority and logged.
- **Graceful failure**: when Weather Intelligence times out, Logistics plans from the hazards it remembers in Meko.
- **Audit**: each decision lists the Meko memory IDs behind it, and each agent session is a Meko conversation with reasoning traces.
- **Shared knowledge and artifacts**: the operations handbook lives in the Meko knowledge base and is cited as evidence; each audit report is stored as a datapack artifact.
- **Measured efficiency**: each retrieval is tokenized against the full-history alternative and recorded with `track_token_usage`. Average 1,627 vs 73,120 tokens per task (−97.8%) over 10 live runs, mission quality 1.0 on every run, recall@1 0.9, recall@5 0.9, MRR 0.90, reproducible with `npm run bench`.

## How Meko is used
See `docs/MEKO-INTEGRATION.md`. Tools: `context_search`, `memory_add`, `memory_update`, `memory_get_all`, `conversation_create`, `conversation_add_message`, `datapack_describe`, `artifact_put`, `track_token_usage`, `selflearning_status`, plus REST `/datapacks` (bootstrap) and the knowledge-base document upload.

## Originality statement
SantaOps was designed and built from scratch for ContextCon between Dec 25 and Dec 26, 2026, by Angela Nelson (DaCameraGirl) with AI-assisted development (Perplexity Computer). It doesn't fork any existing project. Third-party components: Meko (context engine), `@modelcontextprotocol/sdk`, `zod`, `gpt-tokenizer`, d3, topojson-client, and Natural Earth land data via `world-atlas`. All operational data is synthetic and fictional.

## Known limitations and dependencies
- Agents are deterministic rule-based policies rather than LLM calls. This is intentional for reproducibility, so the token figures measure prompt payloads that would be sent, not billed LLM usage.
- Weather and logistics are simulated. Recipients are fictional.
- Meko Free-plan quotas limit public runs, so the deployment applies a cooldown and a daily cap.
- Meko indexes memories asynchronously; recall paths retry for up to about 15 s.
- Promotion to collective memory isn't used yet; self-learning is shown read-only.
- Datapack bootstrap uses the REST API because of the MCP `conversation_id`/`datapack_id` dependency described in `docs/MEKO-INTEGRATION.md`.
- Dependencies: Node 20+, a Meko account and API key, and any host that can run a Node service. Production is self-hosted (see `docs/DEPLOYMENT.md`).

## Judge guide
See `docs/JUDGES.md` (also built into the site): how to evaluate in 3 minutes, live API status vs recorded replay, simulated failures, and how authorized judges can run a fresh live mission without credentials being exposed and within enforced limits.
