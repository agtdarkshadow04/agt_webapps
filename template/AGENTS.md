# Agent guide — AGT Template

Read the suite's [`AGENTS.md`](../AGENTS.md) and its [guide](../docs/guide.md) first: their rules hold here. This file has only what is the app's own.

<!-- template -->
This is the starting point for new apps (`scripts/new-app.mjs` in the suite's root copies it) and the core's test app.
Keep it small: it shows each thing once, and has no feature that an app would only delete. What several apps need
belongs in the core or a library, never here. Text between the `template` comments, here and in `README.md`, is left out
of a new app.
<!-- /template -->

The app: notes that Editors write in Markdown and everyone reads. Port **8089**, variables `AGT_TEMPLATE_*`.

## Where things live

| Path | Purpose |
| --- | --- |
| `server/app.ts` | The app as the core sees it: everything below, wired together. `server/index.ts` starts it |
| `server/config.ts` | The name, the port, and the sections and settings of `config.yaml` (each one also in `config.example.yaml`) |
| `server/db.ts`, `server/migrations/` | The app's own tables. Never edit a released migration: add one |
| `server/repository.ts` | All SQL. A function that writes calls `assertDataWrite()`, and every write of a note records the images it shows |
| `server/noteRoutes.ts`, `server/schemas.ts` | The routes with their schemas. A field that a schema leaves out is not sent. Roles are checked here |
| `server/images.ts`, `server/backup.ts` | What the core has to know about notes to show their images and to restore them |
| `src/App.tsx`, `src/components/` | The pages, in the core's `SiteFrame` |
| `src/lib/` | Shared with the server: roles (`api.ts`), the rules of a note (`notes.ts`), addresses (`pages.ts`), error codes (`errors.ts`) |
| `src/translations.ts`, `src/admin/i18n.ts` | The app's own strings, each in all 10 languages |
| `src/admin/dashboard.ts` | What the core's Admin dashboard has to know. The app's own tabs go in `tabs` |
| `server/test/`, `src/lib/*.test.ts`, `tests/e2e/` | Tests, with the helpers and checks of `@agt/core/testing/` |
| `tests/upgrade.mjs` | What CI stores in the last release before it tests the update to this version |

## Libraries

To leave one out, remove its package from `package.json` and the `Dockerfile`, and what these files import from it.

| Library | Wired in |
| --- | --- |
| `@agt/agt-sign-in` | `server/app.ts`, `server/config.ts`, `server/context.ts`, `server/db.ts`, `server/schemas.ts`, `src/lib/api.ts`, `src/lib/errors.ts`, both string files, `src/App.tsx`, `src/admin/dashboard.ts`, `playwright.config.ts`, `config.example.yaml`, `.env.example` |
| `@agt/markdown-editor` | `src/components/WritePage.tsx`, `src/styles.css`, `src/translations.ts` |

## Working here

- A note changes only at the `version` it was read at (`409 note_changed`), so nobody overwrites another's work unseen.
- A new string goes into every language, and a new error code into `src/lib/errors.ts` with its text.
- A change that ships bumps the version (`npm version X.Y.Z --no-git-tag-version`) and gets an entry in `CHANGELOG.md`.
- One server test file: `node ../core/build/bundle.mjs test server/test/notes.test.ts`.

## Deviations

None from the shared look or behaviour. Each one would be in [`deviations.json`](deviations.json).
