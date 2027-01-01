# Agent guide — AGT Galactic Trivia

Read the suite's [`AGENTS.md`](../../AGENTS.md) and its [guide](../../docs/guide.md) first: their rules hold here. This file has only what is the app's own.

The app: quizzes by category that everyone plays. Editors write questions, and Moderators review them. Version 2 is in [its former repository](https://github.com/agtdarkshadow04/agt_trivia); what has moved in so far is in [`docs/move.md`](docs/move.md). Port **8082**, variables `AGT_TRIVIA_*`.

## Where things live

| Path | Purpose |
| --- | --- |
| `server/app.ts` | The app as the core sees it: everything below, wired together. `server/index.ts` starts it |
| `server/config.ts` | The name, the port, and the sections and settings of `config.yaml` (each one also in `config.example.yaml`) |
| `server/db.ts`, `server/migrations/`, `server/repository/moveToCore.ts` | The app's own tables, and how a database of 2.x, or of the unreleased 3.0.0, becomes one of these. The migrations 1 to 22 are the former repository's and are never edited |
| `server/repository/` | All SQL. A function that writes calls `assertDataWrite()` |
| `server/quizRoutes.ts`, `server/quiz.ts`, `server/schemas.ts` | Drawing a quiz and checking an answer, with their schemas. A field that a schema leaves out is not sent |
| `server/attempts.ts`, `server/keys.ts` | The signed attempt of each quiz, and the app's keys. Drawing a quiz writes nothing |
| `server/dailyRoutes.ts`, `server/daily.ts` | The Daily Challenge, worked out from the day and a key. Only members' attempts are stored |
| `server/rankedRoutes.ts`, `server/rankedRuns.ts`, `server/rankedBoard.ts` | Ranked mode: runs by the server's clock, with the job that ends those that were left; the ratings, the board, seasons and the Hall of Fame |
| `server/resultRoutes.ts`, `server/results.ts` | Members' score history, graded by the server |
| `server/questionRoutes.ts`, `server/repository/questionReview.ts` | Writing and review. `src/lib/questionAccess.ts` says who may do what, and `src/lib/questionInput.ts` what a question must have |
| `server/reportRoutes.ts`, `server/categoryRoutes.ts` | Members' reports of a question, and the categories that Moderators manage. `src/lib/reports.ts` and `src/lib/categories.ts` check them |
| `server/gameRoutes.ts` | The Admin's choice of categories for the Daily Challenge and ranked runs, and the seasons. `src/lib/seasons.ts` checks them |
| `server/importRoutes.ts`, `src/lib/sheetImport.ts` | The import of the Google Sheet from its CSV files. It goes once the data is in |
| `server/homeRoutes.ts` | Everything on the home page, in one answer |
| `server/images.ts`, `server/backup.ts` | What the core has to know about categories and questions to show their images and to restore them |
| `src/App.tsx`, `src/components/` | The pages, in the core's `SiteFrame`. `QuestionView.tsx` is one question of any type |
| `src/lib/` | Shared with the server: roles (`api.ts`), the types (`questionTypes.ts`), what counts as right (`grading.ts`, `answerMatching.ts`), addresses (`pages.ts`), error codes (`errors.ts`), the days and streaks (`daily.ts`), the points and times of ranked runs (`ranked.ts`). For the browser: a quiz being played (`quizSession.ts`), the form of a question (`questionForm.ts`) |
| `src/translations.ts`, `src/admin/i18n.ts` | The app's own strings, each in all 10 languages |
| `src/admin/dashboard.ts` | What the core's Admin dashboard has to know, with the app's own tabs: `GamePanel.tsx` and `ImportPanel.tsx` |
| `server/test/`, `src/lib/*.test.ts`, `tests/e2e/` | Tests, with the helpers and checks of `@agt/core/testing/` |

## Libraries

To leave one out, remove its package from `package.json` and the `Dockerfile`, and what these files import from it.

| Library | Wired in |
| --- | --- |
| `@agt/agt-sign-in` | `server/app.ts`, `server/config.ts`, `server/context.ts`, `server/db.ts`, `server/schemas.ts`, `src/lib/api.ts`, `src/lib/errors.ts`, both string files, `src/App.tsx`, `src/admin/dashboard.ts`, `playwright.config.ts`, `config.example.yaml`, `.env.example` |

## Working here

- No answer to a question leaves the server before the player has answered it: not in a field, an error, the order of its items, or a log. A ranked run does not say it afterwards either.
- An answer is right as a whole or wrong. Only `src/lib/grading.ts` decides it.
- Every step of the review goes into `question_events`, in the transaction that changes the question. Neither a question's text, a note nor a report's words go into a log.
- In a request, a value that can be null is `orNull()`: `Nullable()` turns null into an empty value before it is checked.
- Questions and categories are in English on every page, so their texts have `lang="en"`. True and False are translated.
- A new string goes into every language, and a new error code into `src/lib/errors.ts` with its text.
- A change that ships bumps the version (`npm version X.Y.Z --no-git-tag-version`) and gets an entry in `CHANGELOG.md`.
- One server test file: `node ../../core/build/bundle.mjs test server/test/quiz.test.ts`.

## Deviations

None from the shared look or behaviour. Each one would be in [`deviations.json`](deviations.json).
