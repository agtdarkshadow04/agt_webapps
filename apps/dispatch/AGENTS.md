# Agent guide — AGT Dispatch

Read the suite's [`AGENTS.md`](../../AGENTS.md) and its [guide](../../docs/guide.md) first: their rules hold here. This
file has only what is the app's own.

The app: the community news feed of the Alliance of Galactic Travellers. Members write articles, Editors approve them, and
readers see them newest first, each at or below their AGT security level. Port **8084**, variables `AGT_DISPATCH_*`.

## Where things live

How each part works, and what must not break, is in [`docs/architecture.md`](docs/architecture.md): read the section of the
part you change. Why it works that way is in [`docs/PLAN.md`](docs/PLAN.md).

| Path | Purpose |
| --- | --- |
| `server/app.ts` | The app as the core sees it: everything below, wired together. `server/index.ts` starts it |
| `server/config.ts`, `server/context.ts` | The sections and settings of `config.yaml` (each one also in `config.example.yaml`), and what the app adds to the core's context |
| `server/db.ts`, `server/migrations/` | The app's own tables, and the upgrade of a 1.x database |
| `server/repository.ts` | All SQL. Readers find articles only through its `READABLE` |
| `server/articleRoutes.ts`, `server/discoveryRoutes.ts` | Reading: the front page, an article, categories, search, author pages, statistics and the Atom feed |
| `server/articleWorkflow.ts`, `server/articleWriteRoutes.ts` | Writing, review and deletion, and the job that publishes and deletes on time |
| `server/articleExport.ts` | Markdown export. The import runs in the browser |
| `server/civilizations.ts`, `server/listFetch.ts` | The civilization list and its sync |
| `server/discord.ts`, `server/embed.ts` | What is posted to Discord, and the headlines that other sites embed |
| `server/images.ts`, `server/drafts.ts`, `server/backup.ts` | What the core has to know about articles to show their images, to keep changes that are not saved yet, and to restore them |
| `src/App.tsx`, `src/components/` | The pages, in the core's `SiteFrame` |
| `src/admin/` | The app's own dashboard tabs, Articles and Civilizations, and `dashboard.ts`, what the core's dashboard has to know |
| `src/embed/` | The page that other sites embed (`embed.html`) |
| `src/lib/` | Shared with the server: roles (`api.ts`), who may do what with an article (`articleRules.ts`), the write page's form (`articleForm.ts`), checks (`validation.ts`), addresses (`pages.ts`), error codes (`errors.ts`) |
| `src/translations.ts`, `src/admin/i18n.ts` | The app's own strings, each in all 10 languages |
| `docs/API.md` | The API's conventions, routes and error codes. A new code goes there too |
| `server/test/`, `src/lib/*.test.ts`, `tests/e2e/` | Tests, with the helpers and checks of `@agt/core/testing/` |

## Libraries

| Library | Wired in |
| --- | --- |
| `@agt/agt-sign-in` | `server/app.ts`, `server/config.ts`, `server/db.ts`, `server/schemas.ts`, `src/lib/api.ts`, `src/lib/errors.ts`, both string files, `src/App.tsx`, `src/admin/dashboard.ts`, `playwright.config.ts`, `config.example.yaml`, `.env.example` |
| `@agt/discord` | `server/app.ts`, `server/config.ts`, `server/db.ts`, `server/backup.ts`, `server/discord.ts`, `server/repository.ts`, `src/lib/errors.ts`, `src/admin/i18n.ts`, `src/admin/dashboard.ts`, `playwright.config.ts`, `config.example.yaml`, `.env.example` |
| `@agt/markdown-editor` | `src/components/WritePage.tsx`, `src/styles.css`, `src/translations.ts` |

## Working here

- An article above a reader's level does not exist for them: `404`, in every list, count and feed, for its author too.
- Who may see and do what with an article is decided only in `src/lib/articleRules.ts`. Change its tests with it.
- An article changes only at the `version` it was read at (`409 conflict`), and every step adds a row to `article_events`.
- A new string goes into every language, and a new error code into `src/lib/errors.ts` with its text.
- A change that ships gets an entry in `CHANGELOG.md`, and raises the version if the unreleased one is not high enough.
- One server test file: `node ../../core/build/bundle.mjs test server/test/writing.test.ts`. One browser test file, after
  `npm run build`: `npx playwright test tests/e2e/list.spec.ts`.
- `#5` to `#60` in comments and in `docs/` are issues of the app's former repository, `agtdarkshadow04/agt_dispatch`.

## Deviations

None from the shared look or behaviour. Each one would be in [`deviations.json`](deviations.json).
