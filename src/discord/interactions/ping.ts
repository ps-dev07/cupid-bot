import type { ChatInputCommandInteraction, Client } from "discord.js";
import type { AppContext } from "../client";

export async function handlePingCommand(options: {
  interaction: ChatInputCommandInteraction;
  client: Client;
  context: AppContext;
}) {
  const { interaction, client } = options;
  if (!interaction.guildId) {
    await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true });
    return;
  }
  const start = Date.now();
  await interaction.deferReply({ ephemeral: true });

  const processingMs = Date.now() - start;
  const latencyMs = Math.round(client.ws.ping);
  const guild = interaction.guild;
  const serverName = guild?.name || "Unknown server";
  const serverId = interaction.guildId || "unknown";
  const members = guild?.memberCount ?? 0;

  const content = [
    "Pong! ✅",
    `Latency: ${latencyMs}ms`,
    `Processing: ${processingMs}ms`,
    `Server: ${serverName} (${serverId})`,
    `Members: ${members}`
  ].join("\n");

  await interaction.editReply({ content });
}
