# SantaOps — agent instructions and recovery checkpoint

Competition: ContextCon: Remember Everything (Meko by YugabyteDB, HackerEarth). Deadline Jan 17, 2027 11:59 PM PT. Internal target Dec 26, 2026.
Repo: github.com/DaCameraGirl/SantaOps (private until owner approves going public for submission).

## Standing rules (owner: Angela)
- Never open visible windows or steal focus on THE BEAST. Background processes: `Start-Process -WindowStyle Hidden` or Win32_Process with ShowWindow=0. Stop only processes you started, by PID.
- Never touch Angela's other projects/apps (Unreal, Blender, Ollama, Cheetah AI, other repos).
- Keep resource use low: no GPU-heavy work; headless browser tests only.
- Secrets live only in `.env` (git-ignored, THE BEAST) and `~/SantaOps/app.env` (mode 600, CheetahCloud host). Never commit or print `MEKO_API_KEY` or `SANTAOPS_OPERATOR_TOKEN`.
- Hosting: self-hosted on CheetahCloud behind the existing `cheetahcloud` Cloudflare Tunnel (Angela, Dec 26, 2026). No Vercel: do not create a Vercel project or ask for Vercel authorization. Do not buy domains.
- Do not open GitHub pull requests on this repo before the history scrub: PR refs would keep the unscrubbed commits forever. Merge locally with `--no-ff` and push `main`.
- Central ownership register: `DaCameraGirl/CheetahCloud-CICD` `docs/AI-Project-Ownership-and-Merge-Register.md` (record B-02, update by PR per its section 8).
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
- [x] Core, 8 agents, 7 scenarios, Meko + dev stores, API, local server (Vercel function removed Dec 26)
- [x] Dashboard UI (command center + Memory Intelligence), captioned demo video docs/video/santaops-demo.mp4 (2:55; Dec 26 the committed 2:21 MP4 was found truncated with no moov atom and unplayable, so it was re-encoded from docs/video/santaops-demo-raw.webm, cutting only the two waiting stretches 19-44.5 s and 149-164 s: H.264, faststart, verified with ffprobe and in headless Edge)
- [x] Tests: 23 unit/integration, 12 browser checks (live), live probe, live benchmark
- [x] Docs: README, docs/ARCHITECTURE.md, docs/MEKO-INTEGRATION.md, docs/SUBMISSION.md
- [x] Quota protection: caches, per-client + global cooldown, daily cap, SANTAOPS_LIVE_RUNS switch; recorded live replays in public/recordings (scripts/record-demos.ts, Meko-only)
- [x] Release audit: no credentials in history; probe email redacted in tree; history scrub prepared (scripts/release/scrub-history.ps1), NOT run (needs approval)
- [x] Desktop release folder: %USERPROFILE%\OneDrive\Desktop\SantaOps-Competition-Release (CHECKLIST.md)
- [x] Release candidate tag: v1.0.0-rc1
- [x] Production self-hosted (Dec 26): CheetahCloud host, `~/SantaOps`, launchd `com.angela.santaops` (app, 127.0.0.1:3200), `.origin-tunnel` (reverse SSH into the production VM, 127.0.0.1:3120), `.monitor` (every 2 min). Runbook: docs/DEPLOYMENT.md. Verified: 27/27 tests on the host, 21/21 e2e with a live Meko mission and 58/58 control checks against production through an SSH forward, hard-kill recovery 3 to 6 s (3 rounds), other services untouched.
- [x] Fixed: static handler crashed the server on directory paths; tsx loader deadlocked on restart (production now runs compiled JS); per-client limit collapsed behind the tunnel (CF-Connecting-IP); daily cap reset on restart (persisted).
- [ ] Public hostname `santaops.compassultra.com` -> `127.0.0.1:3120` on tunnel `cheetahcloud` (owner, Cloudflare dashboard; the vault token is read-only). Then verify the public URL.
- [x] Final release prep (Dec 26): verified backup bundle and history-cleanup rehearsal (Desktop\SantaOps-PRIVATE-Backup, preview with old-to-new hashes, not pushed); public release review (docs/release/PUBLIC-RELEASE-REVIEW.md); official checklist rechecked (video under 5 min, public or open-source repo mandatory); theme 08 results table with latency and cost; 10 traced decisions documented for theme 07; video verified end to end in headless Edge; tests/e2e/public.mjs ready (dry run 23/23 through an SSH forward).
- [ ] After the hostname: run tests/e2e/public.mjs, controls.mjs, a tunnel-recovery test against the public URL; record results here, in docs/DEPLOYMENT.md and in the register.
- [ ] After an approved cleanup: update the quoted hashes (this file, the register, the iMac RELEASE labels) with an old-to-new note.
- [ ] Owner: Cloudflare hostname, approve history scrub, approve going public, upload video, submit on HackerEarth (docs/release/OWNER-ACTIONS.md)

## Commands
- `npm run dev` — local server http://127.0.0.1:4747 (`npm run build && npm start` for production)
- `sh ~/SantaOps/ops/deploy-release.sh <tar> <commit>` / `--rollback` — on the CheetahCloud host
- `node tests/e2e/controls.mjs` — every control, three viewports, no Meko calls
- `npx tsx scripts/run-scenario.ts <id>` — run a scenario in the terminal
- `npm test` — unit + integration tests
- `npm run meko:probe` — verify live Meko connectivity
