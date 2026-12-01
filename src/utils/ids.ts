import crypto from "node:crypto";

export function createMessageId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

export function createCorrelationId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}
