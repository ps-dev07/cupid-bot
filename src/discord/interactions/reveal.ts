import { EmbedBuilder, type APIEmbed, type ChatInputCommandInteraction, type Client, type Embed } from "discord.js";
import type { AppContext } from "../client";
import { getGiftLabel } from "../../services/giftRegistry";
import { logAudit } from "../../services/auditLogger";

type RevealRow = {
  id: string;
  guildId: string;
  senderId: string;
  recipientId: string;
  destinationChannelId: string;
  discordMessageId: string | null;
  createdAt: number;
  giftType: string | null;
  content: string | null;
  senderRevealed: number;
};

export async function handleRevealCommand(options: {
  interaction: ChatInputCommandInteraction;
  client: Client;
  context: AppContext;
}): Promise<void> {
  const { interaction, client, context } = options;
  if (!interaction.guildId) {
    await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true });
    return;
  }

  const messageId = interaction.options.getString("message-id", true);
  const row =
    context.db.get<RevealRow>(
      "SELECT id, guildId, senderId, recipientId, destinationChannelId, discordMessageId, createdAt, giftType, content, senderRevealed FROM messages WHERE id = ? AND deleted = 0",
      [messageId]
    ) || null;

  if (!row) {
    await interaction.reply({ content: "Message ID not found.", ephemeral: true });
    return;
  }

  if (row.guildId !== interaction.guildId) {
    await interaction.reply({ content: "That message does not belong to this server.", ephemeral: true });
    return;
  }

  if (row.senderId !== interaction.user.id) {
    await interaction.reply({ content: "You can only reveal your own messages.", ephemeral: true });
    return;
  }

  if (row.senderRevealed) {
    await interaction.reply({ content: "Your identity has already been revealed on this message.", ephemeral: true });
    return;
  }

  if (!row.discordMessageId) {
    await interaction.reply({ content: "This message is missing a Discord message ID.", ephemeral: true });
    return;
  }

  const channel = await client.channels.fetch(row.destinationChannelId).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    await interaction.reply({ content: "Unable to access the destination channel.", ephemeral: true });
    return;
  }

  const message = await channel.messages.fetch(row.discordMessageId).catch(() => null);
  if (!message) {
    await interaction.reply({ content: "Unable to find the posted message.", ephemeral: true });
    return;
  }

  const updatedEmbed = buildRevealedEmbed(message.embeds[0], row, context);

  await message.edit({
    content: message.content,
    embeds: [updatedEmbed],
    components: message.components
  });

  context.db.run("UPDATE messages SET senderRevealed = 1 WHERE id = ?", [row.id]);
  logAudit(context.db, interaction.user.id, "message_revealed", { messageId: row.id });

  await interaction.reply({ content: "Your identity has been revealed on that message.", ephemeral: true });
}

function buildRevealedEmbed(existing: APIEmbed | Embed | undefined | null, row: RevealRow, context: AppContext) {
  const fromValue = `<@${row.senderId}>`;
  let embed: EmbedBuilder;

  if (existing) {
    embed = EmbedBuilder.from(existing);
  } else {
    embed = new EmbedBuilder()
      .setTitle("Anonymous Valentine")
      .setDescription(row.content || "")
      .addFields({ name: "Gift", value: getGiftLabel(context.gifts, row.giftType || "none"), inline: true })
      .setFooter({ text: `Message ID: ${row.id}` })
      .setTimestamp(new Date(row.createdAt));
  }

  const fields = embed.data.fields ? [...embed.data.fields] : [];
  const fromIndex = fields.findIndex((field) => field.name.toLowerCase() === "from");
  if (fromIndex >= 0) {
    fields[fromIndex] = { name: "From", value: fromValue, inline: true };
  } else {
    fields.push({ name: "From", value: fromValue, inline: true });
  }
  embed.setFields(fields);

  return embed;
}
