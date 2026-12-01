import {
  EmbedBuilder,
  type ChatInputCommandInteraction,
  type Client
} from "discord.js";
import type { AppContext } from "../client";

export async function handleStatsCommand(options: {
  interaction: ChatInputCommandInteraction;
  client: Client;
  context: AppContext;
}) {
  const { interaction, context } = options;
  const userId = interaction.user.id;

  const row = context.db.get<{
    sentCount: number;
    receivedCount: number;
    giftCounts: string;
  }>("SELECT sentCount, receivedCount, giftCounts FROM user_stats WHERE userId = ?", [userId]);

  const sent = row?.sentCount || 0;
  const received = row?.receivedCount || 0;
  const giftCounts = parseCounts(row?.giftCounts);
  const lastSent = context.db.get<{ createdAt: number }>(
    "SELECT createdAt FROM messages WHERE senderId = ? ORDER BY createdAt DESC LIMIT 1",
    [userId]
  )?.createdAt;
  const lastReceived = context.db.get<{ createdAt: number }>(
    "SELECT createdAt FROM messages WHERE recipientId = ? ORDER BY createdAt DESC LIMIT 1",
    [userId]
  )?.createdAt;

  const embed = new EmbedBuilder()
    .setTitle("Your Cupid Stats")
    .addFields(
      { name: "Sent", value: String(sent), inline: true },
      { name: "Received", value: String(received), inline: true }
    )
    .addFields(
      { name: "Last Sent", value: formatTime(lastSent), inline: true },
      { name: "Last Received", value: formatTime(lastReceived), inline: true }
    )
    .addFields({ name: "Top Gifts", value: formatTopCounts(giftCounts), inline: false });

  await interaction.reply({ embeds: [embed], ephemeral: true });
}

function parseCounts(raw?: string): Record<string, number> {
  if (!raw) {
    return {};
  }
  try {
    return JSON.parse(raw) as Record<string, number>;
  } catch {
    return {};
  }
}

function formatTopCounts(counts: Record<string, number>): string {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    return "No data yet.";
  }
  return entries
    .slice(0, 5)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");
}

function formatTime(value?: number): string {
  if (!value) {
    return "No activity.";
  }
  return new Date(value).toLocaleString();
}
