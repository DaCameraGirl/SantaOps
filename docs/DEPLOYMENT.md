# Production deployment (self-hosted)

Production runs on the owner's self-hosted macOS server and is published through the existing Cloudflare Tunnel as **https://santaops.compassultra.com**. There is no third-party hosting platform.

```
Visitor ──HTTPS──▶ Cloudflare edge ──tunnel──▶ cloudflared (production VM on the host)
                                                   │ http://127.0.0.1:3120
                                       SSH reverse forward (com.angela.santaops.origin-tunnel)
                                                   ▼
                                  SantaOps Node server on the host, 127.0.0.1:3200 only
                                                   │ MCP over HTTPS, Bearer key
                                                   ▼
                                           Meko Cloud (datapack SantaOps)
```

HTTPS terminates at Cloudflare. The app never listens on a public interface: it binds to loopback, and the only way in is the tunnel.

## Isolation

| Item | SantaOps | Shared with other apps? |
|---|---|---|
| App home | `~/SantaOps` (mode 700): `releases/`, `current` symlink, `state/`, `logs/`, `ops/` | No |
| Node runtime | Own copy in `~/SantaOps/runtime` (Node 22) | No |
| Settings and secrets | `~/SantaOps/app.env`, mode 600 | No |
| Processes | launchd `com.angela.santaops`, `.origin-tunnel`, `.monitor` | No |
| Ports | host 127.0.0.1:3200, VM 127.0.0.1:3120 | Own ports |
| Tunnel | existing Cloudflare tunnel, one extra public hostname | Shared tunnel, own hostname |

Deploying, restarting or rolling back SantaOps only touches these items. The scripts never restart the VM, cloudflared or another app.

## Settings (`app.env`)

`SANTAOPS_CONTEXT_BACKEND=meko`, `MEKO_API_KEY`, `MEKO_DATAPACK_ID`, `MEKO_MCP_URL`, `HOST=127.0.0.1`, `PORT=3200`, `SANTAOPS_TRUST_PROXY=cloudflare`, `SANTAOPS_STATE_FILE`, `SANTAOPS_OPERATOR_TOKEN`, `SANTAOPS_RUN_COOLDOWN_MS=30000`, `SANTAOPS_CLIENT_COOLDOWN_MS=120000`, `SANTAOPS_DAILY_RUN_CAP=40`, `SANTAOPS_LIVE_RUNS=on`.

The file is copied to the host over SSH and never printed, logged or committed.

## Usage limits

- Live Meko runs need the operator token (`x-santaops-operator`). Public visitors and judges get the labelled recorded live runs, which make no Meko calls.
- A global cooldown, a per-visitor cooldown and a daily cap also apply. Behind the tunnel the visitor address comes from Cloudflare's `CF-Connecting-IP`. The header is trusted only when `SANTAOPS_TRUST_PROXY=cloudflare` is set and the connection arrives on loopback.
- The daily counter is saved in `SANTAOPS_STATE_FILE`, so a restart does not reset the cap.
- Page views only call `datapack_describe` and `memory_get_all`, cached for 30 s and 120 s. They never call `context_search`.

## Monitoring and recovery

- `GET /api/healthz` is a liveness check. It never calls Meko and reports uptime, request, error, rejection and live-run counters.
- `GET /api/health` shows Meko status (cached) and the active limits.
- The launchd jobs restart on exit (KeepAlive). The monitor runs every 2 minutes and checks the app and the tunnel origin. After two consecutive failures it restarts only the failing SantaOps job. It writes JSON lines to `logs/monitor.log` and keeps each log under about 2 MB.
- The tunnel job uses its own SSH connection. Before it reconnects, it ends the stale VM session that still holds port 3120 after a crash.
- Production runs compiled JavaScript (`npm run build`) instead of a runtime TypeScript loader.

## Deploy, verify, roll back

1. On the build machine, archive the commit being deployed and copy it to the host: `git archive --format=tar -o release.tar HEAD`. Record the SHA-256 and check it on the host.
2. On the host, run `sh ~/SantaOps/ops/deploy-release.sh release.tar <commit>`. The script extracts to `releases/<commit>-<time>`, runs `npm ci`, the typecheck, the build and the tests (dev backend, no Meko calls), switches `current` atomically, restarts and checks health. If the health check fails, it rolls back automatically. It keeps the five newest releases.
3. To roll back by hand: `sh ~/SantaOps/ops/deploy-release.sh --rollback`.
4. One-time setup on a new host: create `~/SantaOps/host.env` with `SANTAOPS_VM` (the Lima VM that runs cloudflared) and `SANTAOPS_NODE_SRC` (an existing Node 22 directory), install `app.env`, then run `sh deploy/imac/install.sh`.

## Public hostname (Cloudflare, one time)

In Cloudflare Zero Trust, go to Networks, then Tunnels. Open the existing tunnel and add a public hostname. Don't create a new tunnel.

| Field | Value |
|---|---|
| Subdomain | `santaops` |
| Domain | `compassultra.com` |
| Path | empty |
| Type | HTTP |
| URL | `127.0.0.1:3120` |

To take the site offline, delete that hostname. Nothing else is affected.

## Verifying the public site

After the hostname exists:
1. `PUBLIC_URL=https://santaops.compassultra.com node tests/e2e/public.mjs` checks the TLS certificate, HTTP-to-HTTPS behaviour, security headers, Cloudflare routing, the live Meko backend, the operator gate, a spoofed `CF-Connecting-IP`, an oversized body and blocked paths. It makes no Meko calls.
2. `BASE_URL=https://santaops.compassultra.com node tests/e2e/controls.mjs` presses every control on desktop, tablet and phone as a public visitor.
3. `BASE_URL=... OPERATOR_TOKEN=... node tests/e2e/browser.mjs` runs the full suite with one live Meko mission. Use it sparingly.
4. Tunnel recovery: on the host, kill the `com.angela.santaops.origin-tunnel` process and poll the public `/api/healthz`. Cloudflare returns 502 until launchd reconnects (about 5 s), then 200.
5. `BASE_URL=https://santaops.compassultra.com node tests/e2e/resilience.mjs` checks the connection states: normal load; live API unreachable, where the dashboard falls back to `public/recordings/bootstrap.json` (a static snapshot of agents, world and scenarios) so the recorded live Meko runs stay explorable, with a retry button; and a full outage, with a clear failure message and recovery on retry. It makes no Meko calls.
6. Evidence: `BASE_URL=... OPERATOR_TOKEN=... node scripts/capture-public-evidence.mjs` runs one live mission through the public site and writes screenshots and a summary to `docs/evidence/public/`.

### Acceptance results (Dec 27, 2026, public URL, production `7b54af5`)
| Check | Result |
|---|---|
| DNS, HTTPS (Let's Encrypt via Cloudflare), HTTP -> HTTPS 301 | Pass |
| `public.mjs` | 23/23 |
| `browser.mjs` with one live Meko mission | 21/21 |
| `controls.mjs` (desktop, tablet, phone) | 58/58 |
| `resilience.mjs` (normal, API down on desktop and phone, full outage and retry) | 17/17 |
| Tunnel recovery (origin tunnel killed) | Back to 200 after 6.8 s |
| Live mission evidence | `docs/evidence/public/public-live-mission.json`: 8/8 agents, 61 events, 13 context writes, 11 retrievals, 12 routes (3 rerouted), 0 consistency issues, 1,790 vs 83,746 tokens |

The first "API unavailable" report came from the minutes right after the hostname went live, while DNS was not yet resolving everywhere. One failed startup request used to blank the whole dashboard; startup now retries, falls back to the recorded runs and offers a retry.
### Demo experience update (Dec 27, 2026, production `c1d1f39`)
| Check (public URL) | Result |
|---|---|
| `experience.mjs`: mission states, progress, narration, results summary, judge guide, layout (desktop, laptop, phone) | 59/59 |
| `controls.mjs` | 58/58 |
| `resilience.mjs` | 17/17 |
| `public.mjs` | 27/27 |
| `browser.mjs` with a live Meko mission | 21/21 |
| Fresh live mission evidence | `docs/evidence/public/public-live-mission.json`: M-global-d-my5tqbd9, 8/8 agents, 3/12 rerouted, 0 consistency issues, 1,787 vs 86,149 tokens |
