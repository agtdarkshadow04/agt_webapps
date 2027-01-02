# Changelog

All notable changes to AGT Knowledge Base are documented in this file. The format is based on
[Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and the versions follow
[Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html). Versions before 4.0.0 are in
[the former repository](https://github.com/agtdarkshadow04/agt_knowledge_base/blob/main/CHANGELOG.md).

## [4.0.0-beta.6] - Unreleased

### Added

- **The Admin can change usernames.** In the **Members** tab, a local member gets a new username and keeps their account and everything
  in it. They are signed out everywhere and sign in with the new name. AGT accounts keep the name that AGT IAM gives them.
- In the **Account** tab, the Admin can change their own username with the current password.

## [4.0.0-beta.5] - 2027-01-01

### Added

- The Docker image of each version is published, so `docker compose up -d` downloads it instead of building it.
  `docker compose up -d --build` still builds it.
- **Private drafts.** What an Editor writes saves itself as they type, and on the way out of the editor. Nobody else sees it, not even
  the Admin, and readers keep the article as it is until **Save**. **My drafts** in the header lists them, and **Discard the draft**
  throws one away. Backups have them too.
- When somebody else changed an article meanwhile, the editor shows what differs before one version replaces the other.

### Fixed

- Nothing is lost by leaving the editor by a link, Back, **Close** or **Sign out**: the draft is saved first, and the page asks only if that
  fails. The browser asks before the page is closed or loaded again while something is not saved yet.

## [4.0.0-beta.4] - 2027-01-01

### Changed

- Uses the shared code that came with AGT Galactic Trivia. Nothing looks or works differently.

### Security

- Updated packages with known vulnerabilities (`minimatch`, `glob`). The code they are in does not run in this app.

## [4.0.0-beta.3] - 2026-12-31

### Changed

- **My images** has more room in the account window.
- Uses the shared code that came with the AGT Event Calendar.

## [4.0.0-beta.2] - 2026-12-29

### Changed

- The dialog that filters the articles is called Filters, as in every AGT app.

### Fixed

- A long name below an article's title wraps, instead of running out of a narrow page with large text.

## [4.0.0-beta.1] - 2026-12-29

AGT Knowledge Base becomes part of the AGT Web Application Suite, one repository with every AGT app.

### Upgrade notes

This version can't be installed over 3.x. It is a new installation, and [a converted backup](move/README.md) brings the data
along.

### Changed

- **SQLite replaces PostgreSQL**, so the app is one container without a database server.
- **The shared look and parts of every AGT app:** the header, the reading page with its contents, the action bar, dialogs,
  Settings and the Admin dashboard.
- **A new Markdown editor, which every AGT app uses**, replaces the visual editor. A preview beside the text shows the
  article as readers will see it.
- **Security levels have the same names everywhere**, 0 to 5.
- HTML in an article is shown as text. It was refused when saving.
- A deleted tag leaves every article at once. It used to stay in each one, hidden, until a Moderator removed it there.
- A tag whose colour is too dark to read is shown in a lighter shade of it.
- **An article's history shows what changed between two versions**, line by line, instead of both whole texts.
- **Sharing** is below the article instead of in a dialog. Articles that visitors may read also have links that share them on
  other sites.
- In a Markdown download, links to images start with the site's address, so they work outside it.
- A PDF of a long article is made much faster.
- The dashboard's **Data** tab counts the articles of each security level, and shows when each article was last changed.
