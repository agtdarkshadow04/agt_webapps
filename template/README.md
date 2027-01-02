# AGT Template

> **AI Disclosure:** This software was created using generative AI.

<!-- template -->
The starting point for a new app of the [AGT Web Application Suite](../README.md), and a small working app: notes that
Editors write in Markdown and everyone reads. Everything else an AGT app needs comes from the core and the libraries,
and is set up here. It is not released.

## Starting a new app

In the suite's root, with the app's folder name, its name for people and a free port:

```bash
node scripts/new-app.mjs event-calendar "AGT Event Calendar" 8085
npm install
npm run check --workspace apps/event-calendar
```

The new app runs and passes its tests as it is. Then replace the notes with what the app is about:

1. `server/migrations/`, `server/repository.ts`, `server/noteRoutes.ts` and `server/schemas.ts`: its data and routes.
2. `src/lib/api.ts`: the roles of its members.
3. `src/lib/notes.ts`, `src/lib/pages.ts` and `src/components/`: its pages, from the core's parts.
4. `src/translations.ts` and `src/admin/i18n.ts`: its strings, in every language.
5. Its tests, this README and `AGENTS.md`.

Leave out a library it does not need: `AGENTS.md` lists where each one is wired in.
<!-- /template -->

It runs completely locally with **Docker Compose**: a Fastify server with a SQLite database serves the public pages and
an admin dashboard. There are no cloud services and no third-party CDNs. The server makes no outbound requests, except
to AGT IAM while [AGT sign-in](#agt-sign-in) is on (off by default).

## Installation

Requirements: Docker with the Compose plugin. In this folder:

```bash
cp config.example.yaml config.yaml
cp .env.example .env
```

Set a temporary `AGT_TEMPLATE_SETUP_PASSWORD` in `.env`, then start the app:

```bash
docker compose up -d --build
```

It is at `http://localhost:8089/`, over plain HTTP and on this host only. For other machines, put a TLS proxy in front:
[`deploy/Caddyfile.example`](deploy/Caddyfile.example) is a complete Caddy configuration. Set `server.trustProxy` in
`config.yaml` to the address the app sees the proxy connect from. Never expose the plain HTTP port itself.

## First run

1. Open `/admin`, enter the setup password, and choose the Admin's username and a new password.
2. Remove `AGT_TEMPLATE_SETUP_PASSWORD` from `.env` and restart with `docker compose up -d`.

## Members

Everyone reads notes. Members with an account sign in on the public site:

| Role | What they can do |
| --- | --- |
| Reader | Read |
| Editor | Also write, change and delete notes, and upload images |

The Admin creates local members in the dashboard's **Members** tab, and can change their usernames there. The Admin account is not a member.

### AGT sign-in

Members can also sign in with their AGT account. Register the app with AGT IAM, set `AGT_TEMPLATE_IAM_API_KEY` in `.env`
and the `iam` section in `config.yaml`, and turn on **AGT sign-in** in the settings. `iam.roleMap` says which AGT IAM
tier becomes which role.

## Configuration

[`config.example.yaml`](config.example.yaml) lists every key of `config.yaml` with its default. What `config.yaml` sets
cannot be changed in the dashboard. Secrets are in `.env` only.

## Backup and restore

The dashboard's **Backup & restore** tab downloads everything (data, settings and images) as one ZIP file, and restores
one. A backup holds password hashes: keep it private. Before every restore the app saves a backup of its own in
`backups/` in the data directory.

## Development

See the [suite's README](../README.md#development). In this folder:

```bash
npm run dev:server  # the server on 127.0.0.1:8089, with data in ./data/
npm run dev         # the pages on :5173, with the API of :8089
npm run check       # lint, tests and build
npm run test:e2e    # browser tests
```

Licensed under the [MIT License](LICENSE).
