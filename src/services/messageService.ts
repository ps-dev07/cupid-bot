import path from "node:path";
import crypto from "node:crypto";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionsBitField,
  type Client
} from "discord.js";
import type { SqliteDatabase } from "../db/sqlite";
import type { AppConfig, GiftType } from "../types";
import { createCorrelationId, createMessageId } from "../utils/ids";
import { isTextSendable, type TextSendableChannel } from "../utils/discord";
import { pickImage } from "./imagePicker";
import { getGiftLabel } from "./giftRegistry";
import { checkRateLimit } from "./rateLimiter";

const MAX_MESSAGE_LENGTH = 1000;

export interface SendMessageInput {
  guildId: string;
  senderId: string;
  recipientId: string;
  channelId: string;
  giftType: string;
  content: string;
  revealSender: boolean;
}

export async function sendCupidMessage(options: {
  client: Client;
  db: SqliteDatabase;
  config: AppConfig;
  gifts: GiftType[];
  imagesRoot: string;
  input: SendMessageInput;
  logger: { info: (obj: Record<string, unknown>, msg?: string) => void; warn: (obj: Record<string, unknown>, msg?: string) => void };
}) {
  const { client, db, config, gifts, imagesRoot, input, logger } = options;

  const content = input.content.trim();
  if (!content || content.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`Message content must be 1-${MAX_MESSAGE_LENGTH} characters.`);
  }

  if (input.giftType !== "none" && !gifts.some((gift) => gift.id === input.giftType)) {
    throw new Error("Selected gift is not available.");
  }

  const ban = db.get<{ userId: string }>("SELECT userId FROM bans WHERE userId = ?", [input.senderId]);
  if (ban) {
    throw new Error("You are banned from sending Valentines.");
  }

  const recipientBan = db.get<{ userId: string }>("SELECT userId FROM bans WHERE userId = ?", [input.recipientId]);
  if (recipientBan) {
    throw new Error("Recipient is currently blocked from receiving Valentines.");
  }

  if (!config.allowChannelIds.includes(input.channelId)) {
    throw new Error("That channel is not in the allowlist.");
  }

  const rate = checkRateLimit(db, input.senderId, "send", config.rateLimit.windowMs, config.rateLimit.max);
  if (!rate.allowed) {
    const seconds = Math.ceil((rate.resetAt - Date.now()) / 1000);
    throw new Error(`Rate limit exceeded. Try again in ${seconds}s.`);
  }

  const internalMessageId = createMessageId();
  const correlationId = createCorrelationId();
  const createdAt = Date.now();

  const imagePath = input.giftType && input.giftType !== "none"
    ? pickImage(imagesRoot, input.giftType)
    : null;

  const embed = new EmbedBuilder()
    .setTitle("Anonymous Valentine")
    .setDescription(content)
    .addFields({ name: "Gift", value: getGiftLabel(gifts, input.giftType), inline: true })
    .setFooter({ text: `Message ID: ${internalMessageId}` })
    .setTimestamp(new Date(createdAt));

  if (input.revealSender) {
    embed.addFields({ name: "From", value: `<@${input.senderId}>`, inline: true });
  }

  let files: AttachmentBuilder[] | undefined;
  if (imagePath) {
    const attachment = new AttachmentBuilder(imagePath);
    embed.setImage(`attachment://${path.basename(imagePath)}`);
    files = [attachment];
  }

  const reportButton = new ButtonBuilder()
    .setCustomId(`cupid:report:${internalMessageId}`)
    .setLabel("Report")
    .setStyle(ButtonStyle.Danger);
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(reportButton);

  const channel = await client.channels.fetch(input.channelId);
  if (!isTextSendable(channel)) {
    throw new Error("Destination channel is not accessible.");
  }
  if ("guild" in channel) {
    const botMember = channel.guild.members.me;
    if (!botMember) {
      throw new Error("Bot permissions are not available.");
    }
    const botPerms = channel.permissionsFor(botMember);
    const requiredPerms = [
      PermissionsBitField.Flags.ViewChannel,
      PermissionsBitField.Flags.SendMessages,
      PermissionsBitField.Flags.EmbedLinks
    ];
    if (imagePath) {
      requiredPerms.push(PermissionsBitField.Flags.AttachFiles);
    }
    if (!botPerms?.has(requiredPerms)) {
      throw new Error("Bot lacks permission to post in that channel.");
    }
    const senderMember = await channel.guild.members.fetch(input.senderId).catch(() => null);
    if (!senderMember) {
      throw new Error("Sender is not a member of this guild.");
    }
    const senderPerms = channel.permissionsFor(senderMember);
    if (!senderPerms?.has(PermissionsBitField.Flags.ViewChannel)) {
      throw new Error("You do not have access to that channel.");
    }
  }

  const sendable = channel as TextSendableChannel;
  const posted = await sendable.send({
    content: `💌 <@${input.recipientId}> you received a Valentine!`,
    embeds: [embed],
    files,
    components: [row]
  });

  db.transaction(() => {
    db.run(
      "INSERT INTO messages (id, guildId, senderId, recipientId, destinationChannelId, discordMessageId, createdAt, giftType, imagePath, content, senderRevealed, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)",
      [
        internalMessageId,
        input.guildId,
        input.senderId,
        input.recipientId,
        input.channelId,
        posted.id,
        createdAt,
        input.giftType,
        imagePath,
        content,
        input.revealSender ? 1 : 0
      ]
    );

    updateUserStats(db, input.senderId, "sent", input.giftType);
    updateUserStats(db, input.recipientId, "received", input.giftType);
  });

  logger.info(
    {
      senderId: input.senderId,
      recipientId: input.recipientId,
      channelId: input.channelId,
      giftType: input.giftType,
      internalMessageId,
      correlationId,
      revealSender: input.revealSender,
      content: config.redactLogs ? undefined : content,
      contentHash: config.redactLogs ? hashContent(content) : undefined
    },
    "Cupid message sent"
  );

  if (config.dmRecipient) {
    const user = await client.users.fetch(input.recipientId);
    await user
      .send({
        content: `💌 You received an anonymous Valentine! ${posted.url}`
      })
      .catch(() => undefined);
  }

  return { internalMessageId, discordMessageId: posted.id, messageUrl: posted.url };
}

function updateUserStats(
  db: SqliteDatabase,
  userId: string,
  direction: "sent" | "received",
  giftType: string
): void {
  const row = db.get<{
    sentCount: number;
    receivedCount: number;
    giftCounts: string;
  }>("SELECT sentCount, receivedCount, giftCounts FROM user_stats WHERE userId = ?", [userId]);

  const giftCounts = row ? parseCounts(row.giftCounts) : {};

  if (giftType && giftType !== "none") {
    giftCounts[giftType] = (giftCounts[giftType] || 0) + 1;
  }

  const sentCount = (row?.sentCount || 0) + (direction === "sent" ? 1 : 0);
  const receivedCount = (row?.receivedCount || 0) + (direction === "received" ? 1 : 0);

  db.run(
    "INSERT INTO user_stats (userId, sentCount, receivedCount, giftCounts, updatedAt) VALUES (?, ?, ?, ?, ?) ON CONFLICT(userId) DO UPDATE SET sentCount = excluded.sentCount, receivedCount = excluded.receivedCount, giftCounts = excluded.giftCounts, updatedAt = excluded.updatedAt",
    [
      userId,
      sentCount,
      receivedCount,
      JSON.stringify(giftCounts),
      Date.now()
    ]
  );
}

function parseCounts(raw: string): Record<string, number> {
  try {
    return JSON.parse(raw) as Record<string, number>;
  } catch {
    return {};
  }
}

function hashContent(content: string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}
