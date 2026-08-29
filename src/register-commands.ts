import {
  REST,
  Routes,
  SlashCommandBuilder,
} from "discord.js";
import { config } from "./config.js";

const commands = [
  new SlashCommandBuilder()
    .setName("setup-private-channels")
    .setDescription("Create a private channel for every current non-bot member."),

  new SlashCommandBuilder()
    .setName("private-channel")
    .setDescription("Create or find a private channel for one member.")
    .addUserOption((option) =>
      option
        .setName("member")
        .setDescription("The member who should have access.")
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName("delete-private-channel")
    .setDescription("Delete a member's private channel.")
    .addUserOption((option) =>
      option
        .setName("member")
        .setDescription("The member whose private channel should be deleted.")
        .setRequired(true)
    ),
].map((command) => command.toJSON());

const rest = new REST({ version: "10" }).setToken(config.token);

await rest.put(
  Routes.applicationGuildCommands(config.clientId, config.guildId),
  { body: commands }
);

console.log("Slash commands registered.");
