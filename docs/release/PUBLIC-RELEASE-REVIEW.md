# Public release review (Dec 26, 2026)

Review of every tracked file (95 files) and the full Git history before the repository goes public. Angela approved public visibility on Dec 26, 2026.

## Result

| Check | Result |
|---|---|
| Credentials (Meko key, operator token, GitHub/OpenAI/AWS key patterns, private keys) | None in any file or any commit. Values were compared directly, not only by pattern. |
| `.env` files | Never tracked; only `.env.example` (placeholders). |
| Email addresses in files | None in the current tree. 3 old versions of `docs/meko-probe.json` contain the Meko account email; the history cleanup redacts them. |
| Commit author email | 7 older commits use a personal address; the history cleanup replaces it with the GitHub noreply address. Newer commits already use noreply. |
| Meko account identity in `docs/meko-probe.json` | Redacted (`[redacted]`) in the current tree. |
| Private network addresses, home-folder paths, SSH key names | None. |
| Phone numbers, street addresses | None. Recipient data is synthetic and fictional. |
| Meko IDs (datapack, memory, conversation UUIDs) | Present in docs and recordings. They are not secrets: every Meko call needs the API key. |
| Infrastructure detail | `deploy/imac/` and `docs/DEPLOYMENT.md` describe loopback ports, launchd labels and the tunnel name. Nothing in them grants access; the host only accepts SSH keys and the tunnel is managed in Cloudflare. |
| Generated artifacts | Committed on purpose as evidence: `benchmarks/`, `public/recordings/`, `docs/screenshots/`, `docs/video/santaops-demo.mp4` (9.5 MB). Raw recordings, `dist/`, `.data/`, `artifacts/` and `node_modules/` are git-ignored. |
| Third-party code | `public/vendor/` contains d3, topojson-client (ISC) and Natural Earth data via world-atlas (public domain), with their headers. The project license is Apache-2.0. |

## Follow-up (Dec 26, 2026, approved by the owner)

- Public docs no longer name the owner's other projects or machines, or a support ticket. Host-specific names moved to the private `~/SantaOps/host.env`.
- History cleanup done: the personal email was replaced with the GitHub noreply address, and the Meko account fields in old probe files were redacted. A verified private backup of the original history is kept outside the repository.
- Post-push check: after a brief public window (about 2 minutes on Dec 26), GitHub was found to still serve a pre-cleanup commit by its ID, including the old author email in the patch view. The repository was made private again immediately; anonymous requests now get 404. Angela later decided the cached old commits are acceptable: they contain only her email address, name and non-secret Meko account and datapack IDs. A scan of every pre-cleanup commit, comparing the real key and token values directly, found no credentials. The repository was made public on Dec 26, 2026, and logged-out access was verified.
- The Apache-2.0 license was declared but the text was missing; `LICENSE` and `NOTICE` were added.
