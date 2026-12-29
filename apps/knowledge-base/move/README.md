# Bringing the data of version 3 along

Version 3 of the Knowledge Base keeps its data in PostgreSQL, this one in SQLite. The converter reads a backup of version 3
and writes one that this version restores. It only reads the old backup, never the old installation, so you can try it as
often as you like and go back at any time.

Your backups hold password hashes: keep both files private, and delete the converted one when you are done.

## Steps

1. **Make a backup** in the old dashboard's **Backup & restore** tab. The old installation has to be 3.1.0 or 3.1.1. Members
   should not write any more from here on, because what they change later is not in the backup.
2. **Build the converter**, in the root folder of this repository:

   ```bash
   docker build -f apps/knowledge-base/move/Dockerfile -t kb-move .
   ```

3. **Convert the backup**, in the folder you downloaded it to. Put in its name, and the address your visitors use:

   ```bash
   docker run --rm --network none -v "$PWD:/backup" kb-move your-backup.zip https://knowledge-base.example.org
   ```

   The new file, `agt-knowledge-base-converted-….zip`, is beside the old one. The command also lists what is different, such
   as members whose display name had to change.
4. **Write the new `config.yaml`** with the table below, and copy `AGT_KNOWLEDGE_BASE_IAM_API_KEY` to the new `.env` if you
   use AGT sign-in.
5. **Install this version** as the [README](../README.md#installation) says. Both versions use port 8081, so stop the old one
   first, with `docker compose stop` in its folder. That deletes nothing.
6. Create any Admin account at `/admin`, and restore the converted file in **Backup & restore**. From then on the Admin and the
   members sign in with the names and passwords they had.

To go back, stop this version and start the old one again.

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
