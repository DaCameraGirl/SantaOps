import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { log } from "../core/log.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const { handleApi } = await import("./service.js");

const PUBLIC = join(process.cwd(), "public");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webm": "video/webm", ".mp4": "video/mp4" };
const SECURITY = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY" };

const port = Number(process.env.PORT ?? 4747);
createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 10_000) return void res.writeHead(413).end();
    }
    const out = await handleApi(req.method ?? "GET", url.pathname, body, req.socket.remoteAddress ?? "local", String(req.headers["x-santaops-operator"] ?? "") || undefined);
    res.writeHead(out.status, { ...SECURITY, ...out.headers });
    return void res.end(JSON.stringify(out.body));
  }
  const rel = normalize(url.pathname === "/" ? "/index.html" : url.pathname).replace(/^([.][.][/\\])+/, "");
  const file = join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC) || !existsSync(file)) return void res.writeHead(404).end("not found");
  res.writeHead(200, { ...SECURITY, "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(await readFile(file));
}).listen(port, "127.0.0.1", () => log.info("server.listening", { url: `http://127.0.0.1:${port}` }));
