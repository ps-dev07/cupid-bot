import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  PermissionsBitField,
  type ButtonInteraction,
  type Client,
  type Interaction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  type UserSelectMenuInteraction,
  type ChatInputCommandInteraction
} from "discord.js";
import type { AppContext } from "../client";
import { createMessageId } from "../../utils/ids";
import {
  createFlow,
  deleteFlow,
  getFlow,
  isFlowExpired,
  purgeExpiredFlows,
  updateFlow
} from "../../services/sendFlowStore";
import { getGiftLabel } from "../../services/giftRegistry";
import { sendCupidMessage } from "../../services/messageService";
import { getEnabledState } from "../../services/configState";
import { logAudit } from "../../services/auditLogger";
import { isTextSendable, type TextSendableChannel } from "../../utils/discord";
import { buildAppealButtonRow } from "./appeals";
import { getPendingAppeal } from "../../services/banAppeals";

const FLOW_PREFIX = "cupid:flow";
const MODAL_PREFIX = "cupid:modal";
const REPORT_PREFIX = "cupid:report";

export async function handleSendCommand(options: {
  interaction: ChatInputCommandInteraction;
  client: Client;
  context: AppContext;
}): Promise<void> {
  const { interaction, context } = options;
  if (!interaction.guildId) {
    await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true });
    return;
  }

  const enabled = getEnabledState(context.db, context.config.enabled);
  if (!enabled) {
    await interaction.reply({ content: "Cupid is currently disabled.", ephemeral: true });
    return;
  }

  const banNotice = getBanNotice(context, interaction.user.id);
  if (banNotice) {
    await interaction.reply({ ...banNotice, ephemeral: true });
    return;
  }

  purgeExpiredFlows(context.db);

  const flowId = createMessageId();
  createFlow(context.db, flowId, interaction.user.id, interaction.guildId);

  const menu = new UserSelectMenuBuilder()
    .setCustomId(`${FLOW_PREFIX}:${flowId}:recipient`)
    .setPlaceholder("Pick a recipient")
    .setMinValues(1)
    .setMaxValues(1);

  const row = new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(menu);
  await interaction.reply({
    content: "Step 1/4: Choose who should receive your Valentine.",
    components: [row],
    ephemeral: true
  });
}

export async function handleSendInteraction(options: {
  interaction: Interaction;
  client: Client;
  context: AppContext;
}): Promise<boolean> {
  const { interaction, context } = options;

  if (interaction.isButton() && interaction.customId.startsWith(`${REPORT_PREFIX}:`)) {
    await handleReportButton(interaction, context);
    return true;
  }

  const customId = interaction.isMessageComponent() || interaction.isModalSubmit() ? interaction.customId : "";
  if (!customId.startsWith(FLOW_PREFIX) && !customId.startsWith(MODAL_PREFIX)) {
    return false;
  }

  if (interaction.isUserSelectMenu()) {
    await handleRecipientSelect(interaction, context);
    return true;
  }

  if (interaction.isStringSelectMenu()) {
    await handleStringSelect(interaction, context);
    return true;
  }

  if (interaction.isModalSubmit()) {
    await handleModalSubmit(interaction, context);
    return true;
  }

  if (interaction.isButton()) {
    await handleConfirmButton(interaction, context, options.client);
    return true;
  }

  return false;
}

async function handleRecipientSelect(interaction: UserSelectMenuInteraction, context: AppContext) {
  const parsed = parseFlowCustomId(interaction.customId);
  if (!parsed) {
    return;
  }
  const flow = assertFlow(context, interaction.user.id, parsed.flowId, interaction);
  if (!flow) {
    return;
  }

  const recipientId = interaction.values[0];
  updateFlow(context.db, parsed.flowId, { recipientId });

  const channelOptions = context.config.allowChannelIds
    .map((id) => interaction.guild?.channels.cache.get(id))
    .filter((channel): channel is Exclude<typeof channel, undefined> => Boolean(channel))
    .filter((channel) => channel.isTextBased())
    .filter((channel) => {
      const viewerPerms = channel.permissionsFor(interaction.user);
      const botMember = interaction.guild?.members.me;
      if (!botMember) {
        return false;
      }
      const botPerms = channel.permissionsFor(botMember);
      return (
        viewerPerms?.has(PermissionsBitField.Flags.ViewChannel) &&
        botPerms?.has([
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.EmbedLinks
        ])
      );
    })
    .slice(0, 25)
    .map((channel) => ({ label: channel.name, value: channel.id }));

  if (channelOptions.length === 0) {
    await interaction.update({
      content: "No allowlisted channels are configured. Ask a moderator to configure them.",
      components: []
    });
    return;
  }

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${FLOW_PREFIX}:${parsed.flowId}:channel`)
    .setPlaceholder("Pick a destination channel")
    .addOptions(channelOptions);

  const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
  await interaction.update({
    content: "Step 2/4: Choose where to post the Valentine.",
    components: [row]
  });
}

async function handleStringSelect(interaction: StringSelectMenuInteraction, context: AppContext) {
  const parsed = parseFlowCustomId(interaction.customId);
  if (!parsed) {
    return;
  }
  const flow = assertFlow(context, interaction.user.id, parsed.flowId, interaction);
  if (!flow) {
    return;
  }

  if (parsed.action === "channel") {
    updateFlow(context.db, parsed.flowId, { channelId: interaction.values[0] });

    const giftOptions = [{ label: "No gift", value: "none" }].concat(
      context.gifts.slice(0, 24).map((gift) => ({
        label: `${gift.emoji} ${gift.name}`,
        value: gift.id
      }))
    );

    const menu = new StringSelectMenuBuilder()
      .setCustomId(`${FLOW_PREFIX}:${parsed.flowId}:gift`)
      .setPlaceholder("Pick a gift")
      .addOptions(giftOptions);

    const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
    await interaction.update({
      content: "Step 3/4: Choose a gift (optional).",
      components: [row]
    });
    return;
  }

  if (parsed.action === "gift") {
    updateFlow(context.db, parsed.flowId, { giftType: interaction.values[0] });
    const modal = new ModalBuilder()
      .setCustomId(`${MODAL_PREFIX}:${parsed.flowId}:content`)
      .setTitle("Your Valentine message")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("content")
            .setLabel("Message")
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(1000)
            .setRequired(true)
        )
      );

    await interaction.showModal(modal);
  }
}

async function handleModalSubmit(interaction: ModalSubmitInteraction, context: AppContext) {
  const parsed = parseModalCustomId(interaction.customId);
  if (!parsed) {
    return;
  }
  const flow = assertFlow(context, interaction.user.id, parsed.flowId, interaction);
  if (!flow) {
    return;
  }
  const content = interaction.fields.getTextInputValue("content").trim();
  const updated = updateFlow(context.db, parsed.flowId, { content }) || flow;

  const giftLabel = getGiftLabel(context.gifts, updated.state.giftType);

  const confirmRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${FLOW_PREFIX}:${parsed.flowId}:confirm:send-anon`)
      .setLabel("Send anonymously")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`${FLOW_PREFIX}:${parsed.flowId}:confirm:send-reveal`)
      .setLabel("Send with identity")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${FLOW_PREFIX}:${parsed.flowId}:confirm:cancel`)
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Secondary)
  );

  await interaction.reply({
    content: `Step 4/4: Confirm your Valentine.\nGift: ${giftLabel}\nMessage: ${content}\nChoose how to send:`,
    components: [confirmRow],
    ephemeral: true
  });
}

async function handleConfirmButton(
  interaction: ButtonInteraction,
  context: AppContext,
  client: Client
) {
  const parsed = parseFlowCustomId(interaction.customId);
  if (!parsed || parsed.action !== "confirm") {
    return;
  }
  const flow = assertFlow(context, interaction.user.id, parsed.flowId, interaction);
  if (!flow) {
    return;
  }

  if (parsed.step === "cancel") {
    deleteFlow(context.db, parsed.flowId);
    await interaction.update({ content: "Valentine canceled.", components: [] });
    return;
  }

  if (!flow.state.recipientId || !flow.state.channelId || !flow.state.content) {
    await interaction.update({ content: "Flow is missing required information. Please start again.", components: [] });
    deleteFlow(context.db, parsed.flowId);
    return;
  }

  if (parsed.step !== "send-anon" && parsed.step !== "send-reveal") {
    await interaction.update({ content: "This action is no longer valid. Please start again.", components: [] });
    deleteFlow(context.db, parsed.flowId);
    return;
  }

  const banNotice = getBanNotice(context, interaction.user.id);
  if (banNotice) {
    deleteFlow(context.db, parsed.flowId);
    await interaction.update(banNotice);
    return;
  }

  await interaction.update({ content: "Sending your Valentine...", components: [] });

  const enabled = getEnabledState(context.db, context.config.enabled);
  if (!enabled) {
    await interaction.followUp({ content: "Cupid is currently disabled.", ephemeral: true });
    return;
  }

  try {
    const result = await sendCupidMessage({
      client,
      db: context.db,
      config: context.config,
      gifts: context.gifts,
      imagesRoot: context.imagesRoot,
      input: {
        guildId: flow.guildId,
        senderId: interaction.user.id,
        recipientId: flow.state.recipientId,
        channelId: flow.state.channelId,
        giftType: flow.state.giftType || "none",
        content: flow.state.content,
        revealSender: parsed.step === "send-reveal"
      },
      logger: context.logger
    });

    deleteFlow(context.db, parsed.flowId);

    await interaction.followUp({
      content:
        parsed.step === "send-reveal"
          ? `Sent! Your Valentine is live: ${result.messageUrl}`
          : `Sent! Your Valentine is live: ${result.messageUrl}\nMessage ID: ${result.internalMessageId}\nYou can reveal your identity later with \`/cupid reveal\` using message-id ${result.internalMessageId}.`,
      ephemeral: true
    });

    await interaction.deleteReply().catch(() => undefined);
  } catch (err) {
    deleteFlow(context.db, parsed.flowId);
    if (err instanceof Error && err.message === "You are banned from sending Valentines.") {
      const banNotice = getBanNotice(context, interaction.user.id);
      if (banNotice) {
        await interaction.followUp({ ...banNotice, ephemeral: true }).catch(() => undefined);
        return;
      }
    }
    throw err;
  }
}

async function handleReportButton(interaction: ButtonInteraction, context: AppContext) {
  const [, , messageId] = interaction.customId.split(":");
  const reportChannelId = context.config.modLogChannelId || context.config.errorChannelId;
  if (!reportChannelId) {
    await interaction.reply({ content: "Report received. Moderators have been notified.", ephemeral: true });
    return;
  }

  const reportChannel = await interaction.client.channels.fetch(reportChannelId).catch(() => null);
  if (isTextSendable(reportChannel)) {
    const sendable = reportChannel as TextSendableChannel;
    await sendable.send({
      content: `Report received for message ID ${messageId}. Reporter: <@${interaction.user.id}>. Link: ${interaction.message.url}`
    });
  }
  logAudit(context.db, interaction.user.id, "report_message", {
    messageId,
    reporterId: interaction.user.id,
    jumpLink: interaction.message.url
  });
  context.logger.info({ reporterId: interaction.user.id, messageId }, "Message reported");

  await interaction.reply({ content: "Report received. Moderators have been notified.", ephemeral: true });
}

function parseFlowCustomId(customId: string): { flowId: string; action: string; step?: string } | null {
  const parts = customId.split(":");
  if (parts.length < 4) {
    return null;
  }
  if (`${parts[0]}:${parts[1]}` !== FLOW_PREFIX) {
    return null;
  }
  const flowId = parts[2];
  const action = parts[3];
  if (!flowId || !action) {
    return null;
  }
  const step = parts[4];
  return { flowId, action, step };
}

function parseModalCustomId(customId: string): { flowId: string } | null {
  const parts = customId.split(":");
  if (parts.length < 3) {
    return null;
  }
  if (`${parts[0]}:${parts[1]}` !== MODAL_PREFIX) {
    return null;
  }
  const flowId = parts[2];
  if (!flowId) {
    return null;
  }
  return { flowId };
}

function assertFlow(
  context: AppContext,
  userId: string,
  flowId: string,
  interaction: Interaction
) {
  const flow = getFlow(context.db, flowId);
  if (!flow || flow.userId !== userId) {
    if (interaction.isRepliable()) {
      void interaction.reply({ content: "This flow is no longer available.", ephemeral: true });
    }
    return null;
  }
  if (isFlowExpired(flow)) {
    deleteFlow(context.db, flowId);
    if (interaction.isRepliable()) {
      void interaction.reply({ content: "This flow expired. Please start again.", ephemeral: true });
    }
    return null;
  }
  return flow;
}

function getBanNotice(context: AppContext, userId: string): { content: string; components: ActionRowBuilder<ButtonBuilder>[] } | null {
  const ban = context.db.get<{ userId: string }>("SELECT userId FROM bans WHERE userId = ?", [userId]);
  if (!ban) {
    return null;
  }
  const pending = getPendingAppeal(context.db, userId);
  if (pending) {
    return {
      content: "You have been blocked from using the bot. Your appeal is pending review.",
      components: []
    };
  }
  return {
    content:
      "You have been blocked from using the bot. If you want to appeal, click the button below or use `/cupid appeal`.",
    components: [buildAppealButtonRow()]
  };
}
