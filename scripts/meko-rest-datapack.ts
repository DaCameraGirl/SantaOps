import { existsSync } from "node:fs"; if (existsSync(".env")) process.loadEnvFile(".env");
const H = { Authorization: `Bearer ${process.env.MEKO_API_KEY}`, "User-Agent": "SantaOps/1.0", "content-type": "application/json" };
const B = "https://api.mekodata.ai/api/v1";
const show = async (label: string, r: Response) => console.log(label, r.status, (await r.text()).slice(0, 700));
await show("GET /datapacks", await fetch(`${B}/datapacks?limit=100`, { headers: H }));
if (process.argv[2] === "create") await show("POST /datapacks", await fetch(`${B}/datapacks`, { method: "POST", headers: H, body: JSON.stringify({ name: process.argv[3] ?? "SantaOps" }) }));
