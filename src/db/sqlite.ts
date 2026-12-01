import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { applyMigrations } from "./migrations";

const DEFAULT_DB_PATH = path.join(process.cwd(), "data", "cupid.sqlite");

type RetryOptions = {
  retries: number;
  baseDelayMs: number;
};

export class SqliteDatabase {
  private db: Database.Database;
  private retryOptions: RetryOptions;

  constructor(dbPath = DEFAULT_DB_PATH) {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new Database(dbPath);
    this.retryOptions = { retries: 5, baseDelayMs: 30 };
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("synchronous = NORMAL");
    applyMigrations(this.db);
  }

  close(): void {
    this.db.close();
  }

  exec(sql: string): void {
    this.withRetry(() => this.db.exec(sql));
  }

  run<T = unknown>(sql: string, params?: T): Database.RunResult {
    if (typeof params === "undefined") {
      return this.withRetry(() => this.db.prepare(sql).run());
    }
    return this.withRetry(() => this.db.prepare(sql).run(params as never));
  }

  get<T, P = unknown>(sql: string, params?: P): T | undefined {
    if (typeof params === "undefined") {
      return this.withRetry(() => this.db.prepare(sql).get() as T | undefined);
    }
    return this.withRetry(() => this.db.prepare(sql).get(params as never) as T | undefined);
  }

  all<T, P = unknown>(sql: string, params?: P): T[] {
    if (typeof params === "undefined") {
      return this.withRetry(() => this.db.prepare(sql).all() as T[]);
    }
    return this.withRetry(() => this.db.prepare(sql).all(params as never) as T[]);
  }

  transaction<T>(fn: () => T): T {
    const tx = this.db.transaction(fn);
    return this.withRetry(() => tx());
  }

  private withRetry<T>(fn: () => T): T {
    let attempt = 0;
    while (true) {
      try {
        return fn();
      } catch (err) {
        if (!this.isRetryable(err) || attempt >= this.retryOptions.retries) {
          throw err;
        }
        const delay = this.computeDelay(attempt);
        this.sleepSync(delay);
        attempt += 1;
      }
    }
  }

  private isRetryable(err: unknown): boolean {
    if (!err || typeof err !== "object") {
      return false;
    }
    const anyErr = err as { code?: string };
    return anyErr.code === "SQLITE_BUSY" || anyErr.code === "SQLITE_LOCKED";
  }

  private computeDelay(attempt: number): number {
    const base = this.retryOptions.baseDelayMs * Math.pow(2, attempt);
    const jitter = Math.floor(Math.random() * 25);
    return base + jitter;
  }

  private sleepSync(ms: number): void {
    const buf = new SharedArrayBuffer(4);
    const arr = new Int32Array(buf);
    Atomics.wait(arr, 0, 0, ms);
  }
}
