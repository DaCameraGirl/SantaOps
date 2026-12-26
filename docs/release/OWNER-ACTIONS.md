# Owner-only actions (Angela)

Updated Dec 26, 2026. Production is self-hosted on CheetahCloud. There is no Vercel step anymore.

1. **Publish the address (2 minutes, Cloudflare dashboard).** In Zero Trust, go to Networks, then Tunnels. Open the existing tunnel **cheetahcloud** and add a public hostname: subdomain `santaops`, domain `compassultra.com`, path empty, type HTTP, URL `127.0.0.1:3120`. Then tell me, and I'll verify https://santaops.compassultra.com end to end. The Cloudflare token we have can only read, so it can't add this.
2. **Approve the history scrub** (`scripts/release/scrub-history.ps1`) before the repo goes public. No credentials are in any commit. Your Gmail address is still in 3 old versions of `docs/meko-probe.json` and is the author email on 7 commits. The script makes a private backup bundle, rehearses the rewrite in a test copy, and then force-pushes `main` and the tag.
3. **Approve making github.com/DaCameraGirl/SantaOps public.** The rules require a public or open-source repo. Do this after step 2.
4. **Upload** `docs/video/santaops-demo.mp4` (2:21) to YouTube (unlisted) or Google Drive (anyone with the link).
5. **Submit on HackerEarth** before **Jan 17, 2027, 11:59 PM PT**. Paste the answers from `docs/HACKEREARTH-ANSWERS.md` and fill in the video link.
6. Optional: tell HackerEarth ticket #53215278208 or the Meko Discord that the datapack issue was solved with the REST API.
7. Optional: rotate the Meko API key after judging. The live-run operator token is in the git-ignored `.env` on THE BEAST and in the iMac's private `~/SantaOps/app.env`.
