# LibraryCraft image for a VPS (Vercel doesn't use it). Targets:
#   runner  (default) the app, on port 3000, runs as a non-root user
#   migrate           one-off job: `docker run --rm -e DATABASE_URL=<direct url> librarycraft-migrate`
FROM node:24-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

FROM base AS deps
# The schema is needed here because the package's postinstall runs `prisma generate`.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
# Dummy values: lib/env.ts validates at import time, and `next build` imports it. Real values are set at runtime.
ENV NODE_ENV=production \
    NEXT_PUBLIC_APP_URL=http://localhost:3000 \
    DATABASE_URL=postgresql://build:build@localhost:5432/build \
    AUTH_SECRET=build-only
RUN pnpm prisma generate && pnpm build

FROM deps AS migrate
CMD ["pnpm", "prisma", "migrate", "deploy"]

FROM node:24-slim AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN useradd --system --uid 1001 app
COPY --from=build --chown=app /app/.next/standalone ./
COPY --from=build --chown=app /app/.next/static ./.next/static
COPY --from=build --chown=app /app/public ./public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.js"]
