import { join } from "node:path";
import { tmpdir } from "node:os";
import { DevContextStore } from "./devStore.js";
import { MekoContextStore } from "./mekoStore.js";
import type { ContextStore } from "./store.js";

/**
 * Selects the context backend from server-side environment only.
 * meko: requires MEKO_API_KEY. dev: isolated adapter, clearly labelled in every response.
 */
export function createContextStore(env = process.env): ContextStore {
  const backend = (env.SANTAOPS_CONTEXT_BACKEND ?? (env.MEKO_API_KEY ? "meko" : "dev")).toLowerCase();
  if (backend === "meko") {
    if (!env.MEKO_API_KEY) throw new Error("SANTAOPS_CONTEXT_BACKEND=meko but MEKO_API_KEY is not set");
    return new MekoContextStore({
      url: env.MEKO_MCP_URL || "https://mcp.mekodata.ai/mcp",
      apiKey: env.MEKO_API_KEY,
      datapackId: env.MEKO_DATAPACK_ID,
      datapackName: env.MEKO_DATAPACK_NAME || "SantaOps",
      timeoutMs: Number(env.MEKO_TIMEOUT_MS ?? 15000),
      retries: Number(env.MEKO_RETRIES ?? 2),
    });
  }
  const file = env.SANTAOPS_DEV_FILE === "memory" ? null : env.SANTAOPS_DEV_FILE || (env.VERCEL ? join(tmpdir(), "santaops-dev.json") : join(process.cwd(), ".data", "dev-context.json"));
  return new DevContextStore(file);
}
