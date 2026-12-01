import type { SqliteDatabase } from "../db/sqlite";
import type { SendFlowState } from "../types";

const FLOW_TTL_MS = 15 * 60 * 1000;

export interface SendFlow {
  flowId: string;
  userId: string;
  guildId: string;
  state: SendFlowState;
  createdAt: number;
  expiresAt: number;
}

export function createFlow(db: SqliteDatabase, flowId: string, userId: string, guildId: string): SendFlow {
  const createdAt = Date.now();
  const expiresAt = createdAt + FLOW_TTL_MS;
  const state: SendFlowState = {};
  db.run(
    "INSERT INTO send_flows (flowId, userId, guildId, state, createdAt, expiresAt) VALUES (?, ?, ?, ?, ?, ?)",
    [flowId, userId, guildId, JSON.stringify(state), createdAt, expiresAt]
  );
  return { flowId, userId, guildId, state, createdAt, expiresAt };
}

export function getFlow(db: SqliteDatabase, flowId: string): SendFlow | null {
  const row = db.get<{
    flowId: string;
    userId: string;
    guildId: string;
    state: string;
    createdAt: number;
    expiresAt: number;
  }>("SELECT flowId, userId, guildId, state, createdAt, expiresAt FROM send_flows WHERE flowId = ?", [flowId]);
  if (!row) {
    return null;
  }
  return {
    flowId: row.flowId,
    userId: row.userId,
    guildId: row.guildId,
    state: JSON.parse(row.state) as SendFlowState,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt
  };
}

export function updateFlow(db: SqliteDatabase, flowId: string, patch: Partial<SendFlowState>): SendFlow | null {
  const existing = getFlow(db, flowId);
  if (!existing) {
    return null;
  }
  const nextState = { ...existing.state, ...patch };
  db.run("UPDATE send_flows SET state = ? WHERE flowId = ?", [JSON.stringify(nextState), flowId]);
  return { ...existing, state: nextState };
}

export function deleteFlow(db: SqliteDatabase, flowId: string): void {
  db.run("DELETE FROM send_flows WHERE flowId = ?", [flowId]);
}

export function purgeExpiredFlows(db: SqliteDatabase): number {
  const now = Date.now();
  const result = db.run("DELETE FROM send_flows WHERE expiresAt <= ?", [now]);
  return result.changes || 0;
}

export function isFlowExpired(flow: SendFlow): boolean {
  return flow.expiresAt <= Date.now();
}

export { FLOW_TTL_MS };
