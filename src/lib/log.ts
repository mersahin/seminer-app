import { scrubText } from "./privacy";

/**
 * Structured JSON logging. On Cloudflare, console output lands in Workers Logs
 * (observability enabled in wrangler.jsonc) where every field is searchable.
 * Never pass plain personal data: mask emails with maskEmail(); free text is scrubbed anyway.
 */
type Level = "debug" | "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

function serializeError(e: unknown) {
  if (e instanceof Error) {
    const cause = e.cause instanceof Error ? `${e.cause.name}: ${e.cause.message}` : undefined;
    return {
      name: e.name,
      message: scrubText(e.message.split("\n")[0].slice(0, 500)),
      stack: e.stack ? scrubText(e.stack.split("\n").filter((l) => !l.startsWith("params:")).slice(0, 8).join("\n")) : undefined,
      cause: cause ? scrubText(cause.slice(0, 300)) : undefined,
      digest: (e as { digest?: string }).digest,
    };
  }
  return { message: scrubText(String(e).slice(0, 500)) };
}

function emit(level: Level, msg: string, fields: LogFields = {}) {
  const out: LogFields = { level, msg, ts: new Date().toISOString(), app: "seminer-app" };
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    out[k] = k === "error" || v instanceof Error ? serializeError(v) : typeof v === "string" ? scrubText(v) : v;
  }
  const line = JSON.stringify(out);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  debug: (msg: string, f?: LogFields) => emit("debug", msg, f),
  info: (msg: string, f?: LogFields) => emit("info", msg, f),
  warn: (msg: string, f?: LogFields) => emit("warn", msg, f),
  error: (msg: string, f?: LogFields) => emit("error", msg, f),
};

export { serializeError };
