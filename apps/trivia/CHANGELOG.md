# Changelog

All notable changes to AGT Galactic Trivia are documented in this file. The format is based on
[Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and the versions follow
[Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html). Versions before 3.0.0 are in
[the former repository](https://github.com/agtdarkshadow04/agt_trivia/blob/main/CHANGELOG.md).

## [3.0.0-beta.3] - Unreleased

### Added

- **The Admin can change usernames.** In the **Members** tab, a local member gets a new username and keeps their account and everything
  in it. They are signed out everywhere and sign in with the new name. AGT accounts keep the name that AGT IAM gives them.
- In the **Account** tab, the Admin can change their own username with the current password.

## [3.0.0-beta.2] - 2027-01-01

### Added

- The Docker image of each version is published, so `docker compose up -d` downloads it instead of building it.
  `docker compose up -d --build` still builds it.

### Fixed

- Leaving the form of a question asks first while something is not saved. So does the browser before the page is closed or loaded
  again.

## [3.0.0-beta.1] - 2027-01-01

AGT Galactic Trivia becomes part of the AGT Web Application Suite, one repository with every AGT app. This version also has what
was written for version 3 in the former repository, which never released it.

### Upgrade notes

Version 3 is a new installation next to the old one, and gets the data with a backup:

1. Download a backup in **Backup & restore** and keep it.
2. Stop the old app: in the old `agt_trivia` folder with `docker compose down`, or with `sudo systemctl stop agt-trivia`. Never
   add `-v`: it deletes the data.
3. Install version 3 as the README's *Installation* and *First run* say, with any Admin account.
4. Restore the backup in **Backup & restore**. It brings the categories, questions, results, members, settings and the real Admin
   account.
5. Copy what you had set in the old `config.yaml` to the new one. `leaderboards` and the names under `storage` are left out.
   `iam.roleMap` names AGT IAM's tiers (`READ`, `WRITE`, `SUBADMIN1`, `SUBADMIN2`, `ADMIN`), and a map of role names matches
   nothing. The API key of AGT sign-in is `AGT_TRIVIA_IAM_API_KEY` in `.env`, as before.

The old installation and its data stay as they were. To go back, stop version 3 and start the old one with
`docker compose up -d --build` or `sudo systemctl start agt-trivia`.

What else changes:

- A member's display name has at most 42 characters, and each name exists once: a longer one is cut, and a second one gets a
  number, such as `Ana (2)`.
- Programs that use the API: a quiz no longer says which answers are right. `POST /api/quiz/check` checks one answer. Every error
  has the form that all AGT apps share.

### Added

- Six more types of questions: true or false, number, short answer, fill in the blank, put in order, and match the pairs.
- **A home page** with the challenge of today, a category to start with, the archive's numbers and the newest questions. The list of
  all categories has its own page.
- **The Daily Challenge:** the same questions for everyone each day, in UTC. Members have one attempt a day and build a streak, and
  the result can be shared without giving anything away. `daily.enabled` and `daily.questionCount` are its settings.
- **Ranked seasons:** the Admin plans them, each begins the board anew, and the Hall of Fame keeps the best places of each.
- **A page for each question** that Editors and Moderators work on: its correct answer, where it stands, the next step, and the
  history of its review.
- Moderators choose the category that the home page features.
- **Ranked and daily**, a tab of the dashboard: the Admin chooses which categories the Daily Challenge and ranked runs draw from, and
  plans the seasons.
- A question can have an image, and an explanation with a source that players see after their answer.
- A category can have a cover image.
- The search for a category is in the address, so a link keeps it.
- Remember me at the sign-in, if the Admin allows it, and signing out on every device.

### Changed

- **The shared look and parts of every AGT app:** the header, dialogs, Settings and the Admin dashboard. Links to categories from
  older versions still work.
- The server checks each answer, so nobody can read the right ones in the browser before answering.
- **Ranked** is one page with the rules, the member's numbers, the board and the Hall of Fame. The choice to appear on the board is
  there, and no longer in the account menu. Questions that take longer to answer have more time.
- My questions and the review queue are one list with a search and filters, which are in the address. **Moderation** shows what waits,
  the longest first. The header says how many wait, or how many of an Editor's questions were rejected.
- **Reported questions** is a filter of that list, and Moderators close each report on the question's page. A member can also report
  that a typed answer should have counted.
- Moderators manage the categories in a dialog on the page of the categories.
- The Admin chooses the categories for ranked runs in the **Ranked and daily** tab instead of **Settings**.

### Removed

- The leaderboards of each category, which 2.2.0 announced. The ranked board replaces them.
- The time of each member's last sign-in, and its filter, in the dashboard's **Members** tab.
- The local installation with systemd: Docker Compose is the only one, as for every AGT app.
