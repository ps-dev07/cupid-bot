import {
  EmbedBuilder,
  PermissionsBitField,
  type ChatInputCommandInteraction,
  type Client
} from "discord.js";
import type { AppContext } from "../client";
import { getEnabledState, setEnabledState } from "../../services/configState";
import { logAudit } from "../../services/auditLogger";
import { saveConfig } from "../../config/config";
import { isTextSendable } from "../../utils/discord";

export async function handleAdminCommand(options: {
  interaction: ChatInputCommandInteraction;
  client: Client;
  context: AppContext;
}) {
  const { interaction, context } = options;
  if (!interaction.guildId) {
    await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true });
    return;
  }

  if (!isModerator(interaction, context)) {
    await interaction.reply({ content: "You do not have permission to use this command.", ephemeral: true });
    return;
  }

  const sub = interaction.options.getSubcommand();

  if (sub === "status") {
    const enabled = getEnabledState(context.db, context.config.enabled);
    const totalMessages =
      context.db.get<{ total: number }>("SELECT COUNT(*) as total FROM messages")?.total || 0;
    const totalBans = context.db.get<{ total: number }>("SELECT COUNT(*) as total FROM bans")?.total || 0;
    const embed = new EmbedBuilder()
      .setTitle("Cupid Status")
      .addFields(
        { name: "Enabled", value: enabled ? "Yes" : "No", inline: true },
        { name: "Allowlisted Channels", value: context.config.allowChannelIds.join(", ") || "None" }
      )
      .addFields({
        name: "Error Channel",
        value: context.config.errorChannelId || "Not set",
        inline: true
      })
      .addFields({
        name: "Mod Log Channel",
        value: context.config.modLogChannelId || "Not set",
        inline: true
      })
      .addFields(
        { name: "Total Messages", value: String(totalMessages), inline: true },
        { name: "Total Bans", value: String(totalBans), inline: true }
      );

    await interaction.reply({ embeds: [embed], ephemeral: true });
    return;
  }

  if (sub === "enable" || sub === "disable") {
    const enabled = sub === "enable";
    setEnabledState(context.db, enabled);
    logAudit(context.db, interaction.user.id, "bot_toggle", { enabled });
    context.logger.info({ actorId: interaction.user.id, enabled }, "Bot toggle");
    await interaction.reply({ content: `Cupid is now ${enabled ? "enabled" : "disabled"}.`, ephemeral: true });
    return;
  }

  if (sub === "ban-user") {
    const user = interaction.options.getUser("user", true);
    const reason = interaction.options.getString("reason", true);
    context.db.run(
      "INSERT INTO bans (userId, reason, createdAt, createdBy) VALUES (?, ?, ?, ?) ON CONFLICT(userId) DO UPDATE SET reason = excluded.reason, createdAt = excluded.createdAt, createdBy = excluded.createdBy",
      [user.id, reason, Date.now(), interaction.user.id]
    );
    logAudit(context.db, interaction.user.id, "ban_user", { userId: user.id, reason });
    context.logger.info({ actorId: interaction.user.id, userId: user.id }, "User banned");
    await interaction.reply({ content: `Banned ${user.tag}.`, ephemeral: true });
    return;
  }

  if (sub === "ban-message") {
    const messageId = interaction.options.getString("message-id", true);
    const reason = interaction.options.getString("reason", true);
    const row = context.db.get<{ senderId: string }>("SELECT senderId FROM messages WHERE id = ?", [messageId]);
    if (!row) {
      await interaction.reply({ content: "Message ID not found.", ephemeral: true });
      return;
    }
    context.db.run(
      "INSERT INTO bans (userId, reason, createdAt, createdBy) VALUES (?, ?, ?, ?) ON CONFLICT(userId) DO UPDATE SET reason = excluded.reason, createdAt = excluded.createdAt, createdBy = excluded.createdBy",
      [row.senderId, reason, Date.now(), interaction.user.id]
    );
    logAudit(context.db, interaction.user.id, "ban_message", { messageId, senderId: row.senderId, reason });
    context.logger.info({ actorId: interaction.user.id, senderId: row.senderId, messageId }, "Message sender banned");
    await interaction.reply({ content: "Sender banned.", ephemeral: true });
    return;
  }

  if (sub === "unban") {
    const user = interaction.options.getUser("user", true);
    context.db.run("DELETE FROM bans WHERE userId = ?", [user.id]);
    logAudit(context.db, interaction.user.id, "unban_user", { userId: user.id });
    context.logger.info({ actorId: interaction.user.id, userId: user.id }, "User unbanned");
    await interaction.reply({ content: `Unbanned ${user.tag}.`, ephemeral: true });
    return;
  }

  if (sub === "config-view") {
    await interaction.reply({
      content: `\n\`\`\`json\n${JSON.stringify(context.config, null, 2)}\n\`\`\``,
      ephemeral: true
    });
    return;
  }

  if (sub === "config-allow-channel") {
    const action = interaction.options.getString("action", true);
    const channel = interaction.options.getChannel("channel", true);
    if (!isTextSendable(channel)) {
      await interaction.reply({ content: "Channel must be text-based.", ephemeral: true });
      return;
    }
    const allowlist = new Set(context.config.allowChannelIds);
    if (action === "add") {
      allowlist.add(channel.id);
    } else {
      allowlist.delete(channel.id);
    }
    context.config.allowChannelIds = Array.from(allowlist);
    saveConfig(context.configPath, context.config);
    logAudit(context.db, interaction.user.id, "config_allow_channel", { action, channelId: channel.id });
    context.logger.info({ actorId: interaction.user.id, action, channelId: channel.id }, "Allowlist updated");
    await interaction.reply({ content: `Allowlist updated (${action}).`, ephemeral: true });
    return;
  }

  if (sub === "stats") {
    const totalMessages = context.db.get<{ total: number }>("SELECT COUNT(*) as total FROM messages")?.total || 0;
    const totalUsers = context.db.get<{ total: number }>("SELECT COUNT(*) as total FROM user_stats")?.total || 0;

    const busiest = context.db.all<{ destinationChannelId: string; total: number }>(
      "SELECT destinationChannelId, COUNT(*) as total FROM messages GROUP BY destinationChannelId ORDER BY total DESC LIMIT 5"
    );
    const giftDist = context.db.all<{ giftType: string; total: number }>(
      "SELECT giftType, COUNT(*) as total FROM messages GROUP BY giftType ORDER BY total DESC"
    );
    const daily = context.db.all<{ day: string; total: number }>(
      "SELECT strftime('%Y-%m-%d', createdAt / 1000, 'unixepoch') as day, COUNT(*) as total FROM messages GROUP BY day ORDER BY day DESC LIMIT 7"
    );

    const embed = new EmbedBuilder()
      .setTitle("Cupid Stats")
      .addFields(
        { name: "Total Messages", value: String(totalMessages), inline: true },
        { name: "Total Users", value: String(totalUsers), inline: true }
      )
      .addFields({
        name: "Busiest Channels",
        value: formatList(busiest.map((row) => `${row.destinationChannelId}: ${row.total}`))
      })
      .addFields({
        name: "Gift Distribution",
        value: formatList(giftDist.map((row) => `${row.giftType || "none"}: ${row.total}`))
      })
      .addFields({
        name: "Daily Messages",
        value: formatList(daily.map((row) => `${row.day}: ${row.total}`))
      });

    await interaction.reply({ embeds: [embed], ephemeral: true });
  }
}

function isModerator(interaction: ChatInputCommandInteraction, context: AppContext): boolean {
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

function formatList(items: string[]): string {
  if (items.length === 0) {
    return "No data.";
  }
  return items.join("\n");
}
