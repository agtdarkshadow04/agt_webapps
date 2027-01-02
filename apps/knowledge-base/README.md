# AGT Knowledge Base

> **AI Disclosure:** This software was created using generative AI.

The guides, procedures and field notes of the Alliance of Galactic Travellers. Members write them in Markdown, and each
article is for readers at or above its security level.

> **Beta.** Version 4 is being tested. Live sites stay on
> [version 3](https://github.com/agtdarkshadow04/agt_knowledge_base) until 4.0.0 is released. To test with a copy of your
> data, follow [Try it beside the old one](move/README.md#2-try-it-beside-the-old-one).

It runs completely locally with **Docker Compose**: a Fastify server with a SQLite database serves the public pages and
an admin dashboard. There are no cloud services and no third-party CDNs. The server makes no outbound requests, except
to AGT IAM while [AGT sign-in](#agt-sign-in) is on (off by default).

## Installation

Requirements: Docker with the Compose plugin. Installations run released versions, never `main`. Replace
`knowledge-base-vX.Y.Z` with one from the [releases page](https://github.com/agtdarkshadow04/agt_webapps/releases):

```bash
git clone https://github.com/agtdarkshadow04/agt_webapps.git
cd agt_webapps
git checkout knowledge-base-vX.Y.Z
cd apps/knowledge-base
```

```bash
cp config.example.yaml config.yaml
cp .env.example .env
```

Set a temporary `AGT_KNOWLEDGE_BASE_SETUP_PASSWORD` in `.env`, then start the app:

```bash
docker compose up -d
```

This downloads the image of this version, for computers with an x86-64 processor. `docker compose up -d --build` builds it from
this folder instead, on any.

It is at `http://localhost:8081/`, over plain HTTP and on this host only. For other machines, put a TLS proxy in front:
[`deploy/Caddyfile.example`](deploy/Caddyfile.example) is a complete Caddy configuration. Set `server.trustProxy` in
`config.yaml` to the address the app sees the proxy connect from. Never expose the plain HTTP port itself.

## First run

1. Open `/admin`, enter the setup password, and choose the Admin's username and a new password.
2. Remove `AGT_KNOWLEDGE_BASE_SETUP_PASSWORD` from `.env` and restart with `docker compose up -d`.

## Members

Visitors read the articles of security level 0, unless `access.allowPublicBrowsing` is off. Members sign in on the public
site. They read and write articles up to their own security level (0–5), whatever their role:

| Role | What they can do |
| --- | --- |
| Editor | Write articles, see and compare their versions, change those that are not protected, choose their tags and thumbnail, upload images, and say whether an article was helpful |
| Moderator | Also pin, protect, verify, restore and delete articles, change protected ones, manage the tags, and see on the **Feedback** page how many members found each article helpful, but not who |

What an Editor writes is kept as a private draft until **Save**, and **My drafts** in the header lists them. Nobody else sees a
draft, and deleting a member deletes theirs.

The Admin creates local members in the dashboard's **Members** tab, and can change their usernames there. The Admin account is not a member. Its **Data** tab counts
the articles and lists them all, at every level, without their text.

### AGT sign-in

Members can also sign in with their AGT account. Register the app with AGT IAM, set `AGT_KNOWLEDGE_BASE_IAM_API_KEY` in `.env`
and the `iam` section in `config.yaml`, and turn on **AGT sign-in** in the settings. `iam.roleMap` says which AGT IAM
tier becomes which role. Their security level comes from AGT IAM too.

## Configuration

[`config.example.yaml`](config.example.yaml) lists every key of `config.yaml` with its default. What `config.yaml` sets
cannot be changed in the dashboard. Secrets are in `.env` only.

## Backup and restore

The dashboard's **Backup & restore** tab downloads everything (data, settings and images) as one ZIP file, and restores
one. A backup holds password hashes: keep it private. Before every restore the app saves a backup of its own in
`backups/` in the data directory.

## Upgrading

Read the **Upgrade notes** in [`CHANGELOG.md`](CHANGELOG.md), and download a backup. Then, in this folder:

```bash
git fetch --tags
git checkout knowledge-base-vX.Y.Z
docker compose up -d
```

An older version can't open the data of a newer one. To go back, check out the earlier tag, start it with an empty data
volume and `AGT_KNOWLEDGE_BASE_SETUP_PASSWORD` set, create any Admin account and restore that backup.

## Coming from version 3

Version 3 kept its data in PostgreSQL. [Bringing it along](move/README.md) takes a backup of it, one command and a restore.

## Development

See the [suite's README](../../README.md#development). In this folder:

```bash
npm run dev:server  # the server on 127.0.0.1:8081, with data in ./data/
npm run dev         # the pages on :5173, with the API of :8081
npm run check       # lint, tests and build
npm run test:e2e    # browser tests
```

Licensed under the [MIT License](LICENSE).
