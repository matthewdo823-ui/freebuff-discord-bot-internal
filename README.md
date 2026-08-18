# Discord Private Channels Bot

This bot creates a private text channel for each non-bot member of one Discord server.

Each channel is visible to:
- You (`OWNER_USER_ID`)
- That member
- The bot

Everyone else is denied access.

## Features

- `/setup-private-channels` — bulk-create channels for current members
- `/private-channel @member` — create/find one member's channel
- `/delete-private-channel @member` — delete one member's channel
- Automatically creates a channel when a new member joins
- Keeps a JSON mapping of Discord user IDs → channel IDs
- Does not delete a channel when a member leaves, so history is preserved

## 1. Requirements

Install Node.js 20+.

Then:

```bash
npm install
```

## 2. Create the Discord application

Go to the Discord Developer Portal and create an application.

Create a Bot under the application and copy the bot token.

You also need:
- Application ID → `CLIENT_ID`
- Your Discord user ID → `OWNER_USER_ID`
- Server ID → `GUILD_ID`

Enable the **Server Members Intent** under Bot → Privileged Gateway Intents.

## 3. Bot permissions

Invite the bot with these permissions:

- View Channels
- Send Messages
- Read Message History
- Manage Channels

Do NOT give it Administrator.

The bot's role must be high enough in the server's role hierarchy to manage the channels it creates.

## 4. Configure environment

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Fill in:

```env
DISCORD_TOKEN=...
CLIENT_ID=...
GUILD_ID=...
OWNER_USER_ID=...
```

## 5. Register slash commands

```bash
npm run register
```

## 6. Start

Development:

```bash
npm run dev
```

Production:

```bash
npm run build
npm start
```

## 7. First setup

Once the bot is online, run:

```text
/setup-private-channels
```

It will create a `🔒 Private Chats` category and one private channel for every non-bot member except the owner.

Example:

```text
🔒 Private Chats
├── creator-alice
├── creator-bob
├── creator-charlie
└── creator-dan
```

## Notes

The bot stores channel mappings in:

```text
data/channels.json
```

Back up that file if you are hosting the bot on a server.

If you want channels automatically deleted when someone leaves, change the `GuildMemberRemove` handler in `src/index.ts`.
# freebuff-discord-bot-internal
