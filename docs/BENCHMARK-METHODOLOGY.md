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

## Results (Dec 25, 2026, from benchmarks/results.json)
| | Live Meko | Keyword baseline |
|---|---|---|
| Estimated prompt tokens, global-delivery (10 retrievals) | 1,840 vs 44,121 full history (−95.8%) | 1,243 vs 31,620 (−96.1%) |
| recall@1 / recall@5 / MRR | 0.9 / 1.0 / 0.95 | 0.8 / 0.9 / 0.825 |
| context_search latency p50 / max | 559 ms / 2,081 ms | in-process |

Both backends cut prompt size by a similar amount, because the saving comes from targeted retrieval itself. Meko's advantage shows in retrieval quality: it ranks the correct record higher. The two together are the argument: much less context, and the right context.

## Persistence and recovery evidence
- `benchmarks/live/*.log`: terminal logs of all seven scenarios run live, each in a separate process.
- `public/recordings/*.json`: one recorded live Meko run per scenario (labelled in the UI as "RECORDED LIVE MEKO RUN"). Replays make no Meko calls.
- `docs/meko-probe.json`: connectivity probe (write by one agent, read-back by another), with account identity redacted.
