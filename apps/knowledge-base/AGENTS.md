# Agent guide — AGT Knowledge Base

Read the suite's [`AGENTS.md`](../../AGENTS.md) and its [guide](../../docs/guide.md) first: their rules hold here. This file has only what is the app's own.

The app: articles that members write in Markdown, each for readers at or above its security level. It is moving in from
`agt_knowledge_base`: [`docs/move.md`](docs/move.md) lists what that app does, what is here, and what was decided. Port **8081**, variables `AGT_KNOWLEDGE_BASE_*`.

## Where things live

| Path | Purpose |
| --- | --- |
| `server/app.ts` | The app as the core sees it: everything below, wired together. `server/index.ts` starts it |
| `server/config.ts` | The name, the port, and the sections and settings of `config.yaml` (each one also in `config.example.yaml`) |
| `server/db.ts`, `server/migrations/` | The app's own tables. Never edit a released migration: add one |
| `server/repository.ts` | All SQL. A function that writes calls `assertDataWrite()`, and every write of an article keeps its version, its search words, its tags and the images it shows, the thumbnail too |
| `server/articleRoutes.ts`, `server/tagRoutes.ts`, `server/feedbackRoutes.ts`, `server/schemas.ts` | The routes with their schemas. A field that a schema leaves out is not sent |
| `server/access.ts` | The reader's level, and the roles that each write needs |
| `server/images.ts`, `server/drafts.ts`, `server/backup.ts` | What the core has to know about articles to show their images, to keep what Editors are writing, and to restore them |
| `src/App.tsx`, `src/components/` | The pages, in the core's `SiteFrame` |
| `src/components/articlePdf.tsx` | An article as a PDF. Loaded with the first download. `html2pdf.js` stops at CSS colours it does not know, so `.article-pdf` in `src/styles.css` replaces them all |
| `src/lib/` | Shared with the server: roles (`api.ts`), the rules of an article and who may do what (`articles.ts`), tags (`tags.ts`), thumbnails (`thumbnails.ts`), the list's search, filters and orders (`articleList.ts`), "Was this helpful?" (`feedback.ts`), addresses (`pages.ts`), error codes (`errors.ts`) |
| `src/translations.ts`, `src/admin/i18n.ts` | The app's own strings, each in all 10 languages |
| `src/admin/dashboard.ts`, `src/admin/DataPanel.tsx` | What the core's Admin dashboard has to know, and the app's own Data tab |
| `move/` | Turns a backup of version 3 into one this version restores: [`README.md`](move/README.md). It goes away once the maintainer has switched |
| `server/test/`, `src/lib/*.test.ts`, `tests/e2e/` | Tests, with the helpers and checks of `@agt/core/testing/` |

## Libraries

To leave one out, remove its package from `package.json` and the `Dockerfile`, and what these files import from it.

| Library | Wired in |
| --- | --- |
| `@agt/agt-sign-in` | `server/app.ts`, `server/config.ts`, `server/context.ts`, `server/db.ts`, `server/schemas.ts`, `src/lib/api.ts`, `src/lib/errors.ts`, both string files, `src/App.tsx`, `src/admin/dashboard.ts`, `playwright.config.ts`, `config.example.yaml`, `.env.example` |
| `@agt/markdown-editor` | `src/components/WritePage.tsx`, `src/styles.css`, `src/translations.ts` |

## Working here

- An article above the reader's security level does not exist for them: `404` on every route, and no list, count or search
  shows a trace of it. The role never decides what someone reads.
- An article changes only at the `version` it was read at (`409 article_changed`), so nobody overwrites another's work
  unseen. Every change, a pin too, keeps the whole article as a version in `article_revisions`.
- A draft (`drafts` in the core) is its writer's alone. Readers, versions and the search know nothing of it until it is saved, and
  that write ends it (`finishDraft()`).
- A tag is stored once, so a new name or colour, or deleting it, changes no version of an article.
- An earlier version is for members at or above the level it had, and so is an image that only earlier versions show
  (`server/images.ts`). Changes to reading, levels or images need a test in `server/test/articles.test.ts`.
- A new string goes into every language, and a new error code into `src/lib/errors.ts` with its text.
- A change that ships bumps the version (`npm version X.Y.Z --no-git-tag-version`) and gets an entry in `CHANGELOG.md`.
- One server test file: `node ../../core/build/bundle.mjs test server/test/articles.test.ts`.

## Deviations

None from the shared look or behaviour. Each one would be in [`deviations.json`](deviations.json).
