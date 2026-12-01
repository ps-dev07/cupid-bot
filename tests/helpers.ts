import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function createTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cupidbot-"));
  return path.join(dir, "test.sqlite");
}
