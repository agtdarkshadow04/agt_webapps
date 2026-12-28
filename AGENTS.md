# Agent guide — AGT Web Application Suite

One repository (npm workspaces) for every AGT web app and the code they share. The plan is the
[roadmap](https://github.com/agtdarkshadow04/agt_webapps/issues/16). Each app has its own `AGENTS.md`: read it before working in that app.

| Folder | What it holds |
| --- | --- |
| `core/` | `@agt/core`: what every app shares. `server/`: starting and running an app's server (`AppDefinition` in `app.ts` is what an app tells it about itself), the one table of routes (`route.ts`), from which access, limits, auditing and data writes follow, security headers, error handling, passwords, first-run setup and Admin sign-in, members (`members.ts`: accounts, sessions, Remember me and the Members tab; an app that has them sets `members` in its `AppDefinition` with its roles, whether it uses AGT security levels, and any other way to sign in as a `SignInMethod`, which keeps its own data in the app's tables), images (`images.ts` and `imageRoutes.ts`: uploading, who may read one, My images, the Images tab and deleting unused ones; an app that has them sets `images` in its `AppDefinition` with the content that uses them and who may read it, records the uses with `recordImageUses()` in every write of that content, and finds those of a text with `markdownUploads.ts`), the API document, `config.yaml` and the dashboard settings with their routes, backup and restore with its lock and ZIP files, the server log and audit log with their routes, opening SQLite and running the separate lists of migrations of the core and the app (`schema.ts`). Apps import `@agt/core/server/<file>`, and esbuild bundles it into their server. `ui/`: the look and the parts of the pages: `styles.css`, the one stylesheet an app imports first (`base.css`: tokens, fonts, buttons, fields, notes; `frame.css`; `dialog.css`; `actions.css`; `messages.css`; `members.css`; `article.css`; `images.css`), `Reader.tsx` (the page of one article: the `TitleBar`, the action bar, and the `ContentsPane` beside the text), `TitleBar` (the head of every page; it takes focus when the page opens), `Markdown.tsx` (the one renderer of what members write, on a page and in a preview, SEC-12), `SiteFrame.tsx` (the header with its standard buttons, the notification bar, the maintenance notice, the page area and the AGT Links footer), `Dialog.tsx` (`Dialog` and `ConfirmDialog`: every dialog of every app, the admin dashboard's too; an app builds none of its own, and `core/test/look.test.ts` checks it), `QuietButton` and `QuietLink` (every icon without text on a page, with its name as a tooltip, `useTooltip.tsx`, in place of `title`), `MenuButton` (a menu of named entries with icons), `ActionBar` (a row of quiet icons, which can stay pinned below the header; the app keeps that choice in its own settings), `usePageNotices` (what a part of the page tells the reader about an action, in the `NotificationBar` below the header; a field's, a dialog's or a short form's message stays in it, and `clearNotices()` of `lib/notices.ts` clears the page's when the app opens another), `Chip` and `RemovableChip` (every rounded label: a status, a level, a filter; in a list with the class `chips`), `SettingsDialog`, `SignInPage`, `MemberAccount` (the account dialog and signing out) and `useMemberSession` (who is signed in), `ImageDialog` (uploading an image with its description) and `MyImagesPage`, the labelled fields `TextField` and `FormField`, `HeaderButton`, `NavLink` and every icon. `ui/admin/`: the whole Admin dashboard (`AdminApp.tsx`: setup, sign-in, the header, the tabs with Images and Members (`ImagesAdmin` and `MembersAdmin` in the definition), Settings, Server log, Audit log, Backup & restore and Account, its strings in `lib/adminTranslations.ts`); an app passes it an `AdminDefinition` (`context.tsx`) with its own tabs, and builds nothing else of it. `lib/`: code without React: the languages and the core's own strings (`translations.ts`), the display settings and where a browser keeps them (`displaySettings.ts`), calling the API (`client.ts`), members' fields, roles and calls (`members.ts`, where an app names its roles by augmenting `AppMembers`, and `memberApi.ts`), small checks (`validation.ts`), the core's error codes and the text of every error (`errors.ts`), the page's messages (`notices.ts`), the Markdown parser with the headings of a text (`markdown.ts`) and links styled as buttons (`markdownButtons.ts`), the paths and types of uploaded images and their calls (`uploads.ts`, `imageApi.ts`), checked addresses (`urls.ts`), saving a file (`download.ts`), the logs' times and filters (`logs.ts`, `datetime.ts`), and whether the server is in maintenance (`maintenance.ts`). `public/`: the logo and the fonts, which every app serves (`publicDir` in its Vite config) |
| `apps/dispatch/` | AGT Dispatch, the first app. The core is taken out of it step by step |
| `.github/` | CI for every app, and the release checklist |

`libraries/`, `template/` and `docs/` appear with the first code that belongs there.

## Rules

1. An app never copies or changes core code. If something is missing, add it to the core. The core never depends on an
   app or names one: an app passes in what the core needs (`core/test/boundaries.test.ts` checks it).
2. When a second app needs a feature, the feature moves into a library.
3. An app overrides the shared look or behaviour only with a documented deviation. `core/test/look.test.ts` fails when an
   app redefines a token or a font, or restyles the page frame, and the compiler refuses an app's string that replaces
   one of the core's.
4. Before building a part: reuse working code from the current apps, else a well-maintained package, else build it.
5. A mistake that happens twice becomes an automatic check, not another rule here.

## Working here

- Node.js 26, npm 11.20 or newer. `npm ci` in the root, then `npm run check` before every commit. A UI change also runs
  `npm run test:e2e`.
- Branch from `main` and open a pull request. One concern per pull request. Never skip or weaken a test.
- There is one `package-lock.json`, in the root. `allowScripts` in the root `package.json` lists the approved install
  scripts.
- Only apps are released, with SemVer and tags like `dispatch-v2.0.0`. Major: someone has to do something by hand.
  Minor: something new that needs no action. Patch: a fix. Tag only when the maintainer asks.
- Never commit `.env` files, secrets or production data.
