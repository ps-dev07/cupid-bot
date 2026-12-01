import { SlashCommandBuilder } from "discord.js";

export function buildCupidCommand() {
  return new SlashCommandBuilder()
    .setName("cupid")
    .setDescription("Send anonymous Valentine's messages")
    .addSubcommand((sub) =>
      sub.setName("send").setDescription("Send an anonymous Valentine")
    )
    .addSubcommand((sub) =>
      sub.setName("inbox").setDescription("View your received Valentines")
    )
    .addSubcommand((sub) =>
      sub.setName("stats").setDescription("View your Valentine stats")
    )
    .addSubcommand((sub) =>
      sub.setName("ping").setDescription("Check bot status and latency")
    )
    .addSubcommand((sub) =>
      sub.setName("appeal").setDescription("Appeal a ban from using Cupid")
    )
    .addSubcommand((sub) =>
      sub
        .setName("reveal")
        .setDescription("Reveal your identity on a sent Valentine")
        .addStringOption((opt) =>
          opt
            .setName("message-id")
            .setDescription("Internal message ID from the Valentine footer")
            .setRequired(true)
        )
    )
    .addSubcommandGroup((group) =>
      group
        .setName("admin")
        .setDescription("Moderator tools")
        .addSubcommand((sub) =>
          sub.setName("status").setDescription("View bot status and config")
        )
        .addSubcommand((sub) =>
          sub.setName("enable").setDescription("Enable the bot")
        )
        .addSubcommand((sub) =>
          sub.setName("disable").setDescription("Disable the bot")
        )
        .addSubcommand((sub) =>
          sub
            .setName("ban-user").setDescription("Ban a user from sending")
            .addUserOption((opt) =>
              opt.setName("user").setDescription("User to ban").setRequired(true)
            )
            .addStringOption((opt) =>
              opt.setName("reason").setDescription("Reason").setRequired(true)
            )
        )
        .addSubcommand((sub) =>
          sub
            .setName("ban-message").setDescription("Ban sender by message ID")
            .addStringOption((opt) =>
              opt
                .setName("message-id")
                .setDescription("Internal message ID")
                .setRequired(true)
            )
            .addStringOption((opt) =>
              opt.setName("reason").setDescription("Reason").setRequired(true)
            )
        )
        .addSubcommand((sub) =>
          sub
            .setName("unban").setDescription("Unban a user")
            .addUserOption((opt) =>
              opt.setName("user").setDescription("User to unban").setRequired(true)
            )
        )
        .addSubcommand((sub) =>
          sub
            .setName("config-view")
            .setDescription("View current config")
        )
        .addSubcommand((sub) =>
          sub
            .setName("config-allow-channel")
            .setDescription("Add or remove allowlisted channel")
            .addStringOption((opt) =>
              opt
                .setName("action")
                .setDescription("add/remove")
                .setRequired(true)
                .addChoices(
                  { name: "add", value: "add" },
                  { name: "remove", value: "remove" }
                )
            )
            .addChannelOption((opt) =>
              opt
                .setName("channel")
                .setDescription("Channel to update")
                .setRequired(true)
            )
        )
        .addSubcommand((sub) =>
          sub.setName("stats").setDescription("View global stats")
        )
    );
}
