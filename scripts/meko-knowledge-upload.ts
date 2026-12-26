/**
 * Uploads knowledge/*.md to the SantaOps datapack knowledge base using Meko's documented REST flow:
 * POST /datapacks/{id}/knowledge-bases/upload-url -> multipart POST to storage -> poll status_url.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
const B = process.env.MEKO_REST_URL || "https://api.mekodata.ai/api/v1";
const DP = process.env.MEKO_DATAPACK_ID!;
const H = { Authorization: `Bearer ${process.env.MEKO_API_KEY}`, "User-Agent": "SantaOps/1.0", "content-type": "application/json" };

for (const name of readdirSync("knowledge").filter((f) => f.endsWith(".md"))) {
  const bytes = readFileSync(`knowledge/${name}`);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const r = await fetch(`${B}/datapacks/${DP}/knowledge-bases/upload-url`, { method: "POST", headers: H, body: JSON.stringify({ filename: name, size: bytes.length, content_hash: hash, client: "santaops" }) });
  const body: any = await r.json();
  if (!r.ok) throw new Error(`upload-url ${r.status}: ${JSON.stringify(body).slice(0, 300)}`);
  const d = body.data;
  if (!d.already_uploaded) {
    const form = new FormData();
    for (const [k, v] of Object.entries(d.fields ?? {})) form.append(k, String(v));
    form.append("file", new Blob([bytes], { type: "text/markdown" }), name);
    const s = await fetch(d.url, { method: "POST", body: form });
    if (!s.ok && s.status !== 204) throw new Error(`storage POST ${s.status}: ${(await s.text()).slice(0, 300)}`);
  }
  for (let i = 0; i < 40; i++) {
    const st: any = await (await fetch(d.status_url, { headers: H })).json();
    const state = st?.data?.state ?? st?.data?.status;
    console.log(`${name}: ${state}`);
    if (["completed", "failed", "abandoned", "oversized"].includes(state)) break;
    await new Promise((r) => setTimeout(r, 4000));
  }
}
