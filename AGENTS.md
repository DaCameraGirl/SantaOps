# SantaOps: agent instructions and recovery checkpoint

Competition: ContextCon: Remember Everything (Meko by YugabyteDB, on HackerEarth). Deadline Jan 17, 2027, 11:59 PM PT.
Repo: github.com/DaCameraGirl/SantaOps. Live: https://santaops.compassultra.com (self-hosted).
The owner keeps private operator notes (machines, coordination, history) outside this repository. Read them first if you have access.

## Standing rules (owner: Angela)
- Background processes run hidden and never take focus. Stop only the processes you started, by PID.
- Never touch the owner's other projects, apps or repositories.
- Keep resource use low: no GPU-heavy work, headless browser tests only.
- Secrets live only in the git-ignored `.env` and on the host in `~/SantaOps/app.env` (mode 600). Never commit or print `MEKO_API_KEY` or `SANTAOPS_OPERATOR_TOKEN`.
- Hosting: self-hosted behind the owner's existing Cloudflare Tunnel. No third-party hosting platforms. Do not buy domains or services.
- Commit authorship uses the GitHub noreply address `79058390+DaCameraGirl@users.noreply.github.com`.
- Do not claim the Meko integration works unless a live run against Meko Cloud succeeded. Dev adapter output is always labelled `backend: "dev"`.
- Do not represent the entry as submitted until Angela submits it.

## Architecture (decisions)
- TypeScript, Node >= 20, ESM. Minimal dependencies: `@modelcontextprotocol/sdk`, `zod`, `gpt-tokenizer`.
- `src/context/` holds the `ContextStore` interface. `MekoContextStore` is real Meko Cloud via MCP Streamable HTTP at `https://mcp.mekodata.ai/mcp` (Bearer key and User-Agent, documented tools only). `DevContextStore` is an isolated file adapter, not Meko.
- Records are Meko memories whose text starts with a `SANTAOPS|key=..|kind=..|agent=..|v=..|mission=..|corr=..|sup=..|ev=..` header (`memory_add` stores the text as written), so provenance round-trips.
- Versioning: a new version goes through `memory_add`, and the previous one is marked `[SUPERSEDED]` via `memory_update`. Identical writes are skipped.
- Conflicts: same key, different agent, same mission -> `resolveConflict` (domain authority, else recency).
- Agents are deterministic policy agents (`src/agents/logic.ts`) that reason over retrieved context, so runs are reproducible.
- Token efficiency: every retrieval measures `gpt-tokenizer` tokens of (task + retrieved records) against (task + full history).
- One `POST /api/missions` runs a whole scenario and returns the event log; the UI replays it as an animation.

## Meko notes
- Datapack `SantaOps` was created through the REST Datapack API, because the MCP tools need a conversation ID and `conversation_create` needs a datapack ID.
- `memory_add.metadata` must be a JSON string. Every MCP call needs `conversation_id` (one per agent session, via `conversation_create` with `session_id`).
- Free-plan quotas are lifetime (about 1,000 `context_search` calls). Avoid unnecessary live runs and use the dev backend for UI work.

## Progress checkpoint
- [x] Core, 8 agents, 7 scenarios, Meko and dev stores, API, server
- [x] Dashboard (command center and Memory Intelligence), captioned demo video `docs/video/santaops-demo.mp4` (2:55, H.264, verified end to end)
- [x] Tests: 27 unit and integration; 21 browser checks with a live Meko mission; 58 control checks on desktop, tablet and phone; `tests/e2e/public.mjs` for the public URL
- [x] Docs: README, ARCHITECTURE, MEKO-INTEGRATION, DEPLOYMENT, BENCHMARK-METHODOLOGY, SUBMISSION, HACKEREARTH-ANSWERS
- [x] Quota protection: caches, operator-only live runs, global and per-visitor cooldowns, a daily cap kept across restarts, labelled recorded live replays
- [x] Self-hosted production (`docs/DEPLOYMENT.md`): loopback only, automatic restart and monitoring, automatic rollback on a failed deploy
- [x] Release review (`docs/release/PUBLIC-RELEASE-REVIEW.md`); personal information removed from history with the owner's approval (Dec 26, 2026); Apache-2.0 LICENSE and NOTICE added
- [x] Repository public (Dec 26, 2026, owner-approved). Old cached commits accepted as is; no further cleanup, deletion or recreation. Logged-out clone verified: build and 27/27 tests
- [x] Public URL verified end to end (Dec 27, 2026): public 23/23, browser 21/21 with a live Meko mission, controls 58/58, resilience 17/17, tunnel recovery 6.8 s. Evidence in `docs/evidence/public/`. Startup falls back to `public/recordings/bootstrap.json` when the API is unreachable.
- [x] Demo experience (Dec 27, 2026): mission status (Ready, Running, Completed, Recovered, Failed), progress, plain-language narration, results summary, in-app judge guide (`docs/JUDGES.md`), and a layout with the log and memory beside the globe. Verified on the public site.
- [ ] Owner: upload the video, then submit on HackerEarth (`docs/release/OWNER-ACTIONS.md`)

## Commands
- `npm run dev` starts the local server at http://127.0.0.1:4747. For production: `npm run build && npm start`.
- `sh ~/SantaOps/ops/deploy-release.sh <tar> <commit>` deploys on the host; `--rollback` rolls back.
- `npm test` runs the unit and integration tests.
- `node tests/e2e/controls.mjs` checks every control on three screen sizes, with no Meko calls.
- `node tests/e2e/experience.mjs` checks mission states, narration, results and layout. `node tests/e2e/public.mjs` checks the public deployment; `node tests/e2e/resilience.mjs` checks loading, offline fallback and retry.
- `npx tsx scripts/run-scenario.ts <id>` runs a scenario in the terminal.
- `npm run meko:probe` verifies live Meko connectivity.

<!-- quality-standards v1 (Angela, 2026-12-27). Keep this block the same in every project; put project details outside it. -->
## Quality and release standards (permanent, every project)

AI-generated code meets the same standards as professionally developed human-written code.

- Every change has a regression test. Never weaken, skip or delete an existing assertion just to make CI pass.
- Every control must do its job, not just react to a click. Test complete customer workflows through the real interface.
- Games: real gameplay and visual acceptance. Desktop: the installed package. Mobile: emulator and physical device are separate results.
- Verify security, account isolation, permissions, billing, persistence and recovery where they apply.
- A deployment names the exact verified commit, has a rollback procedure, and is checked after it is live.
- Call a check passed, failed, skipped, not run, unavailable or not applicable, and say where it ran. Never report a skipped, unavailable or unexecuted test as passed.
- High-risk changes (sign-in, permissions, billing, stored data, secrets, deployment, CI) get a review from another session or Angela wherever practical. Write down who reviewed.
- Severity decides: open critical defects block a release; unrelated cosmetic ones do not delay verified improvements.
- Production issue: reproduce it, find the root cause, fix it, add a test that fails without the fix.
- Ownership, deployment procedures and resource limits stay as they are. No second testing project, no restart of finished work.
<!-- /quality-standards -->
