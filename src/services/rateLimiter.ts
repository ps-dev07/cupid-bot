import type { SqliteDatabase } from "../db/sqlite";

export function checkRateLimit(
  db: SqliteDatabase,
  userId: string,
  action: string,
  windowMs: number,
  max: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  return db.transaction(() => {
    const row = db.get<{
      windowStart: number;
      count: number;
    }>(
      "SELECT windowStart, count FROM rate_limits WHERE userId = ? AND action = ?",
      [userId, action]
    );

    if (!row) {
      db.run(
        "INSERT INTO rate_limits (userId, action, windowStart, count) VALUES (?, ?, ?, ?)",
        [userId, action, now, 1]
      );
      return { allowed: true, remaining: max - 1, resetAt: now + windowMs };
    }

    if (now - row.windowStart >= windowMs) {
      db.run(
        "UPDATE rate_limits SET windowStart = ?, count = ? WHERE userId = ? AND action = ?",
        [now, 1, userId, action]
      );
      return { allowed: true, remaining: max - 1, resetAt: now + windowMs };
    }

    if (row.count >= max) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: row.windowStart + windowMs
      };
    }

    const newCount = row.count + 1;
    db.run(
      "UPDATE rate_limits SET count = ? WHERE userId = ? AND action = ?",
      [newCount, userId, action]
    );

    return {
      allowed: true,
      remaining: max - newCount,
      resetAt: row.windowStart + windowMs
    };
  });
}
