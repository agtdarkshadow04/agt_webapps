# Changelog

All notable changes to AGT Galactic Trivia are documented in this file. The format is based on
[Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and the versions follow
[Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html). Versions before 3.0.0 are in
[the former repository](https://github.com/agtdarkshadow04/agt_trivia/blob/main/CHANGELOG.md).

## [3.0.0-beta.1] - Unreleased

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
- **Ranked mode**, which the Admin turns on with `ranked.enabled`: runs against the clock with questions from every category, in
  which the server never says what was right, only the totals at the end. Members get a rating, and choose whether they appear on
  the public board. Seasons begin the board anew, and the Hall of Fame keeps the best places of each. The other settings under
  `ranked` set the questions, the seconds and what counts for the rating.
- **A page for each question** that Editors and Moderators work on: its correct answer, where it stands, the next step, and the
  history of its review. The list of questions has a search and filters, which are in the address, and **Moderation** shows what
  waits, the longest first. The header says how many wait, or how many of an Editor's questions were rejected.
- **Reports:** members can report a problem with a question after they have answered it, also in the review of their answers.
  **Reported questions** lists them for Moderators, who close each report on the question's page.
- **Manage categories**, for Moderators on the page of the categories: create, change and delete them, move their questions to
  another one, and choose the one that the home page features.
- **Ranked and daily**, a tab of the dashboard: the Admin chooses which categories the Daily Challenge and ranked runs draw from, and
  plans the seasons.
- The server grades the results in **My scores** itself, and keeps each quiz once.
- A question can have an image, and an explanation with a source that players see after their answer.
- A category can have a cover image.
- The search finds categories by any words of their name and description, and is in the address.
- Remember me at the sign-in, if the Admin allows it, and signing out on every device.

### Changed

- **The shared look and parts of every AGT app:** the header, dialogs, Settings and the Admin dashboard. Links to categories from
  older versions still work.
- The server checks each answer, so nobody can read the right ones in the browser before answering.
- Leaving a quiz asks first once a question is answered, with Back as well.

### Removed

- The local installation with systemd: Docker Compose is the only one, as for every AGT app.
