import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The knowledge documents uploaded to the Meko knowledge base (knowledge/*.md), split by section. */
export interface Section { id: string; doc: string; title: string; text: string }

let cache: Section[] | null = null;
export function handbookSections(dir = join(process.cwd(), "knowledge")): Section[] {
  if (cache) return cache;
  if (!existsSync(dir)) return (cache = []);
  cache = readdirSync(dir).filter((f) => f.endsWith(".md")).flatMap((doc) =>
    readFileSync(join(dir, doc), "utf8").split(/\n(?=## )/).slice(1).map((s) => {
      const title = s.split("\n")[0]!.replace(/^##\s*/, "").trim();
      return { id: `${doc}#${title.split(" ")[0]}`, doc, title, text: s.split("\n").slice(1).join(" ").trim() };
    }),
  );
  return cache;
}

/** Full text an agent would need to read without targeted retrieval. */
export function handbookFullText(): string {
  return handbookSections().map((s) => `${s.title}: ${s.text}`).join("\n");
}
