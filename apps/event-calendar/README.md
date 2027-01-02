# AGT Event Calendar

> **AI Disclosure:** This software was created using generative AI.

> **Beta.** Version 4 is being tested. Live sites stay on [version 3](https://github.com/agtdarkshadow04/agt_event_calendar) until
> 4.0.0 is released. To test version 4 with a copy of your data, follow [A trial beside the live site](#a-trial-beside-the-live-site).

The events of the Alliance of Galactic Travellers: a calendar that everyone can browse by month, search and filter, and a page
for each event with its time, place and portal address. Readers bookmark events in their own browser, and find the AGT's national
holidays. Anyone can submit an event, with or without an account, and Moderators review it before it appears.

It runs completely locally with **Docker Compose**: a Fastify server with a SQLite database serves the public pages and
an admin dashboard. There are no cloud services and no third-party CDNs. The server makes no outbound requests, except
to AGT IAM while [AGT sign-in](#agt-sign-in) is on (off by default).

## Installation

Requirements: Docker with the Compose plugin. Installations run released versions, never `main`. Replace
`event-calendar-vX.Y.Z` with one from the [releases page](https://github.com/agtdarkshadow04/agt_webapps/releases):

```bash
git clone https://github.com/agtdarkshadow04/agt_webapps.git
cd agt_webapps
git checkout event-calendar-vX.Y.Z
cd apps/event-calendar
```

```bash
cp config.example.yaml config.yaml
cp .env.example .env
```

Set a temporary `AGT_EVENT_CALENDAR_SETUP_PASSWORD` in `.env`, then start the app:

```bash
docker compose up -d
```

This downloads the image of this version, for computers with an x86-64 processor. `docker compose up -d --build` builds it from
this folder instead, on any.

It is at `http://localhost:8080/`, over plain HTTP and on this host only. For other machines, put a TLS proxy in front:
[`deploy/Caddyfile.example`](deploy/Caddyfile.example) is a complete Caddy configuration. Set `server.trustProxy` in
`config.yaml` to the address the app sees the proxy connect from. Never expose the plain HTTP port itself.

### Upgrading

Read the **Upgrade notes** in [`CHANGELOG.md`](CHANGELOG.md), and download a backup. Coming from version 3, follow those notes.
Otherwise, in this folder:

```bash
git fetch --tags
git checkout event-calendar-vX.Y.Z
docker compose up -d
```

### Going back

An older version can't open the data of a newer one. Changes made since the upgrade are lost.

1. Stop the app with `docker compose down`, and check out the tag you had. For version 3, the upgrade notes say how.
2. Move the newer data aside. Nothing is deleted:

   ```bash
   docker compose run --build --rm --no-deps --entrypoint sh agt-event-calendar -c 'mkdir -p /app/data/rollback && mv /app/data/*.sqlite* /app/data/rollback/'
   ```

3. Set `AGT_EVENT_CALENDAR_SETUP_PASSWORD` in `.env` again, and start the app with `docker compose up -d --build`.
4. Create any Admin account at `/admin` and restore the backup from before the upgrade. It brings the real one back.
5. Remove the setup password from `.env` and restart.

### A trial beside the live site

The trial has its own port and data, so the live site keeps running and is not touched. It needs Docker Compose 2.24 or
newer.

1. Download a backup from the live site. Clone this repository as in [Installation](#installation), and make the two files with
   `cp`.
2. In `.env`, set only `AGT_EVENT_CALENDAR_SETUP_PASSWORD`. Without the API key, the trial does not contact AGT IAM, and AGT members
   cannot sign in to it.
3. In the `apps/event-calendar` folder, start it:

   ```bash
   docker compose -p calendar-trial -f docker-compose.yml -f trial.yml up -d
   ```

4. Open `http://localhost:8180/admin` in a **private window**. A normal one could sign you out of the live site if that runs on
   the same computer. Create any Admin account, restore the backup in **Backup & restore**, and sign in with the Admin account
   of the live site.
5. Compare it with the live site. [`CHANGELOG.md`](CHANGELOG.md) lists what differs on purpose. To see it as each role, create local
   members in the **Members** tab.
6. For the next beta, download a backup of the trial, check out the new tag and repeat step 3: the data stays.
7. When you are done, delete the trial with its data:

   ```bash
   docker compose -p calendar-trial -f docker-compose.yml -f trial.yml down -v
   ```

## First run

1. Open `/admin`, enter the setup password, and choose the Admin's username and a new password.
2. Remove `AGT_EVENT_CALENDAR_SETUP_PASSWORD` from `.env` and restart with `docker compose up -d`.

## The calendar

A month shows every published event on each day it touches, at the UTC offset chosen in **Settings**. The search looks through names,
types, hosts, places and portal codes; **Filters** has the event type, the host, the galaxy and the date. Both hold for every
month, and the address names them, so a link shows the same calendar. An event's portal address opens in the glyph tool that
`site.glyphToolUrl` names.

## Submitting events

**Add an event** in the header opens the form. Its description is Markdown, with a live preview. Every new event waits until a
Moderator publishes it.

- **Visitors** give an AGT username, which only the Admin sees, and solve a captcha that runs on this server and in their browser,
  without any other service. Their event can have a cover image, but no images in its description.
- **Members** need no captcha. **My submissions**, in the account window, lists their events, which they can edit and
  withdraw while they wait.
- **Moderators** open the events that wait with the shield beside the search field. They edit, publish or reject them, and can unpublish
  an event later.
- **The Admin** does all of this in the dashboard's **Events** tab, without a member account, and also creates and deletes events. A new one
  is on the calendar once it is published. **National holidays** have a tab of their own.

`submissions` in `config.yaml` or the settings turns submitting off, and limits how many events each address or member can send within a
time. `altcha` sets how hard the captcha is and how long it is valid.

## Members

Everyone reads the published events. Members with an account sign in on the public site:

| Role | What they can do |
| --- | --- |
| Editor | Submit events without a captcha, with images in the description, and change them while they wait |
| Moderator | Also edit, publish, reject and unpublish everyone's events |

The Admin creates local members in the dashboard's **Members** tab, and can change their usernames there. The Admin account is not a member.

### AGT sign-in

Members can also sign in with their AGT account. Register the app with AGT IAM, set `AGT_EVENT_CALENDAR_IAM_API_KEY` in `.env`
and the `iam` section in `config.yaml`, and turn on **AGT sign-in** in the settings. `iam.roleMap` says which AGT IAM
tier becomes which role.

## Configuration

[`config.example.yaml`](config.example.yaml) lists every key of `config.yaml` with its default. What `config.yaml` sets
cannot be changed in the dashboard. Secrets are in `.env` only.

## Backup and restore

The dashboard's **Backup & restore** tab downloads everything (data, settings and images) as one ZIP file, and restores
one. A backup holds password hashes: keep it private. Before every restore the app saves a backup of its own in
`backups/` in the data directory. The server log and the audit log are not in a backup, and an image deleted now is still in older ones.
`config.yaml` is in the backup for reading only: a restore never changes it.

## Server log and audit log

The dashboard shows what the server did (kept for 30 days) and who changed what (kept for a year). Both can be exported, and the
settings change how long they are kept. The audit log has the names of accounts, but no passwords, texts, notes or IP addresses:
instead of an address, it stores a code made from it with a secret key.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| The server does not start | `docker compose logs agt-event-calendar` names the reason, such as an unknown key in `config.yaml` |
| The Admin's password is lost | Restore a backup whose password you know. Otherwise stop the app, run `DELETE FROM admin; DELETE FROM sessions;` in `agt-event-calendar.sqlite` with the `sqlite3` tool, and set the setup password again |
| "Maintenance in progress" does not go away | A restore failed. In the same browser, restore the backup that the server log names, or put it back [by hand](#putting-a-backup-back-by-hand) |
| The server does not start after a restore | The restore was interrupted. Put the backup that the log names back [by hand](#putting-a-backup-back-by-hand) |
| A member can't sign in | Look in the **Members** tab whether they are active, and whether their account is a local or an AGT one |

## Development

See the [suite's README](../../README.md#development). In this folder:

```bash
npm run dev:server  # the server on 127.0.0.1:8080, with data in ./data/
npm run dev         # the pages on :5173, with the API of :8080
npm run check       # lint, tests and build
npm run test:e2e    # browser tests
```

### Putting a backup back by hand

Before a restore, the app saves its data as a backup in `backups/` in the data directory. With the name of that backup in place of
`<file>`, this puts it back. Nothing is deleted: the data that was there moves to `broken/`.

```bash
docker compose down
docker run --rm -v agt-event-calendar_agt-event-calendar-data:/data busybox sh -c 'cd /data && mkdir broken && mv agt-event-calendar.sqlite* uploads broken/; unzip backups/<file> -d restored && mkdir -p restored/uploads && mv restored/database.sqlite agt-event-calendar.sqlite && mv restored/uploads uploads && rm -r restored && chown -R 1000:1000 agt-event-calendar.sqlite uploads && rm restore-failed.json'
docker compose up -d
```

## Credits

The app bundles these fonts unmodified: **NMS Futura** by NMSCD ([SIL Open Font License 1.1](../../core/public/fonts/NMSFuturaProBook-OFL.txt)),
**NMS Glyphs Mono**, © 2017 Hello Games & Stephan van der Feest ([CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/):
only for non-commercial use), and **Twemoji Country Flags** by Twitter, Inc. and other contributors
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [packaging](../../core/public/fonts/TwemojiCountryFlags-LICENSE.md)). The AGT logo
belongs to the Alliance of Galactic Travellers.

Licensed under the [MIT License](LICENSE).
