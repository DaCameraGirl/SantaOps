# Owner-only actions

1. **Publish the address in Cloudflare.** In Zero Trust, go to Networks, then Tunnels, and open the existing tunnel. Add a public hostname: subdomain `santaops`, domain `compassultra.com`, path empty, type HTTP, URL `127.0.0.1:3120`. Then the public site is verified end to end with `tests/e2e/public.mjs`, the browser suites and a tunnel-recovery test.
2. **Choose how to finish the cleanup before going public.** GitHub keeps serving the old commits by their IDs after a force push. Either (a) ask GitHub Support to purge the cached commits (the list of commit IDs is kept privately), then make the repo public once they confirm, or (b) approve deleting and recreating the GitHub repository from the clean history (same name and URL, immediately clean; there are no issues, pull requests, stars or forks to lose).
3. **Upload** `docs/video/santaops-demo.mp4` (2:55) to YouTube (unlisted) or Google Drive (anyone with the link).
4. **Submit on HackerEarth** before **Jan 17, 2027, 11:59 PM PT**. Paste the answers from `docs/HACKEREARTH-ANSWERS.md` and add the video link.
5. Optional: rotate the Meko API key after judging, then update the server's private settings file.
