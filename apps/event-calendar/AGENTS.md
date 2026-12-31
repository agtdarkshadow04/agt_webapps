# Agent guide — AGT Event Calendar

Read the suite's [`AGENTS.md`](../../AGENTS.md) and its [guide](../../docs/guide.md) first: their rules hold here. This file has only what is the app's own.

The app: a calendar of events that everyone browses by month. Editors submit events, and Moderators review them. Version 3 is in [its former repository](https://github.com/agtdarkshadow04/agt_event_calendar); what has moved in so far is in [`docs/move.md`](docs/move.md). Port **8080**, variables `AGT_EVENT_CALENDAR_*`.

## Where things live

| Path | Purpose |
| --- | --- |
| `server/app.ts` | The app as the core sees it: everything below, wired together. `server/index.ts` starts it |
| `server/config.ts` | The name, the port, and the sections and settings of `config.yaml` (each one also in `config.example.yaml`) |
| `server/db.ts`, `server/migrations/`, `server/repository/moveToCore.ts` | The app's own tables, and how a database of 3.x becomes one of these. 3.x's migrations (1 to 3) are never edited |
| `server/repository.ts` | All SQL. A function that writes calls `assertDataWrite()`, and every write of an event records its cover's use |
| `server/eventRoutes.ts`, `server/schemas.ts` | The routes with their schemas. A field that a schema leaves out is not sent. |
| `server/images.ts`, `server/backup.ts` | What the core has to know about events to show their covers and to restore them |
| `src/App.tsx`, `src/components/` | The pages, in the core's `SiteFrame` |
| `src/lib/` | Roles (`api.ts`), an event (`events.ts`), days and months (`calendar.ts`), the search and filters (`eventSearch.ts`), bookmarks (`bookmarks.ts`), addresses (`pages.ts`), error codes (`errors.ts`) |
| `src/translations.ts`, `src/admin/i18n.ts` | The app's own strings, each in all 10 languages |
| `src/admin/dashboard.ts` | What the core's Admin dashboard has to know. The app's own tabs go in `tabs` |
| `server/test/`, `src/lib/*.test.ts`, `tests/e2e/` | Tests, with the helpers and checks of `@agt/core/testing/` |

## Libraries

To leave one out, remove its package from `package.json` and the `Dockerfile`, and what these files import from it.

| Library | Wired in |
| --- | --- |
| `@agt/agt-sign-in` | `server/app.ts`, `server/config.ts`, `server/context.ts`, `server/db.ts`, `server/schemas.ts`, `src/lib/api.ts`, `src/lib/errors.ts`, both string files, `src/App.tsx`, `src/admin/dashboard.ts`, `playwright.config.ts`, `config.example.yaml`, `.env.example` |
| `@agt/markdown-editor` | `src/styles.css`, `src/translations.ts` |

## Working here

- A day is a number, and only `src/lib/calendar.ts` works with it: at the reader's UTC offset, never in the browser's time zone.
- An end at midnight does not touch the day that begins then.
- Bookmarks and the anthem's setting keep version 3's names and format in the browser, so its readers keep both.
- A new string goes into every language, and a new error code into `src/lib/errors.ts` with its text.
- A change that ships bumps the version (`npm version X.Y.Z --no-git-tag-version`) and gets an entry in `CHANGELOG.md`.
- One server test file: `node ../../core/build/bundle.mjs test server/test/events.test.ts`.

## Deviations

None from the shared look or behaviour. Each one would be in [`deviations.json`](deviations.json).
