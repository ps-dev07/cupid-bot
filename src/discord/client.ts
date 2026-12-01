import {
  Client,
  GatewayIntentBits,
  Partials,
  REST,
  Routes,
  type Interaction
} from "discord.js";
import type { AppConfig } from "../types";
import type { SqliteDatabase } from "../db/sqlite";
import type { GiftType } from "../types";
import { buildCupidCommand } from "./commands/cupid";
import { handleSendCommand, handleSendInteraction } from "./interactions/sendFlow";
import { handleInboxCommand, handleInboxInteraction } from "./interactions/inbox";
import { handleStatsCommand } from "./interactions/stats";
import { handleAdminCommand } from "./interactions/admin";
import { handleAppealCommand, handleAppealInteraction } from "./interactions/appeals";
import { handlePingCommand } from "./interactions/ping";
import { handleRevealCommand } from "./interactions/reveal";
import { createCorrelationId } from "../utils/ids";
import { reportError } from "../services/errorReporter";

export interface AppContext {
  config: AppConfig;
  configPath: string;
  db: SqliteDatabase;
  logger: {
    info: (obj: Record<string, unknown>, msg?: string) => void;
    warn: (obj: Record<string, unknown>, msg?: string) => void;
    error: (obj: Record<string, unknown>, msg?: string) => void;
  };
  gifts: GiftType[];
  imagesRoot: string;
}

export function createClient(context: AppContext): Client {
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.DirectMessages
    ],
    partials: [Partials.Channel]
  });

  client.on("interactionCreate", async (interaction: Interaction) => {
    const correlationId = createCorrelationId();
    try {
      if (interaction.isChatInputCommand()) {
        if (interaction.commandName !== "cupid") {
          return;
        }
        const sub = interaction.options.getSubcommand();
        if (sub === "send") {
          await handleSendCommand({ interaction, client, context });
          return;
        }
        if (sub === "inbox") {
          await handleInboxCommand({ interaction, client, context });
          return;
        }
        if (sub === "stats") {
          await handleStatsCommand({ interaction, client, context });
          return;
        }
        if (sub === "ping") {
          await handlePingCommand({ interaction, client, context });
          return;
        }
        if (sub === "appeal") {
          await handleAppealCommand({ interaction, client, context });
          return;
        }
        if (sub === "reveal") {
          await handleRevealCommand({ interaction, client, context });
          return;
        }
        if (interaction.options.getSubcommandGroup() === "admin") {
          await handleAdminCommand({ interaction, client, context });
          return;
        }
      }

      if (interaction.isUserSelectMenu() || interaction.isStringSelectMenu() || interaction.isModalSubmit() || interaction.isButton()) {
        const handled =
          (await handleSendInteraction({ interaction, client, context })) ||
          (await handleInboxInteraction({ interaction, client, context })) ||
          (await handleAppealInteraction({ interaction, client, context }));
        if (handled) {
          return;
        }
      }
    } catch (err) {
      context.logger.error({ err, correlationId }, "Interaction error");
      const userId = interaction.user?.id;
      const commandName = interaction.isChatInputCommand()
        ? interaction.commandName
        : "customId" in interaction
          ? interaction.customId
          : interaction.type;
      await reportError({
        client,
        channelId: context.config.errorChannelId,
        correlationId,
        context: {
          command: commandName,
          userId
        },
        error: err
      });
      if (interaction.isRepliable()) {
        const message = "Something went wrong. The team has been notified.";
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp({ content: message, ephemeral: true }).catch(() => undefined);
        } else {
          await interaction.reply({ content: message, ephemeral: true }).catch(() => undefined);
        }
      }
    }
  });

  return client;
}

export async function registerCommands(token: string, guildId?: string): Promise<void> {
  const rest = new REST({ version: "10" }).setToken(token);
  const command = buildCupidCommand();
  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(getClientIdFromToken(token), guildId), {
      body: [command.toJSON()]
    });
  } else {
    await rest.put(Routes.applicationCommands(getClientIdFromToken(token)), {
      body: [command.toJSON()]
    });
  }
}

function getClientIdFromToken(token: string): string {
  const segments = token.split(".");
  if (!segments[0]) {
    throw new Error("Invalid Discord token");
  }
  const base = segments[0];
  const padLength = (4 - (base.length % 4)) % 4;
  const padded = base + "=".repeat(padLength);
  const buffer = Buffer.from(padded, "base64");
  return buffer.toString("utf8");
}
