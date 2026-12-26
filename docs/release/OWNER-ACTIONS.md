# Owner-only actions

1. **Publish the address in Cloudflare.** In Zero Trust, go to Networks, then Tunnels, and open the existing tunnel. Add a public hostname: subdomain `santaops`, domain `compassultra.com`, path empty, type HTTP, URL `127.0.0.1:3120`. Then the public site is verified end to end with `tests/e2e/public.mjs`, the browser suites and a tunnel-recovery test.
2. Done (Dec 26, 2026): the repository is public. Angela accepted the old commit metadata as is; no further cleanup.
3. **Upload** `docs/video/santaops-demo.mp4` (2:55) to YouTube (unlisted) or Google Drive (anyone with the link).
4. **Submit on HackerEarth** before **Jan 17, 2027, 11:59 PM PT**. Paste the answers from `docs/HACKEREARTH-ANSWERS.md` and add the video link.
5. Optional: rotate the Meko API key after judging, then update the server's private settings file.
