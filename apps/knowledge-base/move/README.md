# Bringing the data of version 3 along

Version 3 of the Knowledge Base keeps its data in PostgreSQL, this one in SQLite. The converter reads a backup of version 3
and writes one that this version restores. It only reads the old backup, never the old installation, so you can try it as
often as you like and go back at any time.

Your backups hold password hashes: keep both files private, and delete the converted one when you are done.

## 1. Convert a backup

1. Download a backup in the old dashboard's **Backup & restore** tab. The old installation has to be 3.0.0 or newer.
2. Build the converter, in the root folder of this repository:

   ```bash
   docker build -f apps/knowledge-base/move/Dockerfile -t kb-move .
   ```

3. Convert the backup, in the folder you downloaded it to. Put in its name, and the address your visitors use:

   ```bash
   docker run --rm --network none -v "$PWD:/backup" kb-move your-backup.zip https://knowledge-base.example.org
   ```

   The new file, `agt-knowledge-base-converted-….zip`, is beside the old one. The command also lists what is different, such
   as members whose display name had to change.

## 2. Try it beside the old one

The trial has its own port, data and image. The old installation keeps running and is not touched. It needs Docker Compose
2.24 or newer.

1. In `apps/knowledge-base`, make the two files the app reads:

   ```bash
   cp config.example.yaml config.yaml
   ```

   ```bash
   cp .env.example .env
   ```

2. In `.env`, set only `AGT_KNOWLEDGE_BASE_SETUP_PASSWORD`. Without the AGT IAM key, the trial contacts nobody, and AGT members
   cannot sign in to it.
3. Start the trial:

   ```bash
   docker compose -p kb-trial -f docker-compose.yml -f move/trial.yml up -d --build
   ```

4. Open `http://localhost:8181/admin` in a **private window**. A normal one could sign you out of the old installation if that
   runs on the same computer. Create any Admin account.
5. Restore the converted file in **Backup & restore**, then sign in with the Admin account of the old installation.
6. Go through [the comparison](#the-comparison).
7. To keep testing, leave the trial running. For the next beta, download a backup, check out its tag and repeat step 3: the
   data stays.
8. When you are done, delete the trial with its data:

   ```bash
   docker compose -p kb-trial -f docker-compose.yml -f move/trial.yml down -v
   ```

### The comparison

Open both side by side, signed in as the same member. Look as a visitor, an Editor and a Moderator.

| Look at | It should be |
| --- | --- |
| The dashboard's Data tab | The same number of articles, and as many versions and tags as the converter printed |
| The front page as a visitor | The same articles, the pinned ones first |
| The front page as the Editor | The same articles: none missing, and none above their level |
| Your longest articles, and those with images, tables or many links | The same text and images. Links between articles lead to the old site, because they have its address. An image whose address in the text begins with `https://` shows after the switch only |
| An article's history | The same versions, with the same names and times |
| Tags | The same names and colours, except that very dark ones are lighter |
| The Feedback page as the Moderator | The same Yes and No |
| The dashboard's Members, Images and Settings tabs | The same, except for what the converter listed |
| Writing: change an article, add an image, restore a version | It works. Nothing here reaches the old installation |

3.0.0 has no Feedback page, no Images tab and no thumbnails, so there is nothing to compare for those.

[What changes on purpose](../docs/move.md#what-changes-on-purpose) lists the other differences. Anything else that is
different is a mistake: please report it before you switch.

## 3. Switch

Wait for the release of 4.0.0. Then:

1. Ask the members to stop writing, and convert a **new** backup, as in part 1. What they change later is not in it.
2. Write the new `config.yaml` with the table below, and copy `AGT_KNOWLEDGE_BASE_IAM_API_KEY` to the new `.env` if you use
   AGT sign-in.
3. Stop the old installation, in its folder. That deletes nothing:

   ```bash
   docker compose stop
   ```

4. Install this version as the [README](../README.md#installation) says, create any Admin account at `/admin`, and restore the
   converted file in **Backup & restore**. From then on the Admin and the members sign in with the names and passwords they had.

To go back, stop this version, and start the old one in its folder. Do not use `up` there: both versions call their image
`agt-knowledge-base:latest`, and `up` would take the new one.

```bash
docker compose start
```

## What changes in `config.yaml`

An unknown key stops the start with a message that names it. Everything that is not in this table stays as it is.

| Version 3 | Now |
| --- | --- |
| `database` | Leave it out |
| `articles.defaultVisibility` | `articles.defaultLevel`: 0 for `Public`, 1 for `Internal`, 5 for `Admin`, and the same number otherwise |
| `rateLimits.imageUploads` | `rateLimits.memberUploads` |
| `rateLimits.votes` | Leave it out |
| `backup.preRestore` | Leave it out |

The converter carries over what the Admin set in the dashboard. It never reads `config.yaml` or `.env`.

## What the converter changes

| Data | Change |
| --- | --- |
| Members | A display name longer than 42 characters is cut. If two members have the same one, an AGT member keeps it, or else whoever joined first, and the other gets a number. Email addresses are left out |
| Former members | They stay the writers of their articles by name |
| Security levels | `Public`, `Internal` and `Admin` become 0, 1 and 5 |
| Tags | Deleted tags no longer hide in articles |
| Texts | Only addresses: of images, of headings, and of links to this site that left out its address |
| Everyone's sessions | Not in a backup, so everyone signs in again |
| Server log and audit log | Not in a backup. They stay with the old installation |
