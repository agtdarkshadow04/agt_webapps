# syntax=docker/dockerfile:1
# Built from the suite's root: docker build -f apps/knowledge-base/Dockerfile .

# ---- build: compile native modules, build the SPA and the server bundle
FROM node:26-bookworm-slim AS build
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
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
RUN npm run build --workspace apps/knowledge-base && npm prune --omit=dev

# ---- runtime: slim Node 26 image, non-root user (DEP-1)
FROM node:26-bookworm-slim AS runtime
# The repository that the published image belongs to.
LABEL org.opencontainers.image.source=https://github.com/agtdarkshadow04/agt_webapps
# Inside the container the app listens on every interface; docker-compose.yml publishes the port on the host's
# loopback interface only (SEC-4).
ENV NODE_ENV=production \
    AGT_KNOWLEDGE_BASE_CONFIG_FILE=/app/config.yaml \
    AGT_KNOWLEDGE_BASE_SERVER_HOST=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /suite/apps/knowledge-base/package.json ./
COPY --from=build --chown=node:node /suite/node_modules ./node_modules
COPY --from=build --chown=node:node /suite/apps/knowledge-base/dist ./dist
COPY --from=build --chown=node:node /suite/apps/knowledge-base/dist-server ./dist-server
RUN mkdir -p /app/data && chown node:node /app/data
USER node
VOLUME ["/app/data"]
EXPOSE 8081
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8081/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "dist-server/index.mjs"]
