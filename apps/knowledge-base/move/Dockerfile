# syntax=docker/dockerfile:1
# The converter for backups of version 3 (README.md). Built from the suite's root:
#   docker build -f apps/knowledge-base/move/Dockerfile -t kb-move .
FROM node:26-bookworm-slim
# pg_restore of the PostgreSQL version that made the backups, from PostgreSQL's own packages. The rest is for native modules.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl python3 make g++ \
  && curl -fsSL --max-time 30 --retry 5 --retry-all-errors --retry-delay 3 \
    -o /usr/share/keyrings/postgresql.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  && echo "deb [signed-by=/usr/share/keyrings/postgresql.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends postgresql-client-18 \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /suite
COPY package.json package-lock.json .npmrc ./
COPY core/package.json core/
COPY libraries/agt-sign-in/package.json libraries/agt-sign-in/
COPY libraries/markdown-editor/package.json libraries/markdown-editor/
COPY apps/knowledge-base/package.json apps/knowledge-base/
RUN npm ci
COPY core core
COPY libraries libraries
COPY apps/knowledge-base apps/knowledge-base
RUN npm run build:move --workspace apps/knowledge-base
WORKDIR /backup
ENTRYPOINT ["node", "/suite/apps/knowledge-base/dist-server/move.mjs"]
