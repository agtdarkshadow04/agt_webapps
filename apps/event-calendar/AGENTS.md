# Agent guide — AGT Event Calendar

Read the suite's [`AGENTS.md`](../../AGENTS.md) and its [guide](../../docs/guide.md) first: their rules hold here. This file has only what is the app's own.

The app: a calendar of events that everyone browses by month. Editors submit events, and Moderators review them. Version 3 is in [its former repository](https://github.com/agtdarkshadow04/agt_event_calendar); what has moved in so far is in [`docs/move.md`](docs/move.md). Port **8080**, variables `AGT_EVENT_CALENDAR_*`.

## Where things live

| Path | Purpose |
| --- | --- |
| `server/app.ts` | The app as the core sees it: everything below, wired together. `server/index.ts` starts it |
| `server/config.ts` | The name, the port, and the sections and settings of `config.yaml` (each one also in `config.example.yaml`) |
| `server/db.ts`, `server/migrations/`, `server/repository/moveToCore.ts` | The app's own tables, and how a database of 3.x becomes one of these. 3.x's migrations (1 to 3) are never edited |
| `server/repository.ts`, `server/repository/submissions.ts`, `server/repository/lists.ts` | All SQL: what everyone reads, events that are written and reviewed, and the Admin's lists. A function that writes calls `assertDataWrite()`, and every write of an event records the images it uses |
| `server/eventRoutes.ts`, `server/schemas.ts` | The routes with their schemas. A field that a schema leaves out is not sent. |
| `server/submissionRoutes.ts`, `server/captcha.ts` | A visitor's event, and the captcha that it needs. The captcha's key is in `app_secrets`; each solved one works once |
| `server/memberEventRoutes.ts`, `server/adminEventRoutes.ts` | Members' events and the review, and the Admin's Events tab. What their writes share is in `server/eventWrites.ts` |
| `server/adminListRoutes.ts` | The Admin's national holidays and change log |
| `server/images.ts`, `server/backup.ts` | What the core has to know about events to show their images and to restore them |
| `src/App.tsx`, `src/components/` | The pages, in the core's `SiteFrame` |
| `src/lib/` | Roles (`api.ts`), an event (`events.ts`), what it may say (`eventInput.ts`), who may do what with it (`eventRules.ts`), the form (`eventForm.ts`), holidays and changes (`listInput.ts`), days and months (`calendar.ts`), the search and filters (`eventSearch.ts`), bookmarks (`bookmarks.ts`), addresses (`pages.ts`), error codes (`errors.ts`) |
| `src/translations.ts`, `src/admin/i18n.ts` | The app's own strings, each in all 10 languages |
| `src/admin/` | What the core's Admin dashboard has to know (`dashboard.ts`), and the app's own tabs. An event's form there is the public pages' `SubmitPage` |
| `server/test/`, `src/lib/*.test.ts`, `tests/e2e/` | Tests, with the helpers and checks of `@agt/core/testing/` |

## Libraries

To leave one out, remove its package from `package.json` and the `Dockerfile`, and what these files import from it.

| Library | Wired in |
| --- | --- |
| `@agt/agt-sign-in` | `server/app.ts`, `server/config.ts`, `server/context.ts`, `server/db.ts`, `server/schemas.ts`, `src/lib/api.ts`, `src/lib/errors.ts`, both string files, `src/App.tsx`, `src/admin/dashboard.ts`, `playwright.config.ts`, `config.example.yaml`, `.env.example` |
| `@agt/markdown-editor` | `src/components/SubmitPage.tsx`, `src/styles.css`, `src/translations.ts` |

## Working here

- A day is a number, and only `src/lib/calendar.ts` works with it: at the reader's UTC offset, never in the browser's time zone.
- An end at midnight does not touch the day that begins then.
- Who may do what with an event is in `src/lib/eventRules.ts` only: the server enforces it, and the pages offer what it allows.
- A visitor's AGT username goes to nobody but the Admin, and an event's submitter only to that member and the Moderators.
- The ALTCHA widget is loaded by `src/components/Captcha.tsx` only, in the build that works under the CSP.
- Bookmarks and the anthem's setting keep version 3's names and format in the browser, so its readers keep both.
- A new string goes into every language, and a new error code into `src/lib/errors.ts` with its text.
- A change that ships bumps the version (`npm version X.Y.Z --no-git-tag-version`) and gets an entry in `CHANGELOG.md`.
- One server test file: `node ../../core/build/bundle.mjs test server/test/events.test.ts`.

## Deviations

None from the shared look or behaviour. Each one would be in [`deviations.json`](deviations.json).
