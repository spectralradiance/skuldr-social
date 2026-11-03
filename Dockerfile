# syntax=docker/dockerfile:1
FROM node:24-alpine AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/lexicons/package.json packages/lexicons/
RUN npm ci

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Web: Next.js standalone server.
FROM node:24-alpine AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/drizzle ./apps/web/drizzle
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

# Worker: background feed fetcher, shares the web app's source.
FROM build AS worker
WORKDIR /repo/apps/web
ENV NODE_ENV=production
USER node
CMD ["npx", "tsx", "src/worker/index.ts"]
