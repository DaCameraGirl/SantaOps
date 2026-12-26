# Owner-only actions

1. **Publish the address in Cloudflare.** The existing tunnel is remotely managed and healthy; its account is noted privately. Either add the hostname in that account (Networks, then Tunnels, then Public hostname: `santaops` . `compassultra.com`, HTTP, `127.0.0.1:3120`), or provide a scoped API token (Account: Cloudflare Tunnel Edit; Zone compassultra.com: DNS Edit) through the secure credential form so the agent adds it while keeping every existing route. Then run `tests/e2e/public.mjs`, the browser suites and a tunnel-recovery test.
2. Done (Dec 26, 2026): the repository is public. Angela accepted the old commit metadata as is; no further cleanup.
3. **Upload** `docs/video/santaops-demo.mp4` (2:55) to YouTube (unlisted) or Google Drive (anyone with the link).
4. **Submit on HackerEarth** before **Jan 17, 2027, 11:59 PM PT**. Paste the answers from `docs/HACKEREARTH-ANSWERS.md` and add the video link.
5. Optional: rotate the Meko API key after judging, then update the server's private settings file.
