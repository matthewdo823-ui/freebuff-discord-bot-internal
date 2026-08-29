import {
  Client,
  DiscordAPIError,
  Events,
  GatewayIntentBits,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import { config } from "./config.js";
import {
  createPrivateChannel,
  deletePrivateChannel,
  ensurePrivateChannelForUser,
  syncManagerRoleAccess,
} from "./privateChannels.js";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
  ],
});

function isOwner(userId: string) {
  return userId === config.ownerUserId;
}

function isIgnorableInteractionError(error: unknown) {
  return (
    error instanceof DiscordAPIError &&
    (error.code === 10062 || error.code === 40060)
  );
}

async function safeReply(interaction: { reply: (options: any) => Promise<any>; deferred: boolean; replied: boolean; editReply: (message: string) => Promise<any>; }, content: string) {
  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(content);
      return;
    }

    await interaction.reply({
      content,
      flags: MessageFlags.Ephemeral,
    });
  } catch (error) {
    if (!isIgnorableInteractionError(error)) {
      throw error;
    }
  }
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);

  const guild = await readyClient.guilds.fetch(config.guildId);
  const me = await guild.members.fetch(readyClient.user.id);

  if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) {
    console.error(
      "ERROR: The bot needs the Manage Channels permission in your server to create private channels."
    );
  }
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    console.warn(
      "WARNING: The bot is missing the Manage Roles permission, so manager-role access sync will be skipped."
    );
  }

  console.log(`Connected to server: ${guild.name}`);

  const managerSync = await syncManagerRoleAccess(guild).catch((error) => {
    console.error("Manager role sync failed unexpectedly:", error);
    return { hasRole: false, canManageRoles: false, updated: 0, skipped: 0, failed: 0 };
  });
  if (!managerSync.hasRole) {
    console.log(`No role named "Manager" found; skipping manager-role access sync.`);
  } else if (!managerSync.canManageRoles) {
    console.log(
      "Manager role found, but the bot lacks Manage Roles permission; skipping manager-role access sync."
    );
  } else {
    console.log(
      `Manager role access synced: ${managerSync.updated} channel(s) updated` +
      (managerSync.skipped ? `, ${managerSync.skipped} skipped` : "") +
      (managerSync.failed ? `, ${managerSync.failed} failed (see errors above)` : "")
    );
  }
});

client.on(Events.GuildMemberAdd, async (member) => {
  if (member.user.bot) return;

  try {
    await createPrivateChannel(member.guild, member);
    console.log(`Created private channel for ${member.user.tag}`);
  } catch (error) {
    console.error(`Could not create private channel for ${member.user.tag}:`, error);
  }
});

client.on(Events.GuildMemberRemove, async (member) => {
  // Intentionally does NOT delete the channel.
  // This keeps creator history if someone leaves and later rejoins.
  console.log(`${member.user.tag} left; private channel was kept.`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (!isOwner(interaction.user.id)) {
    await safeReply(interaction, "❌ You are not authorized to use this command.");
    return;
  }

  const guild = interaction.guild;
  if (!guild) {
    await interaction.reply({ content: "This command must be used in a server.", ephemeral: true });
    return;
  }

  try {
    if (interaction.commandName === "private-channel") {
      const user = interaction.options.getUser("member", true);

      if (user.bot) {
        await safeReply(interaction, "❌ I won't create private creator channels for bots.");
        return;
      }

      const channel = await ensurePrivateChannelForUser(guild, user);

      await safeReply(interaction, `✅ ${user} → <#${channel.id}>`);
      return;
    }

    if (interaction.commandName === "setup-private-channels") {
      try {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      } catch (error) {
        if (!isIgnorableInteractionError(error)) {
          throw error;
        }
        return;
      }

      await guild.members.fetch();

      const members = guild.members.cache.filter(
        (member) =>
          !member.user.bot &&
          member.id !== config.ownerUserId
      );

      let created = 0;
      let alreadyExisted = 0;
      let failed = 0;

      for (const member of members.values()) {
        try {
          const before = await guild.channels.fetch(
            (await import("./store.js")).getChannel(member.id)?.channelId ?? ""
          ).catch(() => null);

          const channel = await createPrivateChannel(guild, member);

          if (before) alreadyExisted++;
          else if (channel) created++;
        } catch (error) {
          failed++;
          console.error(`Failed for ${member.user.tag}:`, error);
        }
      }

      await interaction.editReply(
        `✅ Setup complete.\n\n` +
        `Created: **${created}**\n` +
        `Already existed: **${alreadyExisted}**\n` +
        `Failed: **${failed}**`
      );
      return;
    }

    if (interaction.commandName === "delete-private-channel") {
      const user = interaction.options.getUser("member", true);
      const deleted = await deletePrivateChannel(guild, user.id);

      await safeReply(
        interaction,
        deleted
          ? `🗑️ Deleted ${user}'s private channel.`
          : `ℹ️ No saved private channel exists for ${user}.`
      );
      return;
    }
  } catch (error) {
    console.error(error);

    const message = "❌ Something went wrong. Check the bot console.";
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(message).catch((error) => {
        if (!isIgnorableInteractionError(error)) {
          console.error("Failed to edit timed-out interaction reply:", error);
        }
      });
    } else {
      await interaction.reply({ content: message, flags: MessageFlags.Ephemeral }).catch((error) => {
        if (!isIgnorableInteractionError(error)) {
          console.error("Failed to reply to interaction:", error);
        }
      });
    }
  }
});

client.login(config.token);
