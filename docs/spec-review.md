# What became of the specification's rules

Decided while writing the [guide](guide.md), in December 2026. This page is a record: nobody has to read it to build an
app.

The [last draft](https://github.com/agtdarkshadow04/agt_webapp_specification/blob/e8de1cddcebfbb1eb2786fc889678280f0ade763/agt-webapp-spec.md)
of the AGT Web Application Specification (9.0.0, never released) had 359 rules. Each one was compared with the code of
the suite:

| Now | Rules | Meaning |
| --- | --- | --- |
| Core | 143 | The core or a library does it for every app, and its tests check it |
| Guide | 111 | Whoever builds an app still follows it. Most are said more briefly |
| Corrected | 36 | It did not fit the suite or its code. What holds now is in the last column |
| Later | 39 | Agreed, but not built yet |
| Removed | 30 | No longer needed |

A § is a section of the guide. File names without a folder are in `core/server/`, and parts of pages in `core/ui/`.

## The spec itself

| Rules | Now | Where, or why |
| --- | --- | --- |
| SPEC-1 to SPEC-10 | Removed | There are no separate copies of a spec, no versions of it and no upgrades between them: the guide always belongs to the same commit as the code. The rule index and the app profile existed only to keep separate repositories in step, so neither is needed |

## Layers, names and technology

| Rules | Now | Where, or why |
| --- | --- | --- |
| LAY-1 | Guide | §2; checked by `core/test/boundaries.test.ts` |
| LAY-2 to LAY-4 | Guide | §2 |
| NAME-1 | Guide | §3; `scripts/new-app.mjs` checks the name and the port. The registry is the table in the root README |
| NAME-2 | Corrected | §3; the script names everything. Tables need no prefix: two lists that make the same table fail in every test |
| NAME-3 | Core | `core/lib/client.ts` sends the header, and `authentication.ts` asks for it |
| STACK-1 | Corrected | §11. The draft asked for TypeScript 7.1, but the suite uses 7.0. The versions are now only in `package.json` |
| STACK-2, STACK-3 | Guide | §11; checked by `core/test/apps.test.ts` |
| STACK-4 | Guide | Root `AGENTS.md`: one lock file for the suite |
| STACK-5, STACK-6 | Corrected | §11 and the release checklist: versions are raised for the whole suite, not app by app |
| STACK-7 | Guide | §11; checked in CI |

## Repository and shared code

| Rules | Now | Where, or why |
| --- | --- | --- |
| REPO-1 | Corrected | §3. The template is the layout |
| REPO-2 | Guide | Done once, in the root `.gitignore` and `.dockerignore` |
| REPO-3 | Guide | §7 and §10 |
| PKG-1, PKG-4, PKG-6 | Removed | The core is not a package with releases. Every app uses the core of its own commit, and gets a fix at once |
| PKG-2 | Guide | §2 |
| PKG-3 | Corrected | Only `engine-strict` is left, in the root `.npmrc` |
| PKG-5 | Corrected | §3. There is no file check against the template: the look, the code and the Docker start of every app are checked instead |
| PKG-7 | Guide | §10 |

## The app's part of the core's rules

| Rules | Now | Where, or why |
| --- | --- | --- |
| APP-1 | Guide | §4; reading the environment is checked by `core/test/apps.test.ts` |
| APP-2 to APP-5 | Guide | §4 |
| APP-6, APP-7 | Guide | §5. Rebuilding a table: see MIG-4 |
| APP-8 | Guide | §6 |
| APP-9, APP-10 | Guide | §4, Logs |
| APP-11 | Guide | §4, Access, and §5 |
| APP-12 | Guide | §5, Images |
| APP-13 | Guide | §7 |
| APP-14, APP-15 | Guide | §4 |
| APP-16, APP-18 | Guide | The libraries' READMEs |
| APP-17 | Later | [#8](https://github.com/agtdarkshadow04/agt_webapps/issues/8) |
| APP-19 to APP-22 | Guide | §7; mostly checked by `core/test/look.test.ts` and `apps.test.ts` |
| APP-23 | Corrected | The template has the entry pages. There is no `/theme.js` before [#5](https://github.com/agtdarkshadow04/agt_webapps/issues/5) |
| APP-24 | Guide | §9 |
| APP-25 | Guide | §8 |
| APP-26 | Later | [#10](https://github.com/agtdarkshadow04/agt_webapps/issues/10) |
| APP-27 | Later | With the first app that shows portal codes. The font and its class are in the core |
| APP-28 | Guide | §13 |
| APP-29 | Corrected | `earlier` in `core/server/schema.ts` moves a database from before the core. See ADO and MIG |
| APP-30 | Guide | §10 |
| APP-31 | Guide | The editor's README |

## Server and API

| Rules | Now | Where, or why |
| --- | --- | --- |
| SRV-1 | Core | `startup.ts`; the app's part is in §4 |
| SRV-2 | Core | `app.ts` |
| SRV-3 | Corrected | `context.ts`. The lock is `operation`, there are no alerts yet, and an app adds its own secrets in `ownContext` |
| SRV-4 | Corrected | §5. A small app has one `repository.ts`, which it splits when it gets long |
| SRV-5 to SRV-11 | Core | `errorHandler.ts`, `logs.ts`, `startup.ts`, `app.ts` |
| SRV-12 | Corrected | `route.ts`. An image or another path outside `/api/` is an entry with `hide`, not in a second table |
| API-1, API-10, API-11, API-13 | Core | `route.ts`, `openapi.ts`, and `checkApiDocument()` |
| API-2, API-3, API-4, API-5, API-7, API-8 | Guide | §4 and §5 |
| API-6 | Core | `http.ts`, `errorHandler.ts`, `lib/errors.ts`, and `checkErrorCodes()` |
| API-9 | Guide | §4; checked by `core/test/apps.test.ts` |
| API-12 | Corrected | §12. A breaking change is a major version, without a period of deprecation (VER-10) |
| API-14 | Removed | No app has an interactive API page, and nothing asks for one |

## Data, uploads and configuration

| Rules | Now | Where, or why |
| --- | --- | --- |
| DATA-1, DATA-11 | Removed | Removed in the draft already |
| DATA-2 | Guide | §5 |
| DATA-3, DATA-4, DATA-5 | Core | `schema.ts`, `sqlite.ts`. What an app follows is in §5 |
| DATA-6, DATA-7, DATA-8 | Guide | §5 |
| DATA-9, DATA-10 | Core | `images.ts`, `config.ts` |
| UPL-1 to UPL-6 | Core | `images.ts`, `imageRoutes.ts`, `repository/uploads.ts`. Recording the uses is in §5 |
| UPL-7 | Guide | §13 |
| UPL-8 | Corrected | Part of the move of each app's database, in its `earlier.reshape` |
| CFG-1, CFG-4 | Guide | §6; `checkConfigExample()` |
| CFG-2, CFG-3 | Core | `config.ts`, `startup.ts` |
| CFG-5 to CFG-10 | Core | `config.ts`, `settings.ts`, `settingsRoutes.ts`, `publicSettings.ts`. What an app follows is in §6 |

## Accounts

| Rules | Now | Where, or why |
| --- | --- | --- |
| AUTH-1 to AUTH-6, AUTH-8, AUTH-9 | Core | `adminAuth.ts`, `session.ts`, `passwords.ts`, `authentication.ts` |
| AUTH-7 | Guide | §13 |
| MEM-1 to MEM-11 | Core | `members.ts`, `memberRoutes.ts`, `memberSession.ts`, `SignInPage`, `MemberAccount`, and the Members tab. Checking roles and levels is in §4 |
| IAM-1 to IAM-6, IAM-8 to IAM-11 | Core | The library `agt-sign-in` |
| IAM-7 | Corrected | The library `agt-sign-in`. Its table is `agt_accounts` |
| IAM-12 | Guide | §13 |
| IAM-13 | Later | [#11](https://github.com/agtdarkshadow04/agt_webapps/issues/11) |

## Security

| Rules | Now | Where, or why |
| --- | --- | --- |
| SEC-1 to SEC-7 | Core | `headers.ts`, `authentication.ts`, `route.ts`, `config.ts`. What an app follows is in §4 |
| SEC-8 | Core | `repository/secrets.ts`. What an app follows is in §4 and §6 |
| SEC-9, SEC-10 | Core | `images.ts`, `zip.ts` |
| SEC-11 | Guide | §7; checked by `core/test/apps.test.ts` |
| SEC-12, SEC-13 | Core | `Markdown.tsx`, `lib/urls.ts`. What an app follows is in §7 |
| SEC-14 | Guide | §4, Other services |
| SEC-15 | Guide | The template's `docker-compose.yml`; checked in CI |
| DSC-1, DSC-2, DSC-4 to DSC-7 | Core | The library `discord` |
| DSC-3 | Guide | The library's README |
| DSC-8 | Later | [#8](https://github.com/agtdarkshadow04/agt_webapps/issues/8) |

## Optional features of one app

| Rules | Now | Where, or why |
| --- | --- | --- |
| ALT-1 to ALT-5 | Later | With the first app that lets visitors send something: the Event Calendar |
| FET-1 to FET-7 | Guide | §4, Other services, has what holds for every app. Only Dispatch fetches a list, so the rest is in its own code and tests |
| EMB-1, EMB-3 | Guide | §4, Embeds. The page and its tests are the app's |
| EMB-2 | Core | `headers.ts` (`embedPages`). The app checks its own setting of allowed sites |

## Backups

| Rules | Now | Where, or why |
| --- | --- | --- |
| BAK-1 to BAK-3, BAK-5, BAK-7 to BAK-11 | Core | `backup.ts`, `restore.ts`, `restoreMarker.ts`, `dataWrite.ts` |
| BAK-4 | Core | `restore.ts`. Checking for enough free space comes with [#6](https://github.com/agtdarkshadow04/agt_webapps/issues/6) |
| BAK-6, BAK-12 | Removed | Removed in the draft already |
| BAK-13 to BAK-17 | Later | [#6](https://github.com/agtdarkshadow04/agt_webapps/issues/6) |

## Logs

| Rules | Now | Where, or why |
| --- | --- | --- |
| LOG-1 to LOG-13, LOG-15, LOG-16, LOG-18 to LOG-22 | Core | `logs.ts`, `logRoutes.ts`, `audit.ts`, and the two tabs |
| LOG-14 | Guide | §4, Logs |
| LOG-17, LOG-23 | Guide | §13. That backups leave the logs out is done by the core |

## Pages and look

| Rules | Now | Where, or why |
| --- | --- | --- |
| FE-1 | Corrected | The template. One theme colour until [#5](https://github.com/agtdarkshadow04/agt_webapps/issues/5) |
| FE-2 to FE-6 | Guide | §7, with `client.ts`, `displaySettings.ts` and `useView` |
| FE-7 | Guide | §7. The icons are in the core; checked by `core/test/apps.test.ts` |
| FE-8 | Guide | §10 |
| UI-1 | Corrected | `ui/base.css`. The tokens have one theme until [#5](https://github.com/agtdarkshadow04/agt_webapps/issues/5) |
| UI-2 | Later | [#5](https://github.com/agtdarkshadow04/agt_webapps/issues/5) |
| UI-3 to UI-11 | Core | `ui/`. An app adds to it as §7 says |
| UI-12, UI-13 | Guide | §7 |
| UI-14 | Later | With the first app that shows portal codes. The font and its class are in the core |
| UI-15 | Core | `core/public/`; checked by `core/test/look.test.ts` |
| UI-16 | Corrected | `ui/styles.css`, which has one file for each part |
| UI-17 to UI-19 | Core | `SiteHeader`, `SiteFooter`, and the shared parts |
| UI-20 | Core | The library `markdown-editor` |

## Accessibility and languages

| Rules | Now | Where, or why |
| --- | --- | --- |
| A11Y-1 | Guide | §9. The light theme comes with [#5](https://github.com/agtdarkshadow04/agt_webapps/issues/5) |
| A11Y-2, A11Y-6 | Core | `Dialog.tsx`, `SettingsDialog.tsx` |
| A11Y-3 to A11Y-5 | Guide | §9 |
| I18N-1 | Core | `lib/translations.ts` |
| I18N-2, I18N-3, I18N-5, I18N-6 | Guide | §8; `checkTranslations()` and `checkErrorTexts()` |
| I18N-4 | Core | `SettingsDialog.tsx`. The theme comes with [#5](https://github.com/agtdarkshadow04/agt_webapps/issues/5), the file with [#10](https://github.com/agtdarkshadow04/agt_webapps/issues/10) |
| PRF-1 to PRF-5 | Later | [#10](https://github.com/agtdarkshadow04/agt_webapps/issues/10) |

## Installation, tests and documents

| Rules | Now | Where, or why |
| --- | --- | --- |
| DEP-1, DEP-2, DEP-4, DEP-10 | Guide | §11. The template has the files; CI starts every app with them |
| DEP-3, DEP-6 to DEP-9 | Removed | Removed in the draft already |
| DEP-5 | Guide | §13 |
| TEST-1 | Guide | The template's `package.json` |
| TEST-2 to TEST-5 | Guide | §10. The core tests what it does itself |
| TEST-6 | Guide | §10, with `core/testing/browser.ts` and `playwright.ts` |
| TEST-7 to TEST-9 | Guide | The release checklist |
| DOC-1 | Corrected | §13, shorter: what operators need, not one text for each rule |
| DOC-2, DOC-3 | Corrected | §13. `deviations.json` lists differences from the shared look and behaviour, not from rules; checked by `core/test/apps.test.ts` |

## Versions and working

| Rules | Now | Where, or why |
| --- | --- | --- |
| VER-1, VER-2 | Core | `checkVersions()` |
| VER-3 to VER-6 | Corrected | §12. The levels are those of the roadmap: a major version is one that somebody has to do something for |
| VER-7 | Corrected | §12: `-alpha`, `-beta` and `-rc` |
| VER-8, VER-9 | Guide | §12; the changelog is checked by `checkVersions()` |
| VER-10 | Removed | A period in which old names keep working is too much for the few people who run these apps. A break is a major version with upgrade notes |
| VER-11 | Corrected | §12: tags are `<name>-vX.Y.Z` |
| VER-12, VER-13 | Guide | §12, §13 and the release checklist |
| WF-1 | Removed | The suite has one branch, `main`, and no live site is built from a branch |
| WF-2 | Removed | Commits no longer name rules |
| WF-3, WF-5 | Guide | Root `AGENTS.md`, §8, §10 and §12 |
| WF-4 | Guide | §4, at its end |

## Building the core

| Rules | Now | Where, or why |
| --- | --- | --- |
| CORE-1, CORE-5 | Core | `core/test/`, `core/testing/` |
| CORE-2 to CORE-4 | Removed | The core and the libraries are not released |
| CORE-6 | Guide | §2 |
| CON-1 | Corrected | `AppDefinition` and `AdminDefinition`, not one list for all kinds of owners |
| CON-2 | Corrected | Routes, tables and strings that collide are refused. There is no such check for settings |
| CON-3 | Corrected | An app reads its secrets with the function of each library, and passes them on |
| CON-4 to CON-6 | Core | `SignInMethod`, `roles` and `images` of the definition |
| CON-7 | Corrected | A restore brings a backup up to date first, and then looks for the tables of the newest version only |
| CON-8 | Guide | §5. SQLite refuses to delete a member that such a table still names |
| CON-9 | Core | `embedPages` |
| CON-10 | Removed | Every app is changed in the same commit as the core |
| CON-11 | Core | `start` and `onRestore` of the definition |
| CON-12 | Later | With the first app whose members have fields of their own |
| MIG-1 to MIG-3, MIG-6 | Core | `schema.ts` and its tests |
| MIG-4 | Later | With the first migration that rebuilds a table others refer to. Only the one step of `earlier` can do that today |
| MIG-5 | Corrected | Not built. When an app moves in, `earlier.versions` says which lists have already run |
| ADO-1 to ADO-4 | Corrected | `earlier` in `schema.ts`, and `backupBeforeUpgrade()`, which writes `pre-upgrade-backup-<timestamp>.zip` |
| ADO-5 | Later | With the next app that moves in, if its log tables differ from the core's |

## Alerts and email

| Rules | Now | Where, or why |
| --- | --- | --- |
| ALR-1 to ALR-9 | Later | [#8](https://github.com/agtdarkshadow04/agt_webapps/issues/8) |
| MAIL-1 to MAIL-5 | Later | [#9](https://github.com/agtdarkshadow04/agt_webapps/issues/9) |
