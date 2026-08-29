import {
  ChannelType,
  Guild,
  GuildMember,
  OverwriteResolvable,
  PermissionFlagsBits,
  TextChannel,
  User,
} from "discord.js";
import { config } from "./config.js";
import { allChannels, getChannel, removeChannel, setChannel } from "./store.js";

const MANAGER_ROLE_NAME = "manager";

function findManagerRole(guild: Guild) {
  return guild.roles.cache.find(
    (role) => role.name.toLowerCase() === MANAGER_ROLE_NAME
  );
}

function slugify(input: string): string {
  const clean = input
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 70);

  return clean || "member";
}

const MAX_CHANNELS_PER_CATEGORY = 50;

function escapeRegex(input: string) {
  return input.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
}

// Permissions the bot keeps on its own overwrite. Manage Roles is deliberately
// absent: Discord rejects channel creation (50013) when a non-administrator bot
// tries to grant Manage Roles through a permission overwrite.
const BOT_OVERWRITE_ALLOW = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory,
];

function isCategoryFullError(error: unknown) {
  const raw = (error as { rawError?: { errors?: Record<string, unknown> } })?.rawError;
  return (
    (error as { code?: number })?.code === 50035 &&
    JSON.stringify(raw?.errors ?? {}).includes("CHANNEL_PARENT_MAX_CHANNELS")
  );
}

async function createCategory(guild: Guild, existingNames: string[]) {
  const baseName = config.categoryName;
  const re = new RegExp(`^${escapeRegex(baseName)}\\s*(?:#?)(\\d+)?$`);

  let maxIndex = 0;
  for (const name of existingNames) {
    const m = name.match(re);
    if (m) {
      const idx = m[1] ? parseInt(m[1], 10) : 1;
      if (!isNaN(idx) && idx > maxIndex) maxIndex = idx;
    }
  }

  const nextIndex = maxIndex + 1;
  const newName = nextIndex > 1 ? `${baseName} ${nextIndex}` : baseName;

  return guild.channels.create({
    name: newName,
    type: ChannelType.GuildCategory,
    permissionOverwrites: [
      {
        id: guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: guild.members.me!.id,
        allow: BOT_OVERWRITE_ALLOW,
      },
    ],
  });
}

async function getOrCreateCategory(guild: Guild, skipCategoryIds: Set<string> = new Set()) {
  const baseName = config.categoryName;
  const botMember = guild.members.me;

  if (!botMember) {
    throw new Error("Bot member is not available in this guild.");
  }
  if (!botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
    throw new Error("Bot is missing the Manage Channels permission in this server.");
  }

  // Refresh from the API: a stale cache makes the child counts below wrong.
  const channels = await guild.channels.fetch();

  const categories = [...channels.values()].filter(
    (c): c is NonNullable<typeof c> =>
      !!c && c.type === ChannelType.GuildCategory && c.name.startsWith(baseName)
  );

  for (const cat of categories) {
    if (skipCategoryIds.has(cat.id)) continue;

    // The bot must be able to see and manage the category to create children in it.
    const botPerms = botMember.permissionsIn(cat);
    if (!botPerms.has(PermissionFlagsBits.ViewChannel) || !botPerms.has(PermissionFlagsBits.ManageChannels)) {
      continue;
    }

    const childCount = [...channels.values()].filter((ch) => ch?.parentId === cat.id).length;
    if (childCount < MAX_CHANNELS_PER_CATEGORY) return cat;
  }

  return createCategory(guild, categories.map((c) => c.name));
}

function channelName(member: GuildMember) {
  const base = slugify(member.displayName || member.user.username);
  return `creator-${base}`.slice(0, 100);
}

async function findExistingChannel(guild: Guild, userId: string) {
  const saved = getChannel(userId);
  if (!saved) return undefined;

  const channel = await guild.channels.fetch(saved.channelId).catch(() => null);
  if (channel?.type === ChannelType.GuildText) return channel;

  removeChannel(userId);
  return undefined;
}

export async function createPrivateChannel(guild: Guild, member: GuildMember): Promise<TextChannel> {
  const existing = await findExistingChannel(guild, member.id);
  if (existing) return existing;

  const botMember = guild.members.me;
  if (!botMember) {
    throw new Error("Bot member is not available in this guild.");
  }
  if (!botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
    throw new Error("Bot is missing the Manage Channels permission in this server.");
  }

  const botOverwriteAllow = BOT_OVERWRITE_ALLOW;

  const overwrites: OverwriteResolvable[] = [
    {
      id: guild.roles.everyone.id,
      deny: [PermissionFlagsBits.ViewChannel],
    },
    {
      id: botMember.id,
      allow: botOverwriteAllow,
    },
    {
      id: config.ownerUserId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    },
    {
      id: member.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    },
  ];

  const managerRole = findManagerRole(guild);
  if (managerRole) {
    overwrites.push({
      id: managerRole.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
      ],
    });
  }

  const skipCategoryIds = new Set<string>();
  let channel: TextChannel | undefined;

  // A category can hold 50 channels; if the one we picked filled up (or was
  // already full), skip it and roll over into the next category.
  for (let attempt = 0; attempt < 3 && !channel; attempt++) {
    const category = await getOrCreateCategory(guild, skipCategoryIds);

    try {
      channel = await guild.channels.create({
        name: channelName(member),
        type: ChannelType.GuildText,
        parent: category.id,
        permissionOverwrites: overwrites,
        topic: `Private creator channel for ${member.user.tag} (${member.id})`,
      });
    } catch (error) {
      if (!isCategoryFullError(error)) throw error;
      skipCategoryIds.add(category.id);
    }
  }

  if (!channel) {
    throw new Error(`Could not find a category with room for ${member.user.tag}'s channel.`);
  }

  setChannel(member.id, channel.id);

  await channel.send(
    `👋 Private channel for **${member.displayName}**.\n\n` +
    `Only you, <@${config.ownerUserId}>, and this bot can see this channel.`
  );

  return channel;
}

export async function ensurePrivateChannelForUser(guild: Guild, user: User) {
  const member = await guild.members.fetch(user.id);
  return createPrivateChannel(guild, member);
}

export async function syncManagerRoleAccess(guild: Guild) {
  const managerRole = findManagerRole(guild);
  const botMember = guild.members.me;

  if (!managerRole) {
    return { hasRole: false, canManageRoles: false, updated: 0, skipped: 0, failed: 0 };
  }
  if (!botMember || !botMember.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return { hasRole: true, canManageRoles: false, updated: 0, skipped: allChannels().length, failed: 0 };
  }

  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const record of allChannels()) {
    const channel = await guild.channels.fetch(record.channelId).catch(() => null);
    if (channel?.type !== ChannelType.GuildText) {
      skipped++;
      continue;
    }

    try {
      await channel.permissionOverwrites.edit(managerRole.id, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true,
      });
      updated++;
    } catch (error) {
      failed++;
      console.error(`Could not grant Manager role access to #${channel.name}:`, error);
    }
  }

  return { hasRole: true, canManageRoles: true, updated, skipped, failed };
}

export async function deletePrivateChannel(guild: Guild, userId: string) {
  const saved = getChannel(userId);
  if (!saved) return false;

  const channel = await guild.channels.fetch(saved.channelId).catch(() => null);
  if (channel) await channel.delete("Private channel removed by owner");

  removeChannel(userId);
  return true;
}
