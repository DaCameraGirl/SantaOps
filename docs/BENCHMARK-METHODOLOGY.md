# Benchmark methodology (read this before quoting any number)

Reproduce: `npm run bench` writes `benchmarks/results.json`. It runs the keyword dev baseline in memory, and live Meko too when `MEKO_API_KEY` is set.

## What is deterministic
- Agent **decisions** come from pure, rule-based functions (`src/agents/logic.ts`) and a seeded weather model (seed 2026). No LLM is called. The same inputs and the same retrieved context always produce the same decision. This is intentional: it isolates the effect of shared context from model sampling, and lets judges rerun missions exactly.
- What varies on live Meko: retrieval ranking and scores, latency, and Meko's asynchronous indexing time.

## Token efficiency: what is measured
- For every agent retrieval, we tokenize two prompts with `gpt-tokenizer` (cl100k-compatible BPE):
  - **Targeted:** the agent's task text plus the records Meko returned from `context_search`.
  - **Full history:** the same task text plus every SantaOps record known at that point plus every mission event so far, which is what an agent would need without targeted retrieval.
- **These are estimated prompt sizes, not billed model usage.** Because the agents are rule-based, no model tokens are consumed or billed. The figures show how much context an LLM-backed agent would have to receive under each approach.
- The full-history baseline grows with the datapack, so the reduction depends on how much history exists. The live datapack held records from earlier runs.

## Retrieval accuracy: what is measured
- 10 hand-labelled natural-language questions, each with one correct record key (for example, "Does Greta have any allergies or restrictions?" → `recipient:R-07:constraint`). The questions deliberately avoid repeating the keys.
- Metrics: recall@1, recall@5, and mean reciprocal rank over non-superseded hits, plus `context_search` latency.
- Baseline: the local keyword-overlap adapter (`DevContextStore`) seeded with the same missions. It is a simple baseline, not a production retriever.
- Caveats: the sample is small (10 questions) and synthetic. Meko was measured on a noisier datapack (prior runs included) than the fresh baseline.

## Results (Dec 26, 2026 UTC, from benchmarks/results.json)
| | Live Meko | Keyword baseline |
|---|---|---|
| Runs of the global-delivery mission | 10 (1 headline + 9 repeats) | 10 |
| Estimated prompt tokens per task, targeted vs full history | 1,627 vs 73,120 (−97.8%) | 3,143 vs 59,714 (−94.7%) |
| Quality score (7 objective checks) | 1.0 on every run | 1.0 on every run |
| recall@1 / recall@5 / MRR | 0.9 / 0.9 / 0.90 | 0.8 / 0.9 / 0.825 |
| context_search latency p50 / max | 1,150 ms / 2,501 ms | in-process |
| Mission wall time per task | 21.2 s | 0.14 s |

The full results table, with totals and estimated cost, is in the README under "Theme 08 results table". Meko ranks the right record higher, and it sends fewer tokens per task than the keyword baseline because its retrievals are more selective. The one recall miss is correct versioning: the expected fact exists only in a superseded version. An earlier Dec 25 run on a smaller datapack measured 1,840 vs 44,121 tokens (−95.8%) and recall@5 1.0. Those figures are kept here for transparency.
## Persistence and recovery evidence
- `benchmarks/live/*.log`: terminal logs of all seven scenarios run live, each in a separate process.
- `public/recordings/*.json`: one recorded live Meko run per scenario (labelled in the UI as "RECORDED LIVE MEKO RUN"). Replays make no Meko calls.
- `docs/meko-probe.json`: connectivity probe (write by one agent, read-back by another), with account identity redacted.
