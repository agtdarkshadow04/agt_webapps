# AGT Web Application Suite

The web apps of the Alliance of Galactic Travellers, and the code they share. The apps look and behave the same because
they use the same core. Each app is installed and released on its own.

| App | Folder | Port |
| --- | --- | --- |
| [AGT Dispatch](apps/dispatch/README.md), the community news feed | `apps/dispatch` | 8084 |
| [AGT Knowledge Base](apps/knowledge-base/README.md), guides and procedures | `apps/knowledge-base` | 8081 |
| [HTF Operations Log](apps/htf-operations-log/README.md), the HTF's archive | `apps/htf-operations-log` | 8083 |
| [AGT Event Calendar](apps/event-calendar/README.md), the AGT's events | `apps/event-calendar` | 8080 |
| [AGT Galactic Trivia](apps/trivia/README.md), the AGT's trivia game (moving in) | `apps/trivia` | 8082 |

The shared code is in `core/`, and features that only some apps have are in `libraries/`. The first four
apps are in beta: live sites keep the versions from the apps' former repositories until the final ones are
released. The other AGT apps move in one at a time. The
[roadmap](https://github.com/agtdarkshadow04/agt_webapps/issues/16) shows where we are.

To install an app, follow its README.

## Development

Requires Node.js 26 and npm 11.20 or newer within npm 11.

```bash
npm ci              # installs every app
npm run check       # lint, tests and build of the core, the libraries and every app
npm run test:e2e    # browser tests (once before: npx playwright install --with-deps chromium)
```

To run one app's scripts, use its folder, or add `--workspace apps/dispatch`.

The [guide](docs/guide.md) says what the code of an app has to follow. To start a new app, see the [template](template/README.md): one command copies it, and the copy is a working app.

The code is written with AI assistance and reviewed by the maintainer. Licensed under the [MIT License](LICENSE).
