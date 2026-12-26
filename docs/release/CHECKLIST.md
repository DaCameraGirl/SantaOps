# SantaOps: ContextCon submission checklist

Deadline: **Jan 17, 2027, 11:59 PM PT** on HackerEarth. Status: **NOT SUBMITTED. Repo PRIVATE.**

## Done (verified)
- [x] Live Meko integration: datapack `SantaOps` (110e3770-c347-4f5b-9631-e713a06fcc91), probe write + cross-agent read-back
- [x] 8 agents, 7 scenarios, all run live on Meko (`benchmarks/live/*.log`)
- [x] Recorded live replays for all 7 scenarios, labelled "RECORDED LIVE MEKO RUN" (`public/recordings/`)
- [x] Quota protection: 30 s / 120 s server caches, global + per-client cooldown, daily cap, `SANTAOPS_LIVE_RUNS=off` switch
- [x] Benchmark with honest methodology (`docs/BENCHMARK-METHODOLOGY.md`, `benchmarks/results.json`)
- [x] Tests: 23 unit/integration; 13 headless browser checks against live Meko (desktop + 390 px mobile)
- [x] Demo video under 5 min: `santaops-demo.mp4` (2:30, captioned)
- [x] Screenshots (desktop, mobile, every Memory Intelligence tab)
- [x] README, architecture diagram (Mermaid), Meko integration doc, copy-ready HackerEarth answers
- [x] Credential audit: API key never in any commit; `.env` never tracked; no token patterns in history
- [x] Personal-info audit: Meko account email redacted from `docs/meko-probe.json` (current tree)

## Needs Angela
1. [ ] **Approve the Vercel connection** (prompt pending). Then I deploy, set env vars and verify the public URL. Or import the repo in Vercel yourself; env vars are listed in OWNER-ACTIONS.md.
2. [ ] **Approve the history scrub** (`scripts/release/scrub-history.ps1`) before going public. Older private commits still contain your Meko account email in `docs/meko-probe.json`, and every commit uses your personal Gmail as the author email. The script redacts both and force-pushes, with a local backup branch.
3. [ ] **Approve making the repo public** (the rules require a public or open-source repo).
4. [ ] **Upload `santaops-demo.mp4`** to YouTube (unlisted) or Google Drive (anyone with link).
5. [ ] **Paste the answers** from `HACKEREARTH-ANSWERS.md`, filling in [VERCEL_URL] and [VIDEO_URL].
6. [ ] **Submit on HackerEarth.**
7. [ ] Optional: tell HackerEarth ticket #53215278208 / Meko Discord that the datapack issue was resolved via the REST API.
8. [ ] Optional: rotate the Meko API key after judging.
