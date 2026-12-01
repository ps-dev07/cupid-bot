import type { SqliteDatabase } from "../db/sqlite";

const ENABLED_KEY = "enabled";

export function getEnabledState(db: SqliteDatabase, fallback: boolean): boolean {
  const row = db.get<{ value: string }>("SELECT value FROM config_state WHERE key = ?", [ENABLED_KEY]);
  if (!row) {
    return fallback;
  }
  return row.value === "true";
}

export function setEnabledState(db: SqliteDatabase, enabled: boolean): void {
  db.run(
    "INSERT INTO config_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [ENABLED_KEY, enabled ? "true" : "false"]
  );
}
