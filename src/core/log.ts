/** Structured JSON logs to stderr. Secrets are never passed to the logger. */
type Level = "debug" | "info" | "warn" | "error";
const quiet = process.env.SANTAOPS_LOG === "silent";
function emit(level: Level, event: string, fields: Record<string, unknown> = {}) {
  if (quiet) return;
  process.stderr.write(JSON.stringify({ ts: new Date().toISOString(), level, event, ...fields }) + "\n");
}
export const log = {
  info: (e: string, f?: Record<string, unknown>) => emit("info", e, f),
  warn: (e: string, f?: Record<string, unknown>) => emit("warn", e, f),
  error: (e: string, f?: Record<string, unknown>) => emit("error", e, f),
};
