# Owner-only actions (Angela)

Updated Dec 26, 2026. Production is self-hosted on CheetahCloud. There is no Vercel step anymore.

1. **Publish the address (2 minutes, Cloudflare dashboard).** In Zero Trust, go to Networks, then Tunnels. Open the existing tunnel **cheetahcloud** and add a public hostname: subdomain `santaops`, domain `compassultra.com`, path empty, type HTTP, URL `127.0.0.1:3120`. Then tell me, and I'll verify https://santaops.compassultra.com end to end with `tests/e2e/public.mjs` (HTTPS, headers, operator gate, rate limits), the browser suites and a tunnel-recovery test. The Cloudflare token we have can only read, so it can't add this.
2. **Approve the history scrub** (`scripts/release/scrub-history.ps1`) before the repo goes public. No credentials are in any commit. Your Gmail address is still in 3 old versions of `docs/meko-probe.json` and is the author email on 7 commits. A verified backup and the full preview (old and new commit hashes, effect on tags and checkouts) are in Desktop\SantaOps-PRIVATE-Backup\HISTORY-CLEANUP-PREVIEW.md. The rehearsal passed. Every commit gets a new hash, both tags move, and the final files stay identical. The script makes a fresh backup, rehearses again, then force-pushes `main` and the tags.
3. **Approve making github.com/DaCameraGirl/SantaOps public.** The official checklist requires "Public or open-source code with setup instructions". Do this after step 2. See `docs/release/PUBLIC-RELEASE-REVIEW.md`, including two optional trims.
4. **Upload** `docs/video/santaops-demo.mp4` (2:55) to YouTube (unlisted) or Google Drive (anyone with the link).
5. **Submit on HackerEarth** before **Jan 17, 2027, 11:59 PM PT**. Paste the answers from `docs/HACKEREARTH-ANSWERS.md` and fill in the video link.
6. Optional: tell HackerEarth ticket #53215278208 or the Meko Discord that the datapack issue was solved with the REST API.
7. Optional: rotate the Meko API key after judging. The live-run operator token is in the git-ignored `.env` on THE BEAST and in the iMac's private `~/SantaOps/app.env`.
