import test from "node:test";
import assert from "node:assert/strict";
import { SqliteDatabase } from "../src/db/sqlite";
import { createTempDbPath } from "./helpers";
import { checkRateLimit } from "../src/services/rateLimiter";

test("rate limiter enforces max within window", () => {
  const db = new SqliteDatabase(createTempDbPath());
  const max = 2;
  const windowMs = 60_000;
  const userId = "user-1";

  const first = checkRateLimit(db, userId, "send", windowMs, max);
  assert.equal(first.allowed, true);
  assert.equal(first.remaining, 1);

  const second = checkRateLimit(db, userId, "send", windowMs, max);
  assert.equal(second.allowed, true);
  assert.equal(second.remaining, 0);

  const third = checkRateLimit(db, userId, "send", windowMs, max);
  assert.equal(third.allowed, false);

  db.close();
});
