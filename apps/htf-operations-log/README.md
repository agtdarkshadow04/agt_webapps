# HTF Operations Log

> **AI Disclosure:** This software was created using generative AI.

> **Not ready to install.** The HTF Operations Log is moving into this suite. Until its version 2.0.0 is released, use
> [the current one](https://github.com/agtdarkshadow04/agt_htf_operations_log). [What has moved](docs/move.md) shows where we
> are.

The archive of the Hyades Travellers Foundation's operations logs. Everyone reads the published logs, and the AGT History App
gets them as a CSV at `/api/published-logs.csv`.

It runs completely locally with **Docker Compose**: a Fastify server with a SQLite database serves the public pages and
an admin dashboard. There are no cloud services and no third-party CDNs. The server makes no outbound requests, except
to AGT IAM while [AGT sign-in](#agt-sign-in) is on, and to [Discord](#discord) while announcements are on (both off by default).

## Installation

Requirements: Docker with the Compose plugin. In this folder:

```bash
cp config.example.yaml config.yaml
cp .env.example .env
```

Set a temporary `AGT_HTF_OPERATIONS_LOG_SETUP_PASSWORD` in `.env`, then start the app:

```bash
docker compose up -d --build
```

It is at `http://localhost:8083/`, over plain HTTP and on this host only. For other machines, put a TLS proxy in front:
[`deploy/Caddyfile.example`](deploy/Caddyfile.example) is a complete Caddy configuration. Set `server.trustProxy` in
`config.yaml` to the address the app sees the proxy connect from. Never expose the plain HTTP port itself.

## First run

1. Open `/admin`, enter the setup password, and choose the Admin's username and a new password.
2. Remove `AGT_HTF_OPERATIONS_LOG_SETUP_PASSWORD` from `.env` and restart with `docker compose up -d`.

## Reading

Everyone can search and filter the archive, open the page of a traveller or a civilization from any name, and see every log by year
in the **Timeline** or counted in the **Statistics**. While `site.publicUrl` is set, the footer has an Atom feed of the 50
most recently published logs (`/api/published-logs.atom`).

## Members

Everyone reads the published logs. Members with an account sign in on the public site:

| Role | What they can do |
| --- | --- |
| Traveller | Write logs, and propose changes to their published ones |
| Archivist | Also review and publish logs |
| Manager | Also edit published logs directly |

A log starts as a draft that only its author sees and that saves itself. **Submit for review** sends it to the Archivists, who find
it with **Moderation** above the archive and publish it, ask for changes with a note, or reject it. A published log changes through a
proposal that an Archivist accepts; until then, everyone reads the log as it was. Each step is in the log's history.
**Filters** above the archive finds a member's own logs and the logs in a status.

The Admin creates local members in the dashboard's **Members** tab. The Admin account is not a member. In the dashboard's
**Operations logs** tab, the Admin reads every log that is no draft, and can publish it, ask for changes, reject, unpublish or
delete it, but never edits one. The tab also shows the first rows of the published CSV.

### AGT sign-in

Members can also sign in with their AGT account. Register the app with AGT IAM, set `AGT_HTF_OPERATIONS_LOG_IAM_API_KEY` in `.env`
and the `iam` section in `config.yaml`, and turn on **AGT sign-in** in the settings. `iam.roleMap` says which AGT IAM
tier becomes which role.

## Discord

The app can announce each log in a Discord channel, once, when it is first published: its title, the start of its text, its dates,
place, significance, event type and reporting traveller, with a link. Whoever publishes a log can untick **Notify Discord**.
Publishing it again later never announces it again.

1. In Discord, create a webhook for the channel (**Edit Channel → Integrations → Webhooks**) and copy its URL.
2. Set it as `AGT_HTF_OPERATIONS_LOG_DISCORD_ANNOUNCE_WEBHOOK_URL` in `.env`, and `site.publicUrl` in `config.yaml`, which the
   links need. Restart. A value that is no webhook URL stops the server.
3. Turn the announcements on in the dashboard's **Settings** tab, or with `discord.announce.enabled` in `config.yaml`.
4. In the **Discord** tab, **Send a test message**.

Messages are sent within a minute. One that Discord does not take is tried up to 5 times, and then listed in the **Discord** tab
with its reason. A log that is unpublished or deleted before its message is sent is not announced. Turning the announcements off
gives up what waits, and so does a restore, so old news is never posted. The webhook URL is never logged, backed up or shown.

## Configuration

[`config.example.yaml`](config.example.yaml) lists every key of `config.yaml` with its default. What `config.yaml` sets
cannot be changed in the dashboard. Secrets are in `.env` only.

## Backup and restore

The dashboard's **Backup & restore** tab downloads everything (data, settings and images) as one ZIP file, and restores
one. A backup holds password hashes: keep it private. Before every restore the app saves a backup of its own in
`backups/` in the data directory.

## Development

See the [suite's README](../../README.md#development). In this folder:

```bash
npm run dev:server  # the server on 127.0.0.1:8083, with data in ./data/
npm run dev         # the pages on :5173, with the API of :8083
npm run check       # lint, tests and build
npm run test:e2e    # browser tests
```

Licensed under the [MIT License](LICENSE).
