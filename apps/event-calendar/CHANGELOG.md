# Changelog

All notable changes to AGT Event Calendar are documented in this file. The format is based on
[Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and the versions follow
[Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html). Versions before 4.0.0 are in
[the former repository](https://github.com/agtdarkshadow04/agt_event_calendar/blob/main/CHANGELOG.md).

## [4.0.0-beta.4] - Unreleased

### Added

- **The Admin can change usernames.** In the **Members** tab, a local member gets a new username and keeps their account and everything
  in it. They are signed out everywhere and sign in with the new name. AGT accounts keep the name that AGT IAM gives them.
- In the **Account** tab, the Admin can change their own username with the current password.

## [4.0.0-beta.3] - 2027-01-01

### Added

- The Docker image of each version is published, so `docker compose up -d` downloads it instead of building it.
  `docker compose up -d --build` still builds it.

### Fixed

- Leaving the form of an event by a link, Back, another tab of the dashboard or **Sign out** asks first while something is not saved, as
  **Close** did already. So does the browser before the page is closed or loaded again.

## [4.0.0-beta.2] - 2027-01-01

### Changed

- Uses the shared code that came with AGT Galactic Trivia. Nothing looks or works differently.

### Security

- Updated packages with known vulnerabilities (`minimatch`, `glob`). The code they are in does not run in this app.

## [4.0.0-beta.1] - 2026-12-31

AGT Event Calendar becomes part of the AGT Web Application Suite, one repository with every AGT app.

### Upgrade notes

Version 4 is a new installation next to the old one, and gets the data with a backup:

1. Download a backup in **Backup & restore** and keep it.
2. Stop the old app: in the old `agt_event_calendar` folder with `docker compose down`, or with
   `sudo systemctl stop agt-event-calendar`. Never add `-v`: it deletes the data.
3. Install version 4 as the README's *Installation* and *First run* say, with any Admin account.
4. Restore the backup in **Backup & restore**. It brings the events, images, members, settings and the real Admin account. An
   image that no event uses is deleted a day later: download those you want to keep from the dashboard's **Images** tab first. They
   also stay in `uploads/` in the backup.
5. Copy what you had set in the old `config.yaml` to the new one: `migration` is called `backup` now, and `altcha.hmacKey` and the
   names under `storage` are left out. The API key of AGT sign-in is `AGT_EVENT_CALENDAR_IAM_API_KEY` in `.env`, as before.

The old installation and its data stay as they were. To go back, stop version 4 and start the old one with
`docker compose up -d --build` or `sudo systemctl start agt-event-calendar`.

What else changes:

- Members get a display name: their username, or their AGT name. Each name exists once, so a second one gets a number, such as
  `ana (2)`.
- Programs that use the API: `GET /api/events` answers without descriptions, links and covers, which are in
  `GET /api/events/{id}`. An image's address is `/uploads/…` instead of
  `/api/images/{id}`. `GET /api/holidays`
  answers with `items`, and `GET /api/changelog` is gone.

### Added

- Every event has its own page, with links that share it on other sites and one that copies its address.
- The month, the search and the filters are in the address, so a link shows the same calendar.
- Search and filters work as in every AGT app: the search field, and a dialog with event type, host, galaxy and date.
- Clearing all bookmarks asks first.
- An event's description is written in the editor of the other AGT apps, with a live preview, and members can put images in it.
- The events that wait for review are counted beside the search field, for Moderators.
- Remember me at the sign-in, if the Admin allows it.
- The dashboard's Events tab has a search, shows an event as its page does, and has the same editor.

### Changed

- **The shared look and parts of every AGT app:** the header, the page of an event with its action bar, dialogs, Settings and the
  Admin dashboard. Links to events from older versions still work.
- Submitting an event, My submissions and Moderation are pages instead of dialogs. What can be done with an event is on its page.
- The Admin's limit on submissions counts per member for members, and per address for visitors.
- On a phone, or with large text, a month is the list of its days that have events.
- An image that no event uses is deleted after a day.

### Removed

- Migrate from Amplify.
- The change log. This file says what changes in the calendar. The old entries do not come in, and stay in the backup.
- The local installation with systemd: Docker Compose is the only one, as for every AGT app.
- `altcha.hmacKey` in `config.yaml`, which has had no effect since version 3.
