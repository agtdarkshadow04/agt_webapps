# `@agt/core`

What every AGT app shares. It is source code only: each app compiles the parts it uses, so nothing here is built or
released on its own. Apps and libraries import `@agt/core/<folder>/<file>`.

What an app has to do itself is in the [guide](../docs/guide.md). The [template](../template/README.md) uses everything
below.

## What an app gets

| It tells the core | It gets |
| --- | --- |
| `AppDefinition` (`server/app.ts`) | The server: security headers, errors, first-run setup and Admin sign-in, settings, backup and restore, both logs, the API document, and the built pages |
| `members` in it | Member accounts, sessions, Remember me, and the Members tab. `roles` are the app's; another way to sign in is a `SignInMethod` |
| `images` in it | Uploading, by members and with `adminUploads` by the Admin, who may read an image, My images, the Images tab, and deleting unused ones |
| `drafts` in it | What a member writes saves itself, for them alone, until the app's own write puts it into the content |
| `AdminDefinition` (`ui/admin/context.tsx`) | The whole dashboard. The app adds only its own tabs |
| Its pages, in `SiteFrame` | The header, the messages below it, the maintenance notice and the footer |

## `server/`

| Files | What they do |
| --- | --- |
| `startup.ts` | Starting and stopping, and the one line that says why an app refuses to start |
| `app.ts`, `route.ts` | Building the server, and the one table of routes. Sign-in, limits, auditing and data writes follow from a route's entry |
| `authentication.ts`, `adminAuth.ts`, `session.ts`, `passwords.ts` | The Admin: setup, sign-in, sessions and password hashes |
| `members.ts`, `memberRoutes.ts`, `memberSchemas.ts`, `memberSession.ts` | Members |
| `images.ts`, `imageRoutes.ts`, `markdownUploads.ts` | Images, and finding those that a text shows |
| `drafts.ts` | Private drafts: their routes, and what an app says about its content |
| `config.ts`, `settings.ts`, `settingsRoutes.ts`, `publicSettings.ts` | `config.yaml`, the dashboard's settings, and what visitors may know of them. The file wins, then the dashboard, then the default |
| `schema.ts`, `sqlite.ts`, `migrations/` | Opening the database. The core, each library and the app have separate lists of migrations. `earlier` in an app's schema moves a database from before the core |
| `repository/` | The SQL of the core's tables |
| `dataWrite.ts` | The lock between data writes, backups and restores, and running jobs |
| `backup.ts`, `backupRoutes.ts`, `restore.ts`, `restoreMarker.ts`, `durable.ts`, `zip.ts` | Backup and restore. A restore that is cut short never starts as an empty app |
| `logs.ts`, `logRoutes.ts`, `audit.ts` | The server log and the audit log, in a file of their own that no backup or restore touches |
| `headers.ts`, `errorHandler.ts`, `http.ts`, `cursor.ts`, `atom.ts`, `openapi.ts`, `schemas.ts` | Headers, errors, multipart forms, pages of a list in any order, an Atom feed, and the API document |

## `ui/`

An app's stylesheet imports `ui/styles.css` first: tokens, fonts and every shared class.

| Files | What they are |
| --- | --- |
| `SiteFrame`, `SiteHeader`, `SiteFooter`, `HeaderButton`, `NavLink`, `MaintenanceNotice` | The frame of every public page |
| `useUnsavedWork` | Every page where somebody writes uses it: leaving saves a draft, or asks. Show its `dialog`, and go on with `finish` once the work is sent |
| `useDraft`, `useDraftCount`, `DraftsPage`, `ChangedMeanwhile` | Private drafts, with `useUnsavedWork` in them: saving as somebody types, their number in the header, their list, and the comparison when the content was changed meanwhile |
| `useView`, `usePublicSettings`, `useDisplaySettings`, `useMemberSession` | The page that the address names, the settings, and who is signed in |
| `TitleBar`, `Reader`, `ContentsPane`, `Markdown` | The head of every page, and the page of one article. `Markdown` is the only renderer of what members write |
| `ShareLinks` | Below an article: its link, and other sites for one that visitors may read |
| `TextDiff` | What changed between two texts, line by line |
| `ActionBar`, `QuietButton`, `QuietLink`, `MenuButton`, `useTooltip` | Actions: a row of quiet icons with tooltips, and a menu |
| `SearchField`, `FiltersButton`, `FiltersDialog`, `ActiveFilters` | Searching and filtering a list, in its action bar |
| `Dialog`, `ConfirmDialog` | Every dialog |
| `NotificationBar`, `usePageNotices` | What a page tells the reader about an action. A field's or a dialog's message stays there |
| `Chip`, `RemovableChip` | Every rounded label: a status, a level, a filter |
| `StatTable`, `Stats` | The tables of a Statistics dialog |
| `TextField`, `FormField` | Labelled fields with their help and error |
| `SignInPage`, `MemberAccount`, `SettingsDialog`, `ImageDialog`, `ImageBrowser`, `MyImagesPage` | Whole pages and dialogs |
| `Icons` | Every icon |
| `admin/` | The dashboard |

## `lib/`

Code without React, which the server uses too: the languages and the core's strings (`translations.ts`,
`adminTranslations.ts`), error codes and their texts (`errors.ts`), calling the API (`client.ts`), display settings,
members and their roles (`members.ts`; an app names its roles by augmenting `AppMembers`), checks, times, addresses,
uploads, drafts (`drafts.ts`), Markdown, an article as a file (`markdownFile.ts`), share links (`share.ts`), a text's excerpt (`excerpt.ts`), what changed between two texts (`diff.ts`), colours that stay readable (`colors.ts`) and a reader's search words (`search.ts`).

## `public/`, `build/` and `testing/`

`public/` has the logo and the fonts with their licences. Every app serves them (`publicDir` in its Vite configuration).
`build/bundle.mjs` bundles an app's server and runs its tests.

`testing/` is what the apps' tests share: a test server with helpers (`server.ts`), the checks that every app has to pass
(`checks.ts`, `translations.ts`), and the setup and helpers of the browser tests (`browser.ts`, `playwright.ts`). `upgrade.mjs` tests the update from an app's last release in CI, with the data of the app's `tests/upgrade.mjs`.

`core/test/` tests the core, and checks what holds for the whole suite: `boundaries.test.ts` who may use whom,
`look.test.ts` the shared look, and `apps.test.ts` the code of every app.

## Rule numbers in comments

Comments name rules of the former specification, such as BAK-8. Their full text is in its
[last draft](https://github.com/agtdarkshadow04/agt_webapp_specification/blob/e8de1cddcebfbb1eb2786fc889678280f0ade763/agt-webapp-spec.md),
and the [review](../docs/spec-review.md) says what still holds. New code explains itself instead of naming a number.
