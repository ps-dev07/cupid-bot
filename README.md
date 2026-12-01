# CupidBot

CupidBot sends anonymous Valentine's Day messages and virtual gifts in Discord. It includes a private inbox, optional sender reveal, rate limits, and moderation tools.

## Run the bot

1. Install Node.js 24 or newer. If npm needs to build the SQLite module on your system, install Python 3 and a C++ build toolchain or use Docker.
2. Create an app in the [Discord Developer Portal](https://discord.com/developers/applications). Install it in a test server with the `bot` and `applications.commands` scopes. Give the bot **View Channels**, **Send Messages**, and **Embed Links** in its posting channels. Add **Attach Files** if you provide gift images.
3. Run these commands in the repository:

   ```sh
   npm ci
   cp .env.example .env
   cp config/config.example.json config/config.json
   ```

4. Set `DISCORD_TOKEN` in `.env`. Set `GUILD_ID` to your test server ID for guild command registration. Leave it blank to register globally. In `config/config.json`, add at least one Discord channel ID as a string in `allowChannelIds`. Enable Developer Mode in Discord to copy these IDs.
5. Run `npm run build && npm start`. Try `/cupid ping`, then `/cupid send` in an allowed channel. Use a dedicated Discord application because startup replaces its commands in the selected scope.

## Configure gifts and moderation

- Gifts work with their names and emoji. To add images, place your own PNG, JPEG, or WebP files under `Images/<gift-type>/`, such as `Images/flowers/`. Keep that folder out of Git.
- Set `moderatorRoleIds` to grant the bot's admin commands to specific roles. Members with **Manage Server** can also use them. Set `modLogChannelId` to a restricted moderation channel to receive reports and appeals. Set `errorChannelId` if you want a separate error channel.
- `/cupid inbox` lists received messages. Senders can use `/cupid reveal` to reveal their own identity on a message they sent. The local SQLite database stores message text and sender and recipient IDs so these features can work. Keep the database and its backups private.

## Docker

After setting up `.env` and `config/config.json`, run `mkdir -p Images`, then `docker compose up --build`. The configuration folder needs to be writable by the container's `node` user for changes made through admin commands. Compose stores SQLite data in the `cupidbot-data` volume. Local runs use `data/cupid.sqlite` by default.

## Development

Run `npm run build` and `npm test`.

## License

[MIT](LICENSE)
