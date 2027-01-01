# Agent guide — HTF Operations Log

Read the suite's [`AGENTS.md`](../../AGENTS.md) and its [guide](../../docs/guide.md) first: their rules hold here. This file has only what is the app's own.

The app: the operations logs of the HTF, which Travellers write, Archivists review and everyone reads. A log is plain text, because its CSV is what the AGT History App reads. Version 1 is in [its former repository](https://github.com/agtdarkshadow04/agt_htf_operations_log). Port **8083**, variables `AGT_HTF_OPERATIONS_LOG_*`.

## Where things live

| Path | Purpose |
| --- | --- |
| `server/app.ts` | The app as the core sees it: everything below, wired together. `server/index.ts` starts it |
| `server/config.ts` | The name, the port, and the sections and settings of `config.yaml` (each one also in `config.example.yaml`) |
| `server/db.ts`, `server/migrations/`, `server/repository/moveToCore.ts` | The app's own tables, and how a database of 1.x becomes one of these. Never edit a migration, 1.x's included: add one |
| `server/repository.ts`, `server/repository/writing.ts` | All SQL. A function that writes calls `assertDataWrite()`, and every write of a log keeps its images' uses, its names and its search entry in step |
| `server/logWorkflow.ts` | Writing, review and proposed changes: each step, who may take it (`src/lib/logRules.ts`), its version check and its entry in the history |
| `server/publicLogRoutes.ts`, `server/memberLogRoutes.ts`, `server/adminLogRoutes.ts`, `server/schemas.ts` | The routes with their schemas. A field that a schema leaves out is not sent |
| `src/lib/processedLogsCsv.ts` | The published CSV. It must stay byte for byte what the HTF's sheet published: `tests/fixtures/sheet/ProcessedLogs.csv`, which is never edited |
| `server/discord.ts` | What is posted to Discord, and when a log can be announced |
| `server/images.ts`, `server/drafts.ts`, `server/backup.ts` | What the core has to know about logs to show their images, to keep changes that are not saved yet, and to restore them |
| `src/App.tsx`, `src/components/` | The pages, in the core's `SiteFrame` |
| `src/lib/` | Shared with the server: roles (`api.ts`), a log's fields (`logFields.ts`) and what they may say (`logInput.ts`), the write page's form (`logForm.ts`), who may do what with one (`logRules.ts`), addresses (`pages.ts`), the search and filters (`logSearch.ts`), error codes (`errors.ts`) |
| `src/translations.ts`, `src/admin/i18n.ts` | The app's own strings, each in all 10 languages |
| `src/admin/dashboard.ts`, `src/admin/LogsPanel.tsx` | What the core's Admin dashboard has to know, and the app's own tab |
| `server/test/`, `src/lib/*.test.ts`, `tests/e2e/` | Tests, with the helpers and checks of `@agt/core/testing/` |

## Libraries

To leave one out, remove its package from `package.json` and the `Dockerfile`, and what these files import from it.

| Library | Wired in |
| --- | --- |
| `@agt/agt-sign-in` | `server/app.ts`, `server/config.ts`, `server/context.ts`, `server/db.ts`, `server/schemas.ts`, `src/lib/api.ts`, `src/lib/errors.ts`, both string files, `src/App.tsx`, `src/admin/dashboard.ts`, `playwright.config.ts`, `config.example.yaml`, `.env.example` |
| `@agt/discord` | `server/app.ts`, `server/config.ts`, `server/context.ts`, `server/db.ts`, `server/backup.ts`, `server/discord.ts`, `server/repository/writing.ts`, `server/repository/moveToCore.ts`, `src/lib/errors.ts`, `src/admin/i18n.ts`, `src/admin/dashboard.ts`, `playwright.config.ts`, `config.example.yaml`, `.env.example` |

## Working here

- Significance levels, event types and galaxies are stored in English, as the AGT History App knows them, and translated only for display.
- A new string goes into every language, and a new error code into `src/lib/errors.ts` with its text.
- A change that ships bumps the version (`npm version X.Y.Z --no-git-tag-version`) and gets an entry in `CHANGELOG.md`.
- One server test file: `node ../../core/build/bundle.mjs test server/test/publicLogs.test.ts`.

## Deviations

The HTF's logo, name and three accent colours (`src/brand.ts`, `src/brand.css`), written down in [`deviations.json`](deviations.json). Nothing else differs.
