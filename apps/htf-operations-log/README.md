# HTF Operations Log

> **AI Disclosure:** This software was created using generative AI.

> **Beta.** Version 2 is being tested. Live sites stay on [version 1](https://github.com/agtdarkshadow04/agt_htf_operations_log) until 2.0.0 is
> released. To test version 2 with a copy of your data, follow [A trial beside the live site](#a-trial-beside-the-live-site).

The archive of the Hyades Travellers Foundation's operations logs. Everyone reads the published logs, and the AGT History App
gets them as a CSV at `/api/published-logs.csv`.

It runs completely locally with **Docker Compose**: a Fastify server with a SQLite database serves the public pages and
an admin dashboard. There are no cloud services and no third-party CDNs. The server makes no outbound requests, except
to AGT IAM while [AGT sign-in](#agt-sign-in) is on, and to [Discord](#discord) while announcements are on (both off by default).

## Installation

Requirements: Docker with the Compose plugin. Installations run released versions, never `main`. Replace
`htf-operations-log-vX.Y.Z` with one from the [releases page](https://github.com/agtdarkshadow04/agt_webapps/releases):

```bash
git clone https://github.com/agtdarkshadow04/agt_webapps.git
cd agt_webapps
git checkout htf-operations-log-vX.Y.Z
cd apps/htf-operations-log
```

```bash
cp config.example.yaml config.yaml
cp .env.example .env
```

Set a temporary `AGT_HTF_OPERATIONS_LOG_SETUP_PASSWORD` in `.env`, then start the app:

```bash
docker compose up -d
```

This downloads the image of this version, for computers with an x86-64 processor. `docker compose up -d --build` builds it from
this folder instead, on any.

It is at `http://localhost:8083/`, over plain HTTP and on this host only. For other machines, put a TLS proxy in front:
[`deploy/Caddyfile.example`](deploy/Caddyfile.example) is a complete Caddy configuration. Set `server.trustProxy` in
`config.yaml` to the address the app sees the proxy connect from. Never expose the plain HTTP port itself.

### Upgrading

Read the **Upgrade notes** in [`CHANGELOG.md`](CHANGELOG.md), and download a backup. Coming from version 1, follow those notes.
Otherwise, in this folder:

```bash
git fetch --tags
git checkout htf-operations-log-vX.Y.Z
docker compose up -d
```

### Going back

An older version can't open the data of a newer one. Changes made since the upgrade are lost.

1. Stop the app with `docker compose down`, and check out the tag you had. For version 1, go to its old folder instead.
2. Move the newer data aside. Nothing is deleted:

   ```bash
   docker compose run --build --rm --no-deps --entrypoint sh htf-operations-log -c 'mkdir -p /app/data/rollback && mv /app/data/*.sqlite* /app/data/rollback/'
   ```

3. Set `AGT_HTF_OPERATIONS_LOG_SETUP_PASSWORD` in `.env` again, and start the app with `docker compose up -d --build`.
4. Create any Admin account at `/admin` and restore the backup from before the upgrade. It brings the real one back.
5. Remove the setup password from `.env` and restart.

### A trial beside the live site

The trial has its own port and data, so the live site keeps running and is not touched. Don't follow the upgrade notes
for it: they move the live data. It needs Docker Compose 2.24 or newer.

1. Download a backup from the live site. Clone this repository as in [Installation](#installation), and make the two files with
   `cp`.
2. In `.env`, set only `AGT_HTF_OPERATIONS_LOG_SETUP_PASSWORD`. Without the other values, the trial contacts neither AGT IAM nor
   Discord, and AGT members cannot sign in to it. In `config.yaml`, set `site.publicUrl` to the live site's address, so that the
   published CSV can be compared.
3. In the `apps/htf-operations-log` folder, start it:

   ```bash
   docker compose -p htf-trial -f docker-compose.yml -f trial.yml up -d
   ```

4. Open `http://localhost:8183/admin` in a **private window**. A normal one could sign you out of the live site if that runs on
   the same computer. Create any Admin account, restore the backup in **Backup & restore**, and sign in with the Admin account
   of the live site.
5. Compare it with the live site. [`CHANGELOG.md`](CHANGELOG.md) lists what differs on purpose. To see it as each role, create local
   members in the **Members** tab.
6. For the next beta, download a backup of the trial, check out the new tag and repeat step 3: the data stays.
7. When you are done, delete the trial with its data:

   ```bash
   docker compose -p htf-trial -f docker-compose.yml -f trial.yml down -v
   ```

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

What a member changes in a log that others already have, or writes for a proposed change, saves itself as a private draft. Nobody else
sees it, not even the Admin, until **Save** or **Submit the revision**. **My drafts** in the header lists these drafts while there are any,
and **Discard the draft** throws one away. If somebody else changed the log meanwhile, the page shows what differs before one version
replaces the other. Deleting a member deletes their private drafts.

The Admin creates local members in the dashboard's **Members** tab, and can change their usernames there. The Admin account is not a member. In the dashboard's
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
`backups/` in the data directory. The logs of the server are not in a backup, and an image deleted now is still in older ones.
`config.yaml` is in the backup for reading only: a restore never changes it.

## Server log and audit log

The dashboard shows what the server did (kept for 30 days) and who changed what (kept for a year). Both can be exported, and the
settings change how long they are kept. The audit log has the names of accounts, but no passwords, texts, notes or IP addresses:
instead of an address, it stores a code made from it with a secret key.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| The server does not start | `docker compose logs htf-operations-log` names the reason, such as an unknown key in `config.yaml` |
| The Admin's password is lost | Restore a backup whose password you know. Otherwise stop the app, run `DELETE FROM admin; DELETE FROM sessions;` in `agt-htf-operations-log.sqlite` with the `sqlite3` tool, and set the setup password again |
| "Maintenance in progress" does not go away | A restore failed. In the same browser, restore the backup that the server log names, or put it back [by hand](#putting-a-backup-back-by-hand) |
| The server does not start after a restore | The restore was interrupted. Put the backup that the log names back [by hand](#putting-a-backup-back-by-hand) |
| A member can't sign in | Look in the **Members** tab whether they are active, and whether their account is a local or an AGT one |

## Development

See the [suite's README](../../README.md#development). In this folder:

```bash
npm run dev:server  # the server on 127.0.0.1:8083, with data in ./data/
npm run dev         # the pages on :5173, with the API of :8083
npm run check       # lint, tests and build
npm run test:e2e    # browser tests
```

### Putting a backup back by hand

Before a restore, the app saves its data as a backup in `backups/` in the data directory. With the name of that backup in place of
`<file>`, this puts it back. Nothing is deleted: the data that was there moves to `broken/`.

```bash
docker compose down
docker run --rm -v agt_htf_operations_log_htf-operations-log-data:/data busybox sh -c 'cd /data && mkdir broken && mv agt-htf-operations-log.sqlite* uploads broken/; unzip backups/<file> -d restored && mkdir -p restored/uploads && mv restored/database.sqlite agt-htf-operations-log.sqlite && mv restored/uploads uploads && rm -r restored && chown -R 1000:1000 agt-htf-operations-log.sqlite uploads && rm restore-failed.json'
docker compose up -d
```

## Credits

The app bundles these fonts unmodified: **NMS Futura** by NMSCD ([SIL Open Font License 1.1](../../core/public/fonts/NMSFuturaProBook-OFL.txt)),
**NMS Glyphs Mono**, © 2017 Hello Games & Stephan van der Feest ([CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/):
only for non-commercial use), and **Twemoji Country Flags** by Twitter, Inc. and other contributors
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [packaging](../../core/public/fonts/TwemojiCountryFlags-LICENSE.md)). The HTF logo
belongs to the Hyades Travellers Foundation, and the AGT logo to the Alliance of Galactic Travellers.

Licensed under the [MIT License](LICENSE).
