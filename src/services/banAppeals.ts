import type { SqliteDatabase } from "../db/sqlite";

export type BanAppealStatus = "pending" | "approved" | "rejected";

export type BanAppeal = {
  id: string;
  userId: string;
  reason: string;
  status: BanAppealStatus;
  createdAt: number;
  resolvedAt: number | null;
  resolvedBy: string | null;
};

export function getPendingAppeal(db: SqliteDatabase, userId: string): BanAppeal | null {
  return (
    db.get<BanAppeal>(
      "SELECT id, userId, reason, status, createdAt, resolvedAt, resolvedBy FROM ban_appeals WHERE userId = ? AND status = 'pending' ORDER BY createdAt DESC LIMIT 1",
      [userId]
    ) || null
  );
}

export function getAppealById(db: SqliteDatabase, appealId: string): BanAppeal | null {
  return (
    db.get<BanAppeal>(
      "SELECT id, userId, reason, status, createdAt, resolvedAt, resolvedBy FROM ban_appeals WHERE id = ?",
      [appealId]
    ) || null
  );
}

export function createBanAppeal(db: SqliteDatabase, appeal: {
  id: string;
  userId: string;
  reason: string;
  createdAt: number;
}): void {
  db.run(
    "INSERT INTO ban_appeals (id, userId, reason, status, createdAt) VALUES (?, ?, ?, 'pending', ?)",
    [appeal.id, appeal.userId, appeal.reason, appeal.createdAt]
  );
}

export function resolveBanAppeal(
  db: SqliteDatabase,
  appealId: string,
  status: Exclude<BanAppealStatus, "pending">,
  resolvedBy: string
): boolean {
  const result = db.run(
    "UPDATE ban_appeals SET status = ?, resolvedAt = ?, resolvedBy = ? WHERE id = ? AND status = 'pending'",
    [status, Date.now(), resolvedBy, appealId]
  );
  return Boolean(result.changes);
}
