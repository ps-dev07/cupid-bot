import type Database from "better-sqlite3";
import { SCHEMA_SQL } from "./schema";

export type Migration = {
  id: string;
  sql: string;
};

const MIGRATIONS: Migration[] = [
  {
    id: "001_init",
    sql: SCHEMA_SQL
  },
  {
    id: "002_remove_vibe_add_appeals",
    sql: `
CREATE TABLE IF NOT EXISTS ban_appeals (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  resolvedAt INTEGER,
  resolvedBy TEXT
);

CREATE TABLE IF NOT EXISTS messages_new (
  id TEXT PRIMARY KEY,
  guildId TEXT NOT NULL,
  senderId TEXT NOT NULL,
  recipientId TEXT NOT NULL,
  destinationChannelId TEXT NOT NULL,
  discordMessageId TEXT,
  createdAt INTEGER NOT NULL,
  giftType TEXT,
  imagePath TEXT,
  content TEXT,
  deleted INTEGER NOT NULL DEFAULT 0
);

INSERT INTO messages_new (id, guildId, senderId, recipientId, destinationChannelId, discordMessageId, createdAt, giftType, imagePath, content, deleted)
SELECT id, guildId, senderId, recipientId, destinationChannelId, discordMessageId, createdAt, giftType, imagePath, content, deleted
FROM messages;

DROP TABLE messages;
ALTER TABLE messages_new RENAME TO messages;

CREATE INDEX IF NOT EXISTS idx_messages_recipient ON messages (recipientId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages (senderId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages (destinationChannelId, createdAt DESC);

CREATE TABLE IF NOT EXISTS user_stats_new (
  userId TEXT PRIMARY KEY,
  sentCount INTEGER NOT NULL DEFAULT 0,
  receivedCount INTEGER NOT NULL DEFAULT 0,
  giftCounts TEXT NOT NULL DEFAULT '{}',
  updatedAt INTEGER NOT NULL
);

INSERT INTO user_stats_new (userId, sentCount, receivedCount, giftCounts, updatedAt)
SELECT userId, sentCount, receivedCount, giftCounts, updatedAt
FROM user_stats;

DROP TABLE user_stats;
ALTER TABLE user_stats_new RENAME TO user_stats;
`
  },
  {
    id: "003_message_sender_reveal",
    sql: `
ALTER TABLE messages ADD COLUMN senderRevealed INTEGER NOT NULL DEFAULT 0;
`
  }
];

export function applyMigrations(db: Database.Database): void {
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, appliedAt INTEGER NOT NULL)"
  );
  const appliedRows = db.prepare("SELECT id FROM schema_migrations").all() as { id: string }[];
  const applied = new Set(appliedRows.map((row) => row.id));

  const runMigration = db.transaction((migration: Migration) => {
    db.exec(migration.sql);
    db.prepare("INSERT INTO schema_migrations (id, appliedAt) VALUES (?, ?)").run(
      migration.id,
      Date.now()
    );
  });

  for (const migration of MIGRATIONS) {
    if (!applied.has(migration.id)) {
      runMigration(migration);
    }
  }
}
