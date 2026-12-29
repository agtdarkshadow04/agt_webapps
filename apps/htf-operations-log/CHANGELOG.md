# Changelog

All notable changes to HTF Operations Log are documented in this file. The format is based on
[Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and the versions follow
[Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html). Versions before 2.0.0 are in
[the former repository](https://github.com/agtdarkshadow04/agt_htf_operations_log/blob/main/CHANGELOG.md).

## [2.0.0] - Unreleased

HTF Operations Log becomes part of the AGT Web Application Suite, one repository with every AGT app.

### Upgrade notes

The first start upgrades the data of 1.x in place, and a backup of 1.x can be restored too. An older version can't open the
data afterwards, so make a backup in the dashboard first.

- Members' names have at most 42 characters, and each name exists once. A longer one is shortened, and a second one gets a
  number, such as `Ana (2)`. AGT members get their name from AGT IAM at every sign-in, as before.

### Added

- Links below every log that share it on other sites, and one that copies its address.
- Archivists find every log, except other members' drafts, by its status.
- Remember me at the sign-in, if the Admin allows it.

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
- Settings can keep the toolbar at the top of the window.

### Removed

- The import of the HTF's sheet: the archive is in the app.
