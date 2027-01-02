# Agent guide — AGT Web Application Suite

One repository (npm workspaces) for every AGT web app and the code they share. The plan is the
[roadmap](https://github.com/agtdarkshadow04/agt_webapps/issues/16). Each app has its own `AGENTS.md`: read it before working in that app.

| Folder | What it holds |
| --- | --- |
| [`docs/guide.md`](docs/guide.md) | What the code of every app follows. Read it before you write any |
| [`core/`](core/README.md) | `@agt/core`: what every app shares, from the server and the look to backups and the dashboard |
| `libraries/` | Features that some apps use: [`agt-sign-in`](libraries/agt-sign-in/README.md), [`discord`](libraries/discord/README.md) and [`markdown-editor`](libraries/markdown-editor/README.md). Like the core, only source that each app compiles |
| `apps/` | One folder per app, with only what makes it unique |
| [`template/`](template/README.md) | AGT Template: a small working app, from which every new app starts, and the core's test app. A change to what an app has to do changes it too |
| `scripts/` | `new-app.mjs` starts a new app, and `release.mjs` finds what the Release workflow publishes |
| `.github/` | CI for every app, the Release workflow, and the release checklist |

## Rules

1. An app never copies or changes core code. If something is missing, add it to the core. The core never depends on a
   library or an app, a library never on another library or an app, and neither names an app: an app passes in what they
   need (`core/test/boundaries.test.ts` checks it).
2. When a second app needs a feature, the feature moves into a library.
3. An app overrides the shared look or behaviour only with an entry in its `deviations.json`. `core/test/look.test.ts` fails when an
   app redefines a token or a font, or restyles the page frame, and the compiler refuses an app's string that replaces
   one of the core's or a library's.
4. Before building a part: reuse working code from the current apps, else a well-maintained package, else build it.
5. A mistake that happens twice becomes an automatic check, not another rule here.

## Working here

- Node.js 26, npm 11.20 or newer. `npm ci` in the root, then `npm run check` before every commit. A UI change also runs
  `npm run test:e2e`.
- Branch from `main` and open a pull request. One concern per pull request. Never skip or weaken a test.
- There is one `package-lock.json`, in the root. `allowScripts` in the root `package.json` lists the approved install
  scripts.
- Only apps are released, with SemVer and tags like `dispatch-v2.0.0`. Major: someone has to do something by hand.
  Minor: something new that needs no action. Patch: a fix. Only the maintainer starts the Release workflow, which creates the tags.
- Never commit `.env` files, secrets or production data.
