# Guide for building AGT web apps

What the code of an app has to follow. Read it before you write or change an app, and see the
[template](../template/README.md) for a small app that does all of it.

It replaces the AGT Web Application Specification for the apps in this repository. Most of that text described work that
the core now does for every app, so it is not repeated here: what the core does is in [`core/README.md`](../core/README.md)
and its tests. [What became of each rule](spec-review.md) is recorded too.

When this guide and the code disagree, one of them is wrong: fix it, never work around it. Items marked ✓ are checked
automatically.

## 1. Principles

1. **Self-hosted.** An app runs entirely on its operator's machine. No cloud services, no CDNs, no telemetry.
2. **The apps are one family.** They look the same and behave the same. An app differs only in what it is about.
   Any other difference needs a good reason, written in its `deviations.json` ✓ and agreed with the maintainer.
3. **Safe by default.** Nobody has to change a setting to be safe, and `config.yaml` always wins over the dashboard.
4. **Recoverable and accountable.** Everything can be backed up and restored, and the Admin can see what happened.
5. **For everyone.** Every page is accessible and in all ten AGT languages.

## 2. What goes where

| Part | Holds | May use |
| --- | --- | --- |
| `core/` | What every app needs, or what safety, backups or the look depend on | Nothing else of the suite ✓ |
| `libraries/` | A feature that at least two apps need | The core ✓ |
| `apps/` | What makes sense in one app only | Libraries and the core |

- Never copy, patch or work around shared code in an app. If something is missing or does not fit, add it to the core or
  the library, as an option if apps differ, and use it from there.
- The core and the libraries never name an app ✓. The app passes in what they need, and connects one library to another.
- When unsure, start in the app. Moving a part to a library later is easy, and taking it out again is hard. When a second
  app needs it, move it.
- Code comes only from sources whose licence allows it. The AGT Screenshot Scanner is AGPL: take nothing from it.

## 3. Starting an app

`node scripts/new-app.mjs <name> "<title>" <port>` copies the template and names everything after the app: its folder,
package (`agt-<name>`), variables (`AGT_<NAME>_*`), cookies, database and Docker service. Do not invent other names. Each
app has its own port, listed in the [root README](../README.md).

Keep the template's files and folders where they are, so every app is found the same way. Its `Dockerfile`,
`docker-compose.yml` and entry pages change only in what the app adds, such as a library or an embed page.

## 4. The server

An app tells the core about itself in one `AppDefinition` (`server/app.ts`): its members' roles, images, settings, tables
and routes. The core builds the server from it. An app never sets up Fastify, a hook or a header itself.

**State.** Only `server/index.ts` reads `process.env` ✓. Everything else gets what it needs from the `AppContext`. Always
read `context.db` at the moment you use it, never from a copy: a restore puts another database there.

**Routes.** Every route is an entry of `route()` in the app's table; one registered any other way stops the start ✓. From
the entry follow the sign-in, the CSRF check, the rate limit, the audit entry and the API document, so state each
field truthfully:

- `auth`: `admin` under `/api/admin/` and `member` under `/api/member/` ✓. Elsewhere `none`, or `viewer` for a public
  read that shows a signed-in member more.
- `writesData`: whether it changes the main database or the uploads.
- `rateLimit` for a route that checks a password, takes an upload or lets visitors write: one of the core's limits, or an own
  one with `limit`. With `perMember` it counts each member instead of each address.
- `audit: true` for a GET that downloads or exports private data.
- `prepare` for slow work, such as asking another service. It runs before the data write, never inside it.
- Schemas for everything that goes in and out ✓. The answer holds only the fields its schema lists, so a public route
  gets a schema of its own with public fields only.

Resources are plural nouns: `GET` lists or reads, `POST` creates (`201`, `{ <resource>, notices }`), `PUT` replaces
(`200`, the same body), `DELETE` answers `204`, and an action is `POST …/{id}/<action>`. JSON names are camelCase. A list
that can grow without end is paged with `limit` and `cursor` (`server/cursor.ts`) and answers `{ items, nextCursor }`.

**Access.** The server decides, and hiding a button is not access control:

- Check the role in every member route with the app's `roleAtLeast()`.
- Where content has a security level (0 to 5, visitors read at 0), put the reader's level into the query itself. That
  includes counts, searches and feeds.
- Content that someone may not see answers `404 not_found`, exactly like content that does not exist.
- Two people can edit the same thing. A change names the `version` it was read at, and answers `409` if it is no longer
  the current one.
- Roles, levels and versions each need tests, also for who is refused.

**Errors.** Throw `HttpError(status, code, message, fields)` with a code of the core where one fits. A code of the app's
own is in `src/lib/errors.ts`, with a text in every language ✓.

**Logs.** Describe each change with `setAudit()`: what it was about, its name, and the names of changed fields or a count.
Log everything else through `app.log` or `request.log` with a `source`, never `console` ✓. No log, message or answer ever
holds a password, token, key, cookie, IP address, or what somebody wrote.

**Other services.** The server contacts another service only for an optional feature that is off until the Admin turns it
on, or when the Admin asks for it. Such a request goes to an address from `config.yaml` or `.env`, has a time and size
limit, follows no redirects, and happens outside the data write. Tests use a fake service on this machine, never the
real one.

**Embeds.** A page that other sites may show in a frame is an entry of `embedPages`. It shows only what visitors may read,
and reads no cookie.

**Never** accept SVG or trust a file's name or declared type, add CORS ✓, or loosen the core's headers. If a safety rule
is in the way of something that is really needed, stop and ask the maintainer.

## 5. Data

- SQLite, with one process per data directory. All SQL is in the app's repository, with parameters ✓. That is
  `server/repository.ts`, or one file per area in `server/repository/` when it gets long.
- The app has its own numbered list of migrations and touches only its own tables. Never edit or renumber a migration
  that was in a released version, betas included, also in the core and the libraries: add one. A backup of any earlier version has to survive it.
- Tables are `STRICT`, with IDs from `randomUUID()`, UTC times as ISO text ending in `Z`, and `created_at` and
  `updated_at`.
- Every function that writes calls `assertDataWrite()` first, and so fails in a test when a route or job forgot to
  declare the write. A backup could otherwise catch only half of it.
- A table that refers to `members` says what happens when the Admin deletes one: `ON DELETE CASCADE`, or `SET NULL` with
  the name kept as text. The README says so too.
- **Images:** record what each piece of content shows with `recordImageUses()`, in the same write. An image without a
  recorded use is deleted after a day. `readable` in the app's `ImagesDefinition` decides who may see an image, so it never
  allows more than the content's own page. A writer may add only images they uploaded.
- **Drafts:** an app where members write names `drafts` in its definition, and its page uses `useDraft` and `DraftsPage`. A draft is
  its writer's alone: no list, search, count, log or other member, the Admin included, learns what is in it. The app's write that
  saves the content calls `finishDraft()`, and the one that deletes it `deleteDraftsOf()`, each in the same transaction.
- **Jobs** are started in `start` and run through `context.operation.runJob()`, which keeps them away from a restore.

## 6. Settings

- Everything an operator chooses is in `config.yaml`, with a default, a range and a comment in `config.example.yaml` ✓.
  Unknown keys stop the start. What the Admin may also change in the dashboard is in `EDITABLE_SETTINGS`.
- Secrets are in `.env` only. A setting that decides where a secret is sent can only be set in `config.yaml`.
- The public settings hold only what a visitor may know.

## 7. Pages and look

- The app puts its pages in the core's `SiteFrame` and gives it only its name, its own header buttons and its pages. In
  the dashboard, it adds only its own tabs ✓.
- Use the core's parts for everything they cover: dialogs, buttons, menus, action bars, chips, fields, title bars,
  messages, icons, and the reading page ✓. Text is written in the library `@agt/markdown-editor` ✓, whose buttons no app
  changes. Never build a second version of a part, not even a slightly different one.
- An app's own stylesheet starts with the core's, and only adds to it. It never changes a token, a font or a shared
  class ✓. Colours come from the tokens (`var(--…)`), and text sizes are in `rem` ✓.
- Pages work from 300 px wide, and at double text size, without scrolling sideways. A wide table scrolls inside its own
  box. The layout changes at 1180, 760 and 520 px, and forms and the dashboard at 640 px.
- An app has one address with parameters, such as `/?note=<id>`, and no router ✓. Every page that is worth sharing has one.
- Show Markdown only with the core's `Markdown`, and check addresses that people enter with `safeHttpUrl()`. Never turn
  text into HTML ✓.
- Call the API only with `apiRequest()` ✓. Every load and every change shows that it is running, that it worked, or what
  went wrong. Never keep server data in the browser ✓; what a reader keeps there themselves, such as bookmarks, goes
  through `createBrowserStore()`.
- A form checks its input with the same functions in `src/lib/` as the server, and shows the server's errors at their
  fields.
- Something that cannot be undone asks first. Nothing plays sound until the reader turns it on.

## 8. Words and languages

- Every text that people see, also what only screen readers read, comes from `src/translations.ts` or
  `src/admin/i18n.ts`, in all ten languages, in the same pull request ✓. English left in another language counts as
  missing.
- Dates, times and numbers are written in the reader's language and time zone, with the core's functions or `Intl`.
- Show an error with `errorText()` or `fieldErrorText()`, never with the server's English `message`.
- What members write is shown as they wrote it.

## 9. Accessibility

The goal is WCAG 2.2 AA. The core's parts meet it, so this is about an app's own pages:

- Everything works with the keyboard alone, and shows where the focus is.
- Every field has a visible label, and every icon without text has a name.
- Nothing is told by colour alone. A new pair of colours has a contrast of at least 4.5:1 for text and 3:1 for controls.
- What changes without a new page is announced: `role="status"`, or `role="alert"` for an error that stops the reader.

## 10. Tests

- `npm run check` passes before every commit, and `npm run test:e2e` after a change to a page. Never skip or weaken a test.
- Every app calls the core's checks (`@agt/core/testing/`): versions, the API document, error codes, the example
  configuration and the strings. The template shows how.
- The app's own server tests cover its routes, who is refused, its migrations, and a backup with a restore.
- Its browser tests cover its own pages and dialogs: that they work, with the keyboard too, that axe finds nothing, and
  that they fit every width.
- Logic without React is in `src/lib/`, with tests next to it.

## 11. Technology

- Node.js 26, TypeScript, Fastify 5 with TypeBox, SQLite, React 19 and Vite 8. The versions are those of the template's
  `package.json`. A newer major version is taken for the whole suite at once.
- No router, state library, CSS framework or component library ✓. Any other new package needs a reason in the pull
  request. A package that runs a script when it is installed needs a decision in the root `package.json` ✓.
- Docker Compose is the only way to install an app. It listens on this machine only, over plain HTTP, and the README
  explains the TLS proxy in front of it. `docker-compose.yml` names the published image of the app's version ✓, and can build
  it too.

## 12. Versions and releases

Every app has its own version, by [SemVer](https://semver.org). It says what an update means to the people who run or use
the app:

| Level | When |
| --- | --- |
| Major | Somebody has to do something by hand: an operator, or someone whose program uses the API |
| Minor | Something new that needs no action |
| Patch | A fix |

- A pull request that changes what is shipped, also through the core or a library, sets the version of each app it
  changes, in `package.json` and `docker-compose.yml`, counted from its last release, and adds an entry for operators and users
  to its `CHANGELOG.md`. If the unreleased version is already high enough, it stays. Documents, tests and CI need neither.
- The newest heading is `## [X.Y.Z] - Unreleased`, and the version is the same in `package.json` ✓. A major version has
  **Upgrade notes** that say exactly what to do ✓.
- Before it is final, a version can be `-alpha.N` (incomplete), `-beta.N` (complete, can still change) or `-rc.N` (only
  corrections). Live sites run only final versions. Each stage has its own `CHANGELOG.md` section with what is new since
  the one before, and the final version's section combines them and replaces them.
- An update from one beta to the next keeps the data, as between final versions. A new app starts at `0.1.0` and becomes `1.0.0` when it goes live.
- Every pull request tests the update of each app from its last release, and the way back ✓. What an app stores for it is in its
  `tests/upgrade.mjs`, which stays as the last release's API wants it until the next one.
- Only the maintainer decides on a release. The release pull request follows the
  [checklist](../.github/PULL_REQUEST_TEMPLATE/release.md) and gives the version its date. Once it is merged and CI has passed on
  `main`, the maintainer runs the workflow **Release** (**Actions > Release > Run workflow**). For every app whose dated version has
  no tag yet, it publishes the Docker image, `ghcr.io/agtdarkshadow04/agt-<name>:X.Y.Z`, and creates the tag, `<name>-vX.Y.Z`, and the
  GitHub release with the `CHANGELOG.md` entries. Nobody creates a tag by hand, and a tag is never moved or deleted. GitHub keeps
  an app's first image private until the maintainer makes it public.

## 13. An app's documents

`AGENTS.md` is short and has the same parts in every app ✓: what the app is, **Where things live**, **Libraries**, **Working
here** and **Deviations**. It never repeats this guide or what the core does. Details go in files in the app's `docs/`.

`deviations.json` lists where the app differs from the shared look or behaviour, and is `[]` if it does not. An entry says
`what` differs, `why`, and whether it is `permanent`; one that is not names the `issue` that ends it. An app of another
organization may show its name and logo in the header (`brand`), and set the three accent colours in `src/brand.css` ✓.

The README is for the people who run the app. It starts with the line about AI (`> **AI Disclosure:** This software was created
using generative AI.`), what the app is, and what it never does (cloud, CDNs, outbound requests). Then, in this order, what
applies to the app:

1. Installation, TLS, upgrading, and going back to the version before (restoring the backup made before the upgrade)
2. First run, and removing the setup password afterwards
3. Configuration, and the dashboard
4. The app's own features, and members: their roles, what a deleted member leaves behind, and AGT sign-in with what is
   sent and stored
5. Every other service the app can contact: when, and with what
6. Backup and restore: what is in a backup, that it holds password hashes and has to stay private, that the logs are not in
   it, and that a deleted image stays in older ones
7. Logs: what they hold about people, and for how long
8. Troubleshooting, with a lost Admin password and a restore that failed
9. Development, and credits for the fonts
