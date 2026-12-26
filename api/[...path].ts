import type { IncomingMessage, ServerResponse } from "node:http";
import { handleApi } from "../src/server/service.js";

/** Vercel Node function: every /api/* request is routed through the same validated service layer. */
export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://x");
  let body = "";
  if (typeof req.body === "string") body = req.body;
  else if (req.body && typeof req.body === "object") body = JSON.stringify(req.body);
  else for await (const c of req) body += c;
  const ip = String(req.headers["x-forwarded-for"] ?? req.socket?.remoteAddress ?? "anon").split(",")[0]!.trim();
  const out = await handleApi(req.method ?? "GET", url.pathname, body, ip, String(req.headers["x-santaops-operator"] ?? "") || undefined);
  res.writeHead(out.status, { "x-content-type-options": "nosniff", ...out.headers });
  res.end(JSON.stringify(out.body));
}

export const config = { maxDuration: 120 };
