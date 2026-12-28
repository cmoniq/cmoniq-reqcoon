# Standalone container image for @cmoniq/cmoniq-reqcoon.
# Build context: this package directory (or the mirrored cmoniq/cmoniq-reqcoon repository).
# Lives under /app so /workspace stays free for read-only workspace inputs mounts.
FROM node:22-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS builder

WORKDIR /app
COPY package.json tsconfig.json ./
COPY src ./src

RUN npm install --ignore-scripts --no-audit --no-fund \
 && npx --no-install tsc \
 && npm prune --omit=dev

FROM node:22-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS runtime

ENV NODE_ENV=production
WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends git \
 && rm -rf /var/lib/apt/lists/* \
 && git config --system --add safe.directory '*'

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist/src ./dist/src
COPY design-system ./design-system
COPY assets ./assets

ARG VERSION=0.0.0
ARG REVISION=unknown
ARG SOURCE_URL=https://github.com/cmoniq/cmoniq-reqcoon

LABEL org.opencontainers.image.title="reqcoon" \
      org.opencontainers.image.description="Requirement-to-code alignment engine and topology cockpit" \
      org.opencontainers.image.source="${SOURCE_URL}" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.licenses="Apache-2.0"

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.REQCOON_PORT||'4173')+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["node", "dist/src/cli.js"]
