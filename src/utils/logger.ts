import pino from "pino";
import type { AppConfig } from "../types";

export function createLogger(config: AppConfig) {
  const level = normalizeLogLevel(process.env.LOG_LEVEL);
  const redact = config.redactLogs
    ? {
        paths: ["content", "payload.content"],
        remove: true
      }
    : undefined;

  return pino(
    {
      level,
      redact
    },
    pino.destination(1)
  );
}

function normalizeLogLevel(level?: string): string {
  const allowed = new Set(["fatal", "error", "warn", "info", "debug", "trace", "silent"]);
  if (!level) {
    return "info";
  }
  const normalized = level.toLowerCase();
  return allowed.has(normalized) ? normalized : "info";
}
