# SantaOps: ContextCon submission checklist

Deadline: **Jan 17, 2027, 11:59 PM PT** on HackerEarth. Status: **NOT SUBMITTED. Repo PRIVATE.**

## Done (verified)
- [x] Live Meko integration: datapack `SantaOps` (110e3770-c347-4f5b-9631-e713a06fcc91), probe write + cross-agent read-back
- [x] 8 agents, 7 scenarios, all run live on Meko (`benchmarks/live/*.log`)
- [x] Recorded live replays for all 7 scenarios, labelled "RECORDED LIVE MEKO RUN" (`public/recordings/`)
- [x] Quota protection: 30 s / 120 s server caches, global + per-client cooldown, daily cap, `SANTAOPS_LIVE_RUNS=off` switch
- [x] Benchmark with honest methodology (`docs/BENCHMARK-METHODOLOGY.md`, `benchmarks/results.json`)
- [x] Tests: 27 unit/integration; 21 headless browser checks against production with a live Meko mission; 58 control checks (every button and tab, desktop 1440, tablet 820, phone 390)
- [x] Self-hosted production on CheetahCloud (`docs/DEPLOYMENT.md`): isolated launchd jobs, loopback only, automatic restart (recovers from a hard kill in 3 to 6 s), monitor, persisted daily cap, automatic rollback on a failed deploy
- [x] Demo video under 5 min: `santaops-demo.mp4` (2:55, captioned)
- [x] Screenshots (desktop, mobile, every Memory Intelligence tab)
- [x] README, architecture diagram (Mermaid), Meko integration doc, copy-ready HackerEarth answers
- [x] Credential audit: API key never in any commit; `.env` never tracked; no token patterns in history
- [x] Personal-info audit: Meko account email redacted from `docs/meko-probe.json` (current tree)

## Needs Angela
See `OWNER-ACTIONS.md`. In short: add the Cloudflare public hostname, approve the history scrub, approve going public, upload the video, then submit.
