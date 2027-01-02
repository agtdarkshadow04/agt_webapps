# Changelog

All notable changes to HTF Operations Log are documented in this file. The format is based on
[Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and the versions follow
[Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html). Versions before 2.0.0 are in
[the former repository](https://github.com/agtdarkshadow04/agt_htf_operations_log/blob/main/CHANGELOG.md).

## [2.0.0-beta.5] - Unreleased

### Added

- **The Admin can change usernames.** In the **Members** tab, a local member gets a new username and keeps their account and everything
  in it. They are signed out everywhere and sign in with the new name. AGT accounts keep the name that AGT IAM gives them.
- In the **Account** tab, the Admin can change their own username with the current password.

## [2.0.0-beta.4] - 2027-01-01

### Added

- The Docker image of each version is published, so `docker compose up -d` downloads it instead of building it.
  `docker compose up -d --build` still builds it.
- **Private drafts.** What a member changes in a log that others already have, or writes for a proposed change, saves itself as they type,
  and nobody else sees it until they save or submit it. **My drafts** in the header lists them, and **Discard the draft** throws one away.
  Backups have them too.
- When somebody else changed a log or its proposed change meanwhile, the editor shows what differs before one version replaces the other.

### Fixed

- A log that is saved without a planet index no longer gets the index 0, which made a portal address of it.
- Leaving the editor no longer loses what was typed last. It is saved on the way out, by a link, Back or **Close**, and the page asks only
  if that fails. The browser asks before the page is closed or loaded again while something is not saved yet.

## [2.0.0-beta.3] - 2027-01-01

### Changed

- Uses the shared code that came with AGT Galactic Trivia. Nothing looks or works differently.

### Security

- Updated packages with known vulnerabilities (`minimatch`, `glob`). The code they are in does not run in this app.

## [2.0.0-beta.2] - 2026-12-31

### Changed

- **My logs** and **My images** are on lines of their own in the account window.
- Uses the shared code that came with the AGT Event Calendar.

## [2.0.0-beta.1] - 2026-12-29

HTF Operations Log becomes part of the AGT Web Application Suite, one repository with every AGT app.

### Upgrade notes

With **Docker Compose**:

1. Download a backup in the dashboard and keep it.
2. In the old `agt_htf_operations_log` folder, stop the app with `docker compose down`. Never add `-v`: it deletes the data.
3. Clone the new repository and check out this release, as the README's *Installation* says. Copy `.env` and `config.yaml` from
   the old folder to `apps/htf-operations-log`, and change the Discord names in them as below.
4. Start it there with `docker compose up -d --build`. It finds the existing data, because the Compose project is still named
   `agt_htf_operations_log`. If the old folder had another name, or `COMPOSE_PROJECT_NAME` was set, set `COMPOSE_PROJECT_NAME` in
   `.env` to the first part of the volume's name in `docker volume ls`.

The first start upgrades the data, and before that it saves `backups/pre-upgrade-backup-<timestamp>.zip` in the data directory, which
1.x can restore. Version 1 can't open the upgraded data: the README's *Going back* says how to return.

With a **local installation (systemd)**, which version 2 no longer has: download a backup, stop the service, install with Docker
Compose, and restore the backup. Copy the values of `/etc/agt-htf-operations-log/.env` and
`/etc/agt-htf-operations-log/config.yaml`, without `storage`.

What else changes:

- Members' names have at most 42 characters, and each name exists once. A longer one is shortened, and a second one gets a
  number, such as `Ana (2)`. AGT members get their name from AGT IAM at every sign-in, as before.
- Discord announcements: in `.env`, rename `AGT_HTF_OPERATIONS_LOG_DISCORD_WEBHOOK_URL` to
  `AGT_HTF_OPERATIONS_LOG_DISCORD_ANNOUNCE_WEBHOOK_URL`. In `config.yaml`, replace `discord.enabled` with `enabled` under
  `discord.announce`, and set `discord.timeoutSeconds` to at most 30. A choice made in the dashboard is kept.
- Programs that use the API as a member: a proposed change is at `/api/member/logs/{id}/proposal` instead of `…/revision`, the lists of My
  logs and Manage are `GET /api/member/logs` with filters, and a field that the API does not know is refused. The public addresses,
  the CSV and the Atom feed stay as they are.

### Added

- Links below every log that share it on other sites, and one that copies its address.
- Archivists find every log, except other members' drafts, by its status.
- Remember me at the sign-in, if the Admin allows it.
- The dashboard's Operations logs tab opens every log that is no draft, with its images, history and proposed change.
- The dashboard's Discord tab shows whether announcements work, how many wait, and which were given up and why.

### Changed

- **The shared look and parts of every AGT app:** the header, the page of a log with its action bar, dialogs, Settings and the
  Admin dashboard.
- The AGT History App has a button in the header. The panel above the archive is gone.
- The search has its own field above the archive, and the filters are in a dialog. Statistics is a dialog too.
- My logs, Review and Manage are filters of the archive now: status, author, and **Moderation** for what waits for review. Their old
  addresses still work.
- A log is reviewed on its own page, and a draft's page is its preview. The form keeps everything but the title, the text and the
  images in a Details dialog.
- Withdrawing a proposed change asks first.
- Notify Discord is in a question that the first publication of a log asks while announcements are on.
- Settings can keep the toolbar at the top of the window.

### Removed

- The import of the HTF's sheet: the archive is in the app.
- The local installation with systemd: Docker Compose is the only one, as for every AGT app.
