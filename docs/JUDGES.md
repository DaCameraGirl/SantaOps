# Judge guide

Live site: https://santaops.compassultra.com. The same guide is built into the site under "New here? How to evaluate SantaOps in 3 minutes".

## Evaluate in 3 minutes
1. Under Mission scenarios, press **▶ Replay recorded** on **Christmas Eve Global Delivery**. Then try **Weather Agent Failure** and **Cold Restart Recall**.
2. The mission status panel at the top shows the state (Ready, Running, Completed, Recovered, Failed), progress, elapsed time and, in plain language, what the current agent is doing. The agent strip shows each agent's status.
3. The Operations log narrates every step. Memory Intelligence shows the agent flow through the Meko datapack, what each agent retrieved, versions and conflicts, token efficiency and the decision audit.
4. When the mission ends, a results summary shows the outcome, agents involved, memory writes and retrievals, decisions, reroutes, recovered failures, token reduction and the audit result.
5. Open **Decision audit**, then **Explain this decision**, to see the Meko memories behind each choice.

## Live API vs recorded replay
- The header badge shows only whether the site's API is connected to the live Meko datapack.
- A replay plays a mission previously recorded live on Meko and makes no new Meko calls. The mission status always says whether you are watching a recorded replay or a live run.
- Failures in the failure scenarios are simulated on purpose (injected timeouts) to show retries, degraded mode and recovery from shared memory.
- If the live API is briefly unreachable, the site falls back to a static snapshot, and the recorded runs stay playable.

## Running a fresh live mission (authorized judges)
Live runs spend the team's Meko free-tier quota, so they need an operator pass:
- Ask the team on HackerEarth for a judge link. It is shared privately, never published.
- On arrival the pass is removed from the address bar and kept only in that browser tab (session storage). It is sent to the server in a request header and is never shown on screen. The Meko API key stays on the server and never reaches the browser.
- Even with a pass, the server enforces one mission at a time, a 30-second global cooldown, a 2-minute cooldown per visitor (by Cloudflare client IP) and a cap of 40 live runs per day. Rejected attempts are counted and logged.
- The pass is rotated after judging.
- Without a pass, "Run live" falls back to the labelled recorded run.