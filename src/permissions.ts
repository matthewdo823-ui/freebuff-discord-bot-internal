import { PermissionFlagsBits, PermissionsBitField } from "discord.js";

const REQUIRED_PERMISSIONS = [
  { name: "Manage Channels", flag: PermissionFlagsBits.ManageChannels },
  { name: "Manage Roles", flag: PermissionFlagsBits.ManageRoles },
] as const;

export function getMissingPermissionNames(
  permissions: Pick<PermissionsBitField, "has">
): string[] {
  return REQUIRED_PERMISSIONS.filter(
    ({ flag }) => !permissions.has(flag)
  ).map(({ name }) => name);
}
