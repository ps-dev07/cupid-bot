export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS messages (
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

CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  appliedAt INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_recipient ON messages (recipientId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages (senderId, createdAt DESC);
CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages (destinationChannelId, createdAt DESC);

CREATE TABLE IF NOT EXISTS user_stats (
  userId TEXT PRIMARY KEY,
  sentCount INTEGER NOT NULL DEFAULT 0,
  receivedCount INTEGER NOT NULL DEFAULT 0,
  giftCounts TEXT NOT NULL DEFAULT '{}',
  updatedAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bans (
  userId TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  createdBy TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ban_appeals (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  resolvedAt INTEGER,
  resolvedBy TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  createdAt INTEGER NOT NULL,
  actorId TEXT NOT NULL,
  action TEXT NOT NULL,
  payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS send_flows (
  flowId TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  guildId TEXT NOT NULL,
  state TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  expiresAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  userId TEXT NOT NULL,
  action TEXT NOT NULL,
  windowStart INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (userId, action)
);

CREATE TABLE IF NOT EXISTS config_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;
