<!--
Release PR checklist (docs/guide.md, Versions and releases). Open it with
https://github.com/agtdarkshadow04/agt_webapps/compare/main...<branch>?template=release.md
The release PR only dates the version's CHANGELOG heading. Do not tag while any item below fails: fix it in a new PR first.
-->

# Release <app>-vX.Y.Z

Changes the `## [X.Y.Z] - Unreleased` heading in the app's `CHANGELOG.md` to today's date, nothing else.

For a beta, the manual accessibility check can wait for the final version. Say so there.

## Dependency review

- `package-lock.json` changes since the previous release (new packages, major version changes):
- `npm audit --omit=dev`:

## Browser tests

- [ ] `npm run test:e2e` passes in CI on the release commit: <link to the run>

## Manual accessibility check

- [ ] Every public and admin flow works with the keyboard alone, with a visible focus indicator.
- [ ] A screen reader (NVDA with Firefox, or VoiceOver with Safari) announces the main flows, dialogs and status messages sensibly.
- [ ] Every colour pair added since the last release has enough contrast (guide, Accessibility).
- [ ] The UI works at 200 % browser zoom, at the 2× font scale, and with `prefers-reduced-motion` on.
- [ ] Every locale renders, including Thai, Chinese, Hindi and Japanese in the fallback fonts.

Checked by, with browser and screen reader versions:

## Installation smoke tests, from a clean checkout of the release commit, following the README

CI runs the first on every pull request (the `docker` job): link its run on the release commit.

- [ ] **Docker Compose:** `config.yaml` and `.env` with a setup password, `docker compose up -d --build`, and `docker compose ps` reports `healthy`.
  `curl -fsS http://127.0.0.1:<port>/api/health` succeeds, `/api/setup/status` reports `{ "adminExists": false, "setupPasswordConfigured": true }`,
  and the port is published on `127.0.0.1` only. Finished with `docker compose down -v`.
- [ ] **Behind a proxy:** the server test for the `Secure` cookie with `server.trustProxy` passes (part of `npm run check`).

Results (OS, Docker and Node versions, anything unexpected):

## Upgrade and rollback test, from the second release on (1.0.0 has no previous release)

- [ ] Installed the previous release tag with Docker, completed setup, changed at least one dashboard setting, and downloaded a backup.
- [ ] Upgraded to the release commit as the README's *Upgrading* section and this version's upgrade notes say.
- [ ] The data is intact, the server log shows the migrations, and the dashboard header shows the new version.
- [ ] Rolled back as *Rolling back* says: the previous version runs with the restored data.

Results:

## After the merge, once the maintainer says so

- [ ] Push each tag by itself. Its *Release* run passes, and `docker pull ghcr.io/agtdarkshadow04/agt-<name>:X.Y.Z` works without signing in.
