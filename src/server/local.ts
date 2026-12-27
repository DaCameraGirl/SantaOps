import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { log } from "../core/log.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const { handleApi } = await import("./service.js");

const PUBLIC = join(process.cwd(), "public");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webm": "video/webm", ".mp4": "video/mp4" };
const SECURITY = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY" };

const port = Number(process.env.PORT ?? 4747);
const host = process.env.HOST ?? "127.0.0.1";
/**
 * Behind the Cloudflare tunnel every connection arrives from 127.0.0.1, so per-client limits need the
 * visitor address Cloudflare sets. Only trusted when explicitly enabled and the socket is loopback
 * (the server binds to loopback, so the header can only come through the tunnel).
 */
const TRUST_CF = process.env.SANTAOPS_TRUST_PROXY === "cloudflare";
function clientOf(req: import("node:http").IncomingMessage): string {
  const sock = req.socket.remoteAddress ?? "local";
  const cf = req.headers["cf-connecting-ip"];
  if (TRUST_CF && typeof cf === "string" && /^[0-9a-fA-F:.]{2,45}$/.test(cf) && /^(127\.|::1$|::ffff:127\.)/.test(sock)) return cf;
  return sock;
}
const server = createServer((req, res) => void handle(req, res).catch((e) => {
  log.error("server.request_failed", { error: (e as Error).message });
  if (!res.headersSent) res.writeHead(500, SECURITY);
  res.end();
}));
async function handle(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  // Behind Cloudflare, cf-visitor reports the visitor's scheme. Send plain-HTTP visitors to HTTPS (local runs have no header).
  const visitor = String(req.headers["cf-visitor"] ?? "");
  const host = String(req.headers.host ?? "");
  if (/"scheme"\s*:\s*"http"/.test(visitor) && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) {
    return void res.writeHead(301, { ...SECURITY, location: `https://${host}${url.pathname}${url.search}` }).end();
  }
  if (url.pathname.startsWith("/api/")) {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 10_000) return void res.writeHead(413).end();
    }
    const out = await handleApi(req.method ?? "GET", url.pathname, body, clientOf(req), String(req.headers["x-santaops-operator"] ?? "") || undefined);
    res.writeHead(out.status, { ...SECURITY, ...out.headers });
    return void res.end(JSON.stringify(out.body));
  }
  const rel = normalize(url.pathname === "/" ? "/index.html" : url.pathname).replace(/^([.][.][/\\])+/, "");
  const file = join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404, SECURITY).end("not found");
  res.writeHead(200, { ...SECURITY, "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "public, max-age=300" });
  res.end(await readFile(file));
}
process.on("unhandledRejection", (e) => log.error("server.unhandled", { error: String((e as Error)?.message ?? e) }));
server.requestTimeout = 300_000; // a live mission can take a few minutes against Meko
server.headersTimeout = 20_000;
server.listen(port, host, () => log.info("server.listening", { url: `http://${host}:${port}`, trustProxy: TRUST_CF ? "cloudflare" : "none" }));
for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => { log.info("server.stopping", { signal: sig }); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5_000).unref(); });
