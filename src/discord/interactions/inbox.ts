import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type Interaction
} from "discord.js";
import type { AppContext } from "../client";
import { getGiftLabel } from "../../services/giftRegistry";
import { truncate } from "../../utils/errors";

const INBOX_PAGE_SIZE = 1;

export async function handleInboxCommand(options: {
  interaction: ChatInputCommandInteraction;
  client: Client;
  context: AppContext;
}) {
  const { interaction, context } = options;
  if (!interaction.guildId) {
    await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true });
    return;
  }

  await renderInbox(interaction, context, 0, interaction.user.id);
}

export async function handleInboxInteraction(options: {
  interaction: Interaction;
  client: Client;
  context: AppContext;
}): Promise<boolean> {
  const { interaction, context } = options;
  if (!interaction.isButton()) {
    return false;
  }
  if (!interaction.customId.startsWith("cupid:inbox:")) {
    return false;
  }
  const parts = interaction.customId.split(":");
  const userId = parts[2];
  const page = Number(parts[4]);
  if (!userId || Number.isNaN(page)) {
    return true;
  }
  if (interaction.user.id !== userId) {
    await interaction.reply({ content: "This inbox view isn't yours.", ephemeral: true });
    return true;
  }

  await renderInbox(interaction, context, page, userId);
  return true;
}

async function renderInbox(
  interaction: ChatInputCommandInteraction | ButtonInteraction,
  context: AppContext,
  page: number,
  userId: string
) {
  const offset = page * INBOX_PAGE_SIZE;
  const messages = context.db.all<{
    id: string;
    guildId: string;
    senderId: string;
    destinationChannelId: string;
    discordMessageId: string | null;
    createdAt: number;
    giftType: string | null;
    content: string | null;
    senderRevealed: number;
  }>(
    "SELECT id, guildId, senderId, destinationChannelId, discordMessageId, createdAt, giftType, content, senderRevealed FROM messages WHERE recipientId = ? AND deleted = 0 ORDER BY createdAt DESC LIMIT ? OFFSET ?",
    [userId, INBOX_PAGE_SIZE, offset]
  );

  const totalRow = context.db.get<{ total: number }>(
    "SELECT COUNT(*) as total FROM messages WHERE recipientId = ? AND deleted = 0",
    [userId]
  );
  const total = totalRow?.total || 0;

  const embed = new EmbedBuilder().setTitle("Your Valentines");
  if (messages.length === 0) {
    embed.setDescription("No Valentines yet.");
  } else {
    for (const message of messages) {
      const giftLabel = getGiftLabel(context.gifts, message.giftType || "none");
      const time = new Date(message.createdAt).toLocaleString();
      const from = message.senderRevealed ? `\nFrom: <@${message.senderId}>` : "";
      const jump = message.discordMessageId
        ? `https://discord.com/channels/${message.guildId}/${message.destinationChannelId}/${message.discordMessageId}`
        : "";
      const value = `${message.content || ""}\nGift: ${giftLabel}${from}\nTime: ${time}${jump ? `\nLink: ${jump}` : ""}`;
      embed.addFields({
        name: `Message ${message.id}`,
        value: truncate(value, 1000)
      });
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / INBOX_PAGE_SIZE));
  const prevDisabled = page <= 0;
  const nextDisabled = page >= totalPages - 1;

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`cupid:inbox:${userId}:prev:${Math.max(page - 1, 0)}`)
      .setLabel("Prev")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(prevDisabled),
    new ButtonBuilder()
      .setCustomId(`cupid:inbox:${userId}:next:${Math.min(page + 1, totalPages - 1)}`)
      .setLabel("Next")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(nextDisabled)
  );

  embed.setFooter({ text: `Page ${Math.min(page + 1, totalPages)} of ${totalPages}` });

  if (interaction.isButton()) {
    await interaction.update({ embeds: [embed], components: [row] });
  } else {
    await interaction.reply({ embeds: [embed], components: [row], ephemeral: true });
  }
}
