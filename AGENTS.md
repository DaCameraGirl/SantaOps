# SantaOps — agent instructions and recovery checkpoint

Competition: ContextCon: Remember Everything (Meko by YugabyteDB, HackerEarth). Deadline Jan 17, 2027 11:59 PM PT. Internal target Dec 26, 2026.
Repo: github.com/DaCameraGirl/SantaOps (private until owner approves going public for submission).

## Standing rules (owner: Angela)
- Never open visible windows or steal focus on THE BEAST. Background processes: `Start-Process -WindowStyle Hidden` or Win32_Process with ShowWindow=0. Stop only processes you started, by PID.
- Never touch Angela's other projects/apps (Unreal, Blender, Ollama, Cheetah AI, other repos).
- Keep resource use low: no GPU-heavy work; headless browser tests only.
- Secrets live only in `.env` (git-ignored) or Vercel env vars. Never commit or print `MEKO_API_KEY`.
- Do not claim Meko integration works unless a live run against Meko Cloud succeeded. Dev adapter output is always labelled `backend: "dev"`.
- Do not represent the entry as submitted until Angela submits it.

## Architecture (decisions)
- TypeScript, Node >= 20, ESM. Minimal deps: `@modelcontextprotocol/sdk`, `zod`, `gpt-tokenizer`.
- `src/context/` — `ContextStore` interface. `MekoContextStore` = real Meko Cloud via MCP Streamable HTTP at `https://mcp.mekodata.ai/mcp` (Bearer key + User-Agent, documented tools only). `DevContextStore` = isolated file adapter, NOT Meko.
- Records are Meko memories whose text starts with a `SANTAOPS|key=..|kind=..|agent=..|v=..|mission=..|corr=..|sup=..|ev=..` header (memory_add stores text as written) so provenance round-trips.
- Versioning: new version via `memory_add`, previous marked `[SUPERSEDED]` via `memory_update`. Identical writes are skipped (memory_add has no dedup).
- Conflicts: same key, different agent, same mission → `resolveConflict` (domain authority, else recency).
- Agents are deterministic policy agents (`src/agents/logic.ts`) that reason over retrieved context; reproducible for tests and judging.
- Token efficiency: every retrieval measures `gpt-tokenizer` tokens of (task + retrieved records) vs (task + full history of ledger + events).
- Serverless-friendly: one `POST /api/missions` runs a whole scenario and returns the event log; the UI replays it as animation.

## Meko provisioning status (RESOLVED Dec 25, 2026)
- Datapack `SantaOps` = 110e3770-c347-4f5b-9631-e713a06fcc91, created via REST `POST https://api.mekodata.ai/api/v1/datapacks` (201). MCP alone deadlocks: tools need conversation_id, conversation_create needs datapack_id.
- Meko quirks: `memory_add.metadata` must be a JSON string; every MCP call needs `conversation_id` (one per agent session via conversation_create session_id).
- Live verified: probe (docs/meko-probe.json), all 7 scenarios live (benchmarks/live/*.log), e2e 12/12 live, benchmark (benchmarks/results.json).
- Free-plan quotas are lifetime: ~1,000 context_search. Avoid unnecessary live runs; prefer dev backend for UI iteration.

## Progress checkpoint
- [x] Core, 8 agents, 7 scenarios, Meko + dev stores, API, local server, Vercel function
- [x] Dashboard UI (command center + Memory Intelligence), captioned demo video docs/video/santaops-demo.mp4 (2:30)
- [x] Tests: 23 unit/integration, 12 browser checks (live), live probe, live benchmark
- [x] Docs: README, docs/ARCHITECTURE.md, docs/MEKO-INTEGRATION.md, docs/SUBMISSION.md
- [x] Quota protection: caches, per-client + global cooldown, daily cap, SANTAOPS_LIVE_RUNS switch; recorded live replays in public/recordings (scripts/record-demos.ts, Meko-only)
- [x] Release audit: no credentials in history; probe email redacted in tree; history scrub prepared (scripts/release/scrub-history.ps1), NOT run (needs approval)
- [x] Desktop release folder: %USERPROFILE%\OneDrive\Desktop\SantaOps-Competition-Release (CHECKLIST.md)
- [x] Release candidate tag: v1.0.0-rc1
- [ ] Production deploy (Vercel connector authorization pending; env: SANTAOPS_CONTEXT_BACKEND=meko, MEKO_API_KEY, MEKO_DATAPACK_ID, cooldown/cap vars). Deployment URL: pending
- [ ] Owner: approve making repo public, upload video, submit on HackerEarth (see docs/release/OWNER-ACTIONS.md)

## Commands
- `npm run dev` — local server http://127.0.0.1:4747
- `npx tsx scripts/run-scenario.ts <id>` — run a scenario in the terminal
- `npm test` — unit + integration tests
- `npm run meko:probe` — verify live Meko connectivity
