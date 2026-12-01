import type { SqliteDatabase } from "../db/sqlite";
import { createCorrelationId } from "../utils/ids";

export function logAudit(
  db: SqliteDatabase,
  actorId: string,
  action: string,
  payload: Record<string, unknown>
): string {
  const id = createCorrelationId();
  db.run(
    "INSERT INTO audit_logs (id, createdAt, actorId, action, payload) VALUES (?, ?, ?, ?, ?)",
    [id, Date.now(), actorId, action, JSON.stringify(payload)]
  );
  return id;
}
