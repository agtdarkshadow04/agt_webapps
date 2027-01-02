# AGT Galactic Trivia

> **AI Disclosure:** This software was created using generative AI.

> **Beta.** Version 3 is being tested. Live sites stay on [version 2](https://github.com/agtdarkshadow04/agt_trivia) until
> 3.0.0 is released. To test version 3 with a copy of your data, follow [A trial beside the live site](#a-trial-beside-the-live-site).

The trivia game of the Alliance of Galactic Travellers: everyone can choose a category and play a quiz, with seven types of
questions, and sees after each answer whether it was right and why.

It runs completely locally with **Docker Compose**: a Fastify server with a SQLite database serves the public pages and
an admin dashboard. There are no cloud services and no third-party CDNs. The server makes no outbound requests, except
to AGT IAM while [AGT sign-in](#agt-sign-in) is on (off by default).

## Installation

Requirements: Docker with the Compose plugin. Installations run released versions, never `main`. Replace
`trivia-vX.Y.Z` with one from the [releases page](https://github.com/agtdarkshadow04/agt_webapps/releases):

```bash
git clone https://github.com/agtdarkshadow04/agt_webapps.git
cd agt_webapps
git checkout trivia-vX.Y.Z
cd apps/trivia
```

```bash
cp config.example.yaml config.yaml
cp .env.example .env
```

Set a temporary `AGT_TRIVIA_SETUP_PASSWORD` in `.env`, then start the app:

```bash
docker compose up -d
```

This downloads the image of this version, for computers with an x86-64 processor. `docker compose up -d --build` builds it from
this folder instead, on any.

It is at `http://localhost:8082/`, over plain HTTP and on this host only. For other machines, put a TLS proxy in front:
[`deploy/Caddyfile.example`](deploy/Caddyfile.example) is a complete Caddy configuration. Set `server.trustProxy` in
`config.yaml` to the address the app sees the proxy connect from. Never expose the plain HTTP port itself.

### Upgrading

Read the **Upgrade notes** in [`CHANGELOG.md`](CHANGELOG.md), and download a backup. Coming from version 2, follow those notes.
Otherwise, in this folder:

```bash
git fetch --tags
git checkout trivia-vX.Y.Z
docker compose up -d
```

### Going back

An older version can't open the data of a newer one. Changes made since the upgrade are lost.

1. Stop the app with `docker compose down`, and check out the tag you had. For version 2, the upgrade notes say how.
2. Move the newer data aside. Nothing is deleted:

   ```bash
   docker compose run --build --rm --no-deps --entrypoint sh agt-trivia -c 'mkdir -p /app/data/rollback && mv /app/data/*.sqlite* /app/data/rollback/'
   ```

3. Set `AGT_TRIVIA_SETUP_PASSWORD` in `.env` again, and start the app with `docker compose up -d --build`.
4. Create any Admin account at `/admin` and restore the backup from before the upgrade. It brings the real one back.
5. Remove the setup password from `.env` and restart.

### A trial beside the live site

The trial has its own port and data, so the live site keeps running and is not touched. It needs Docker Compose 2.24 or
newer.

1. Download a backup from the live site. Clone this repository as in [Installation](#installation), and make the two files with
   `cp`.
2. In `.env`, set only `AGT_TRIVIA_SETUP_PASSWORD`. Without the API key, the trial does not contact AGT IAM, and AGT members
   cannot sign in to it.
3. In the `apps/trivia` folder, start it:

   ```bash
   docker compose -p trivia-trial -f docker-compose.yml -f trial.yml up -d
   ```

4. Open `http://localhost:8182/admin` in a **private window**. A normal one could sign you out of the live site if that runs on
   the same computer. Create any Admin account, restore the backup in **Backup & restore**, and sign in with the Admin account
   of the live site.
5. Compare it with the live site. [`CHANGELOG.md`](CHANGELOG.md) lists what differs on purpose. To see it as each role, create local
   members in the **Members** tab.
6. For the next beta, download a backup of the trial, check out the new tag and repeat step 3: the data stays.
7. When you are done, delete the trial with its data:

   ```bash
   docker compose -p trivia-trial -f docker-compose.yml -f trial.yml down -v
   ```

## First run

1. Open `/admin`, enter the setup password, and choose the Admin's username and a new password.
2. Remove `AGT_TRIVIA_SETUP_PASSWORD` from `.env` and restart with `docker compose up -d`.

## Playing

A category is played as a short quiz, a long one, or with all its questions. `quiz.shortLength` and `quiz.longLength` say how
many questions the first two have. The server checks each answer once the player locks it in, and only then sends what was right,
with the question's explanation. An answer counts when it is right as a whole:

| Type | What counts |
| --- | --- |
| Multiple choice, true or false | Every right choice, and no other |
| Number | A number within the question's tolerance, with the decimal separator of the reader's language or a point |
| Short answer, fill in the blank | One of the accepted answers. Case, accents, punctuation and a leading "the" or "a" do not matter, and a long answer may have a typo or two |
| Put in order, match the pairs | Every item in its place |

The **Daily Challenge** has the same questions for everyone each day, and changes at midnight UTC. Members have one attempt a day, in
which each answer is final, and finishing it every day builds a streak. For visitors, nothing is kept. `daily.enabled` turns it off,
and `daily.questionCount` says how many questions it has.

**Ranked mode** is off until `ranked.enabled` turns it on. Members play runs of `ranked.questionsPerRun` questions against the clock.
Fast answers and right ones in a row earn more, and only the totals at the end say how it went. Leaving a run does not stop its
time, and every run counts. A member's rating is the average of their latest `ranked.ratingRuns` runs, and they have a rank after
three. The public board and the Hall of Fame show only members who chose it on the Ranked page. During a season, only its runs
count, and its best places go to the Hall of Fame once it ends. Questions with an image are never in a run.

A member's finished quizzes are in **My scores**, which only they see and can clear.

The home page shows one category a day, unless a Moderator has chosen one.

`/?category=<short name>` links to a category, `/?page=daily` to the Daily Challenge, and `/?page=ranked` to Ranked mode. The texts of questions and categories are in English.

## Writing questions

Editors write questions under **Questions** in the header, and Moderators review them:

| Status | What it means | Next |
| --- | --- | --- |
| Draft | Its writer and the Moderators see it | Submit for review |
| Waiting for review | A Moderator has to decide. **Moderation** lists these, the longest waiting first | Approve, or reject with a note |
| Approved | Players get it. Only Moderators change, unpublish or delete it | Unpublish, which makes it a draft again |
| Rejected | The note says what to change | Change it, and submit it again |

Editors see and change only their own questions, until one is approved. Moderators see all of them, drafts included, and decide who is
credited. The form shows the question as players see it after their answer, with its image, explanation and source. A change of an
approved question reaches the players at once. One that is unpublished or deleted no longer counts in the Daily Challenge of members
who have not answered it yet. Each question has the history of its review.

### Reports

Members can report a problem with a question once they have answered it, in a quiz, in the Daily Challenge and in the review of their
answers: a wrong answer key, an unclear question, a typo, or a typed answer that should have counted. Each member has one open report
for a question. Moderators find the questions under **Reported questions**, the longest waiting first. On the question's page they
mark each report as resolved or dismiss it, with a note for the record. Only Moderators see reports.

### Addresses

`/?page=questions` lists the questions, with its search and filters in the address, and `/?question=<id>` is the page of one.

## Managing categories

Moderators have **Manage categories** next to the search of the categories:

| Action | What to know |
| --- | --- |
| Create or change | The short name is in the links to the category, so links with a former one stop working. A lower priority comes first |
| Cover image | Shown on the card of the category, with a description for players who cannot see it |
| Feature | The home page shows the category until another one is chosen or this one is taken off. Without a choice it is another one each day |
| Move the questions | All of them go to another category, drafts included. Members' results stay with the category they were played in |
| Delete | Only without questions: move or delete them first |

## Ranked and daily, for the Admin

The settings of both are in the dashboard's **Settings** tab. The **Ranked and daily** tab has the rest:

- **Categories:** which ones the Daily Challenge and ranked runs draw from. A new category is in both.
- **Ranked seasons:** a season has a name, a start and an end, and overlaps no other. One that runs keeps its start, one that has
  ended can only be renamed, and only one that has not started can be deleted.

## Importing the Google Sheet

The **Import** tab brings in the categories and questions of the sheet that version 1 used. Download its tabs `validCategories` and
`pendingQuestions` as CSV files, choose them there, and look at the preview. Nothing is imported while a row has a problem. Categories
and questions that are there already are skipped, so importing again adds only what is new. Questions that the sheet has as approved
are in the game at once, and the others wait for a Moderator. The server never contacts Google and keeps no file.

## Members

Everyone plays. Members with an account sign in on the public site:

| Role | What they can do |
| --- | --- |
| Player | Play, with a score history, a Daily Challenge streak and ranked runs |
| Editor | Also write questions |
| Moderator | Also review the questions of others, and manage the categories |

The Admin creates local members in the dashboard's **Members** tab, and can change their usernames there. The Admin account is not a member.

### AGT sign-in

Members can also sign in with their AGT account. Register the app with AGT IAM, set `AGT_TRIVIA_IAM_API_KEY` in `.env`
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
| The server does not start | `docker compose logs agt-trivia` names the reason, such as an unknown key in `config.yaml` |
| The Admin's password is lost | Restore a backup whose password you know. Otherwise stop the app, run `DELETE FROM admin; DELETE FROM sessions;` in `agt-trivia.sqlite` with the `sqlite3` tool, and set the setup password again |
| "Maintenance in progress" does not go away | A restore failed. In the same browser, restore the backup that the server log names, or put it back [by hand](#putting-a-backup-back-by-hand) |
| The server does not start after a restore | The restore was interrupted. Put the backup that the log names back [by hand](#putting-a-backup-back-by-hand) |
| A member can't sign in | Look in the **Members** tab whether they are active, and whether their account is a local or an AGT one |

## Development

See the [suite's README](../../README.md#development). In this folder:

```bash
npm run dev:server  # the server on 127.0.0.1:8082, with data in ./data/
npm run dev         # the pages on :5173, with the API of :8082
npm run check       # lint, tests and build
npm run test:e2e    # browser tests
```

### Putting a backup back by hand

Before a restore, the app saves its data as a backup in `backups/` in the data directory. With the name of that backup in place of
`<file>`, this puts it back. Nothing is deleted: the data that was there moves to `broken/`.

```bash
docker compose down
docker run --rm -v agt-trivia_agt-trivia-data:/data busybox sh -c 'cd /data && mkdir broken && mv agt-trivia.sqlite* uploads broken/; unzip backups/<file> -d restored && mkdir -p restored/uploads && mv restored/database.sqlite agt-trivia.sqlite && mv restored/uploads uploads && rm -r restored && chown -R 1000:1000 agt-trivia.sqlite uploads && rm restore-failed.json'
docker compose up -d
```

## Credits

The app bundles these fonts unmodified: **NMS Futura** by NMSCD ([SIL Open Font License 1.1](../../core/public/fonts/NMSFuturaProBook-OFL.txt)),
**NMS Glyphs Mono**, © 2017 Hello Games & Stephan van der Feest ([CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/):
only for non-commercial use), and **Twemoji Country Flags** by Twitter, Inc. and other contributors
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [packaging](../../core/public/fonts/TwemojiCountryFlags-LICENSE.md)). The AGT logo
belongs to the Alliance of Galactic Travellers.

Licensed under the [MIT License](LICENSE).
