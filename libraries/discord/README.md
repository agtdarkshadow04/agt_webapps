# `@agt/discord`

Messages to Discord channels through webhooks. A message is queued in the same data write as the event that causes it, and
sent later, with a limited number of tries. Webhook addresses are secrets in `.env`.

An app names its webhooks once and passes that list to `discordSection()`, `discordSettings()` and
`readDiscordWebhooks()`. It adds:

- `resolveDiscord()` to its configuration, and `DISCORD_SCHEMA` to its schema's `libraries`;
- `giveUpRestoredMessages()` and `logDiscordUnavailable()` to its definition, and a `discord` tag to its API document;
- the code and strings of `lib/` to its dashboard's, and `discordTab()` to its tabs.

It describes its messages in one `DiscordMessages`, for `discordRoutes()` and `scheduleDiscordSender()`, queues each with
`queueDiscordMessage()`, and calls `deleteDiscordMessages()` when it deletes the content for good.

A message holds only what a visitor may read. A message to staff about anything else has at most its kind, level, category
and a link. The app's README lists every message. Tests use the fake Discord of `testing/`, never the real one.
