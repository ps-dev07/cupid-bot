import "dotenv/config";
import path from "node:path";
import { Events } from "discord.js";
import { createClient, registerCommands } from "./discord/client";
import { loadConfig, getConfigPath } from "./config/config";
import { createLogger } from "./utils/logger";
import { SqliteDatabase } from "./db/sqlite";
import { loadGiftRegistry } from "./services/giftRegistry";
import { purgeExpiredFlows } from "./services/sendFlowStore";

const token = process.env.DISCORD_TOKEN ?? "";
if (!token) {
  throw new Error("DISCORD_TOKEN is required");
}

const guildId = process.env.GUILD_ID;
const configPath = getConfigPath();
const config = loadConfig(configPath);
const logger = createLogger(config);
const db = new SqliteDatabase(process.env.DB_PATH || undefined);
const imagesRoot = process.env.IMAGES_PATH || path.join(process.cwd(), "Images");
const gifts = loadGiftRegistry(imagesRoot);

purgeExpiredFlows(db);

const disableCommandSync = process.env.DISABLE_COMMAND_SYNC === "true";

async function main() {
  if (!disableCommandSync) {
    await registerCommands(token, guildId);
  } else {
    logger.info({ disableCommandSync: true }, "Skipping command registration");
  }
  const client = createClient({
    config,
    configPath,
    db,
    logger,
    gifts,
    imagesRoot
  });

  client.once(Events.ClientReady, () => {
    logger.info("CupidBot is ready");
  });

  await client.login(token);
}

main().catch((err) => {
  logger.error({ err }, "Startup failed");
  process.exit(1);
});
