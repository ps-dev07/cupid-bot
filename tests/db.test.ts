import test from "node:test";
import assert from "node:assert/strict";
import { SqliteDatabase } from "../src/db/sqlite";
import { createTempDbPath } from "./helpers";

test("applies migrations and records versions", () => {
  const db = new SqliteDatabase(createTempDbPath());
  const row = db.get<{ count: number }>("SELECT COUNT(*) as count FROM schema_migrations");
  assert.ok(row);
  assert.ok((row?.count || 0) >= 1);
  db.close();
});
