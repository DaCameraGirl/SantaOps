# SantaOps demo video transcript

Video: `santaops-demo.mp4` (about 2:52). Recorded headless from the public site, https://santaops.compassultra.com, as an ordinary visitor with no operator pass. No narration audio; the on-screen captions are below.

Every mission shown is a labelled recorded live Meko run, replayed with no new Meko calls. The one fresh live execution is presented only as verified evidence (`docs/evidence/public/public-live-mission.json`).

[0:00] Title: SantaOps, eight AI agents running Christmas Eve logistics on one shared, persistent Meko context.

[0:08] The header badge is a real health check of this site's API: connected to the live Meko datapack (API status only, separate from what is playing)

[0:13] A built-in judge guide explains how to evaluate the app in three minutes

[0:18] Everything played in this video is a RECORDED LIVE MEKO RUN: captured live on Meko earlier, replayed with no new Meko calls (The mission panel always labels what you are watching)

[0:25] Mission 1, Christmas Eve Global Delivery: shortages, a Tokyo blizzard, reindeer limits, and Santa's arbitration

[0:29] The mission panel shows the state, progress, elapsed time and, in plain language, what each agent is doing

[0:35] Agents never pass full histories to each other. Each one asks the shared Meko datapack for just the context it needs

[0:41] Agent flow: every read and write travels through the Meko datapack in the centre

[0:47] Weather Intelligence reports the blizzard. Sleigh Logistics retrieves it from memory and reroutes Tokyo, Sydney and Berlin

[0:53] Sleigh Logistics is deliberately restarted with empty memory and recalls Santa's approved decision from Meko

[0:57] The results summary: agents involved, memory reads and writes, decisions, reroutes, audit result and token reduction

[1:06] Context retrieved: exactly which records each agent got from Meko, with key, version, author agent and relevance score

[1:13] Token efficiency: targeted Meko retrieval vs the full history, measured per step with a cl100k tokenizer (Estimated prompt sizes; agents are deterministic and no model is billed)

[1:21] Decision audit: chosen vs rejected options, the Meko memories and handbook sections behind each decision, and the stored audit artifact

[1:30] Mission 2, Conflicting Weather Intelligence: a stale feed says Berlin is clear, Weather Intelligence reports an ice storm

[1:35] Memory & Context detects two values for the same fact and resolves the conflict by domain authority

[1:39] Versions and conflicts: the authoritative value wins, and the stale one is kept as a superseded version

[1:46] Mission 3, Weather Agent Failure: timeouts are injected on purpose. This failure is simulated to test resilience

[1:52] Weather Intelligence fails three times. After bounded retries it is marked degraded, and the others plan from what it already stored

[1:55] State: RECOVERED. The summary explains what went wrong and how the team recovered from shared memory

[2:03] Mission 4, Cold Restart Recall: every agent starts a brand-new session with no local state

[2:09] They recover their earlier decisions and preferences from Meko. The memory outlives the processes

[2:17] Verified live Meko execution: mission M-global-d-my5tqbd9 ran live on Meko through the public website on 2026-12-27 12:28 UTC: 8 of 8 agents, 61 steps, 13 memory writes, 11 retrievals, 3 of 12 routes rerouted, 0 consistency issues, 1787 vs 86149 tokens. Evidence is in docs/evidence/public/.

[2:30] Beyond Christmas: the same architecture applies to logistics and supply chain, operational intelligence and incident response, and resilient multi-agent systems that recover from shared memory with a full audit trail, at lower token cost.

[2:45] Close: live site santaops.compassultra.com, source github.com/DaCameraGirl/SantaOps, built on Meko and YugabyteDB.
