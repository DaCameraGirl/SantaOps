# Architecture

A rendered copy of the diagram is in [architecture.png](architecture.png).

```mermaid
flowchart LR
  V["Visitor / judge browser"] -- HTTPS --> CF["Cloudflare edge<br/>TLS · existing tunnel"]
  CF -- "tunnel (no open ports)" --> API
  subgraph Browser["Command center (public/)"]
    UI["Mission status · globe · ops log<br/>Memory Intelligence · results summary"]
    REC[("Recorded live Meko runs<br/>public/recordings/*.json")]
  end
  subgraph Server["Node/TypeScript service, self-hosted, loopback only"]
    API["API service<br/>zod validation · correlation IDs · run lock<br/>operator gate · cooldowns · daily cap"]
    RT["Mission runtime<br/>AgentSession: retrieve · remember · resilient()"]
    AG["8 agents<br/>deterministic policy logic"]
    CS{{ContextStore}}
  end
  subgraph Meko["Meko Cloud (YugabyteDB)"]
    MCP["MCP endpoint<br/>mcp.mekodata.ai/mcp"]
    REST["REST API<br/>api.mekodata.ai/api/v1"]
    DP[("Datapack: SantaOps<br/>memories · knowledge · conversations · artifacts")]
  end
  DEV[("DevContextStore<br/>local JSON, NOT Meko")]
  V --- UI
  UI -- "Replay recorded (no Meko calls)" --> REC
  UI -- "POST /api/missions (operator only)" --> API --> RT --> AG
  AG --> RT --> CS
  CS -- "live" --> MCP --> DP
  CS -- "datapack discovery" --> REST --> DP
  CS -. "dev/CI only, labelled" .-> DEV
```

## Request flow for one mission
1. `POST /api/missions {scenarioId}` is validated with zod, gets a correlation ID and acquires the single-run lock.
2. `Mission.init()` loads existing SantaOps records (`memory_get_all`) to build the full-history baseline used for token measurement.
3. Each agent gets an `AgentSession` (`<mission>:<agent>:s<n>`), which maps to its own Meko conversation (`conversation_create` with that `session_id`), so traces are attributed per agent session.
4. Agents call `retrieve(query)` → `context_search` (memory bucket), and `remember(key, …)` → `memory_add`. The Memory & Context policy runs inside `remember`:
   - identical text for the same key → skipped (Meko `memory_add` does not deduplicate)
   - different agent, same key, same mission → **conflict**, resolved by domain authority, else recency
   - new version → `memory_add` v(n+1) with `sup=<old id>`, then `memory_update` marks the old one `[SUPERSEDED]`
5. Every call is wrapped in `resilient()`: timeout, bounded retries with backoff, and a degraded fallback. Quota (`free_tier_limit_reached`) and auth errors are not retried and are surfaced.
6. At the end each agent's turn summary is saved with `conversation_add_message` (with `reasoning`) as a decision trace.
7. The API returns the full event log; the UI replays it as animation and fills the Memory Intelligence tabs.

## Record format
Meko stores memory text as written, so each SantaOps record is plain text with a one-line header:
```
SANTAOPS|key=decision:jp-storm|kind=decision|agent=santa-commander|v=1|mission=M-global-d-…|corr=…-c007|ev=<memory ids>
Approved Safety reroute via Sapporo corridor (+22 min); rejected …
```
Any MCP client (Claude, Cursor) connected to the same datapack can read this and see who wrote it, when, in which mission, and from which evidence.

## Design decisions
- **Deterministic agents.** Decisions come from pure functions in `src/agents/logic.ts`, so judges can rerun the same mission and get the same decisions. The thing under test is the shared context, not model sampling.
- **Single `ContextStore` interface.** The dev adapter exists only for offline development and CI. It is never selected silently: the backend comes from `SANTAOPS_CONTEXT_BACKEND`, every response carries `backend.mode`, and the UI badge distinguishes LIVE MEKO, MEKO UNREACHABLE and DEV ADAPTER.
- **REST for datapack bootstrap.** Meko Cloud's MCP tools require a `conversation_id`, and `conversation_create` requires a `datapack_id`. A fresh account therefore can't discover or create its first datapack over MCP alone. The documented REST Datapack API (`GET/POST /datapacks`) breaks that loop.
- **Serverless-friendly.** A whole scenario runs in one request, and the UI animates the recorded events. No long-lived sockets.
- **Low resource use.** 2D canvas (no WebGL), frame-capped at 30 fps busy and 15 fps idle, paused when the tab is hidden; snowfall capped at 140 particles; respects `prefers-reduced-motion`.
