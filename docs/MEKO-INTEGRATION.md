# How SantaOps uses Meko

Everything here was exercised against Meko Cloud (`https://mcp.mekodata.ai/mcp`) with datapack `SantaOps` (`110e3770-c347-4f5b-9631-e713a06fcc91`). Tool names and arguments follow the [MCP server reference](https://docs.mekodata.ai/reference/mcp-server/).

| Meko capability | Call | Where | Purpose |
|---|---|---|---|
| Datapack discovery/creation | REST `GET/POST /api/v1/datapacks` | `MekoContextStore.dp()`, `scripts/meko-rest-datapack.ts` | Bootstrap (see below) |
| Datapack status | `datapack_describe` | `status()` | Health badge: LIVE only after this succeeds |
| Conversations per agent session | `conversation_create` (`session_id` dedup) | `conv()` | Session isolation and per-agent traces |
| Decision traces | `conversation_add_message` with `reasoning` and `seed` | `Mission.finish()` | What each agent did and why; `seed` makes retries idempotent |
| Shared memory write | `memory_add` (`agent_id`, `run_id` = mission, metadata) | `remember()` | Facts, preferences, decisions, constraints |
| Versioning | `memory_update` | `markSuperseded()` | Marks superseded versions; `memory_update` requires the writer's `agent_id` |
| Targeted retrieval | `context_search` (`force_source: memory`) | `retrieve()` | Ranked, scored slices; returns Meko's `match_quality` band, shown in the UI |
| Full listing | `memory_get_all` (paged) | `listAll()` | Datapack explorer and the full-history token baseline |

## Session model
- Each agent session `M-…:<agent>:s<n>` is its own Meko conversation. A restart creates `s<n+1>`: a new conversation with no local state, which must recover from the datapack.
- Writes go to the agent's namespace (`agent_id`), but `memory_search` and `context_search` search across agent namespaces for the same user, so knowledge is shared while authorship stays traceable.

## Bootstrap issue (and fix)
- Symptom on the account: creating a datapack returned HTTP 500 (HackerEarth ticket #53215278208).
- Over MCP, every tool returned `conversation_id_required`, and `conversation_create` returned `datapack_id_required`. With zero datapacks, MCP alone couldn't get started.
- Fix: the documented REST `POST /api/v1/datapacks` (Bearer API key) returned **201** and created `SantaOps` on Dec 25, 2026. After that, everything over MCP works.
- Suggested note for the Meko team (optional): consider allowing `datapack_list`/`datapack_create` over MCP without a `conversation_id`, or having `conversation_create` fall back to the default datapack.

## Failure handling
| Condition | Behaviour |
|---|---|
| Network error / timeout | Retry with exponential backoff (`MEKO_RETRIES`, default 2), reconnect the MCP session |
| 429 / "rate" / 5xx text | Retried |
| `free_tier_limit_reached` | Not retried; surfaced as "Meko quota reached"; agent marked degraded |
| 401/403 / expired key | Not retried; "Meko rejected the API key"; badge shows MEKO UNREACHABLE |
| Meko down during a mission | Agent degrades with an explicit `agent.degraded` event; never replaced by dev data |

## Quotas (Free plan, lifetime)
1,000 `context_search`, 10,000 `memory_add`, 1,000 conversation turns. One global-delivery run uses about 10–16 searches, about 25 adds and 8 turns. The public deployment enforces a cooldown and a daily cap (`SANTAOPS_RUN_COOLDOWN_MS`, `SANTAOPS_DAILY_RUN_CAP`).
