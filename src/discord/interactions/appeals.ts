import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  PermissionsBitField,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Client,
  type Interaction,
  type ModalSubmitInteraction
} from "discord.js";
import type { AppContext } from "../client";
import { createMessageId } from "../../utils/ids";
import { isTextSendable, type TextSendableChannel } from "../../utils/discord";
import { logAudit } from "../../services/auditLogger";
import { createBanAppeal, getAppealById, getPendingAppeal, resolveBanAppeal } from "../../services/banAppeals";

const APPEAL_PREFIX = "cupid:appeal";
const APPEAL_OPEN_ID = `${APPEAL_PREFIX}:open`;
const APPEAL_MODAL_ID = `${APPEAL_PREFIX}:submit`;
const APPEAL_RESOLVE_PREFIX = `${APPEAL_PREFIX}:resolve`;

export async function handleAppealCommand(options: {
  interaction: ChatInputCommandInteraction;
  client: Client;
  context: AppContext;
}): Promise<void> {
  const { interaction, context } = options;
  if (!interaction.guildId) {
    await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true });
    return;
  }

  const banned = context.db.get<{ userId: string }>("SELECT userId FROM bans WHERE userId = ?", [
    interaction.user.id
  ]);
  if (!banned) {
    await interaction.reply({ content: "You are not currently banned.", ephemeral: true });
    return;
  }

  const pending = getPendingAppeal(context.db, interaction.user.id);
  if (pending) {
    await interaction.reply({ content: "You already have a pending appeal.", ephemeral: true });
    return;
  }

  await interaction.showModal(buildAppealModal());
}

export async function handleAppealInteraction(options: {
  interaction: Interaction;
  client: Client;
  context: AppContext;
}): Promise<boolean> {
  const { interaction, context, client } = options;

  if (interaction.isButton()) {
    if (interaction.customId === APPEAL_OPEN_ID) {
      await handleAppealOpen(interaction, context);
      return true;
    }
    if (interaction.customId.startsWith(`${APPEAL_RESOLVE_PREFIX}:`)) {
      await handleAppealResolve(interaction, context, client);
      return true;
    }
  }

  if (interaction.isModalSubmit() && interaction.customId === APPEAL_MODAL_ID) {
    await handleAppealSubmit(interaction, context, client);
    return true;
  }

  return false;
}

export function buildAppealButtonRow(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(APPEAL_OPEN_ID)
      .setLabel("Appeal ban")
      .setStyle(ButtonStyle.Primary)
  );
}

function buildAppealModal(): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(APPEAL_MODAL_ID)
    .setTitle("Ban appeal")
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("reason")
          .setLabel("Why should your access be reinstated?")
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(1000)
          .setRequired(true)
      )
    );
}

async function handleAppealOpen(interaction: ButtonInteraction, context: AppContext) {
  const banned = context.db.get<{ userId: string }>("SELECT userId FROM bans WHERE userId = ?", [
    interaction.user.id
  ]);
  if (!banned) {
    await interaction.reply({ content: "You are not currently banned.", ephemeral: true });
    return;
  }

  const pending = getPendingAppeal(context.db, interaction.user.id);
  if (pending) {
    await interaction.reply({ content: "You already have a pending appeal.", ephemeral: true });
    return;
  }

  await interaction.showModal(buildAppealModal());
}

async function handleAppealSubmit(
  interaction: ModalSubmitInteraction,
  context: AppContext,
  client: Client
) {
  const banned = context.db.get<{ userId: string }>("SELECT userId FROM bans WHERE userId = ?", [
    interaction.user.id
  ]);
  if (!banned) {
    await interaction.reply({ content: "You are not currently banned.", ephemeral: true });
    return;
  }

  const pending = getPendingAppeal(context.db, interaction.user.id);
  if (pending) {
    await interaction.reply({ content: "You already have a pending appeal.", ephemeral: true });
    return;
  }

  const reason = interaction.fields.getTextInputValue("reason").trim();
  if (!reason) {
    await interaction.reply({ content: "Appeal reason cannot be empty.", ephemeral: true });
    return;
  }

  const appealId = createMessageId();
  createBanAppeal(context.db, {
    id: appealId,
    userId: interaction.user.id,
    reason,
    createdAt: Date.now()
  });
  logAudit(context.db, interaction.user.id, "ban_appeal_submitted", { appealId });

  await sendAppealToMods(context, client, appealId, interaction.user.id, reason);

  await interaction.reply({
    content: "Your appeal has been submitted. Moderators will review it soon.",
    ephemeral: true
  });
}

async function handleAppealResolve(
  interaction: ButtonInteraction,
  context: AppContext,
  client: Client
) {
  if (!interaction.guildId) {
    await interaction.reply({ content: "This action can only be used in a server.", ephemeral: true });
    return;
  }

  if (!isModerator(interaction, context)) {
    await interaction.reply({ content: "You do not have permission to do that.", ephemeral: true });
    return;
  }

  const parts = interaction.customId.split(":");
  if (parts.length < 5) {
    await interaction.reply({ content: "Invalid appeal action.", ephemeral: true });
    return;
  }
  const appealId = parts[3];
  const action = parts[4];
  if (!appealId || (action !== "approve" && action !== "reject")) {
    await interaction.reply({ content: "Invalid appeal action.", ephemeral: true });
    return;
  }

  const appeal = getAppealById(context.db, appealId);
  if (!appeal) {
    await interaction.reply({ content: "Appeal not found.", ephemeral: true });
    return;
  }
  if (appeal.status !== "pending") {
    await interaction.reply({ content: "This appeal has already been resolved.", ephemeral: true });
    return;
  }

  const status = action === "approve" ? "approved" : "rejected";
  const resolved = resolveBanAppeal(context.db, appealId, status, interaction.user.id);
  if (!resolved) {
    await interaction.reply({ content: "This appeal has already been resolved.", ephemeral: true });
    return;
  }

  if (status === "approved") {
    context.db.run("DELETE FROM bans WHERE userId = ?", [appeal.userId]);
    logAudit(context.db, interaction.user.id, "ban_appeal_approved", { appealId, userId: appeal.userId });
  } else {
    logAudit(context.db, interaction.user.id, "ban_appeal_rejected", { appealId, userId: appeal.userId });
  }

  const updatedEmbed = buildAppealEmbed(appeal, status);
  const row = buildResolveRow(appealId, true);
  await interaction.update({ embeds: [updatedEmbed], components: [row] });

  const notice =
    status === "approved"
      ? "Appeal approved and the user has been unbanned."
      : "Appeal rejected. The ban remains in place.";
  await interaction.followUp({ content: notice, ephemeral: true }).catch(() => undefined);

  await notifyUser(client, appeal.userId, status);
}

function buildAppealEmbed(appeal: { id: string; reason: string }, status: string) {
  return new EmbedBuilder()
    .setTitle("Ban Appeal")
    .addFields(
      { name: "Appeal ID", value: appeal.id },
      { name: "Reason", value: appeal.reason },
      { name: "Status", value: status.charAt(0).toUpperCase() + status.slice(1) }
    );
}

function buildResolveRow(appealId: string, disabled = false): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${APPEAL_RESOLVE_PREFIX}:${appealId}:approve`)
      .setLabel("Reinstate")
      .setStyle(ButtonStyle.Success)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`${APPEAL_RESOLVE_PREFIX}:${appealId}:reject`)
      .setLabel("Reject")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(disabled)
  );
}

async function sendAppealToMods(
  context: AppContext,
  client: Client,
  appealId: string,
  userId: string,
  reason: string
) {
  const channelId = context.config.modLogChannelId || context.config.errorChannelId;
  if (!channelId) {
    return;
  }
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!isTextSendable(channel)) {
    return;
  }
  const embed = buildAppealEmbed({ id: appealId, reason }, "Pending");
  const row = buildResolveRow(appealId);
  const sendable = channel as TextSendableChannel;
  await sendable.send({ embeds: [embed], components: [row] });
}

async function notifyUser(client: Client, userId: string, status: string) {
  const content =
    status === "approved"
      ? "Your ban appeal was approved. You can use the bot again."
      : "Your ban appeal was rejected. The ban is still in place.";
  await client.users.fetch(userId).then((user) => user.send({ content })).catch(() => undefined);
}

function isModerator(interaction: ButtonInteraction, context: AppContext): boolean {
  if (interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
    return true;
  }
  const member = interaction.member;
  if (!member || !("roles" in member)) {
    return false;
  }
  const roles = member.roles;
  if (Array.isArray(roles)) {
    return roles.some((roleId) => context.config.moderatorRoleIds.includes(roleId));
  }
  return roles.cache.some((role) => context.config.moderatorRoleIds.includes(role.id));
}

export { APPEAL_OPEN_ID };
