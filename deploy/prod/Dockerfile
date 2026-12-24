# Một Dockerfile, hai image: api (Node) và web (Caddy + file tĩnh). Build từ thư mục gốc teamboard.
FROM node:24.14.0-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci

FROM deps AS build
COPY apps apps
COPY packages packages
RUN npm run build:api && npm run build:web

# Chỉ thư viện chạy thật của api (bỏ devDependencies).
FROM node:24.14.0-bookworm-slim AS api-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --omit=dev --workspace=@teamboard/api --workspace=@teamboard/contracts

FROM node:24.14.0-bookworm-slim AS api
ENV NODE_ENV=production
WORKDIR /app
COPY --from=api-deps /app ./
COPY --from=build /app/packages/contracts/dist packages/contracts/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/drizzle apps/api/drizzle
# Volume tệp đính kèm kế thừa chủ sở hữu của thư mục này.
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
WORKDIR /app/apps/api
EXPOSE 3001
CMD ["node", "dist/server.js"]

FROM caddy:2.10-alpine AS web
COPY deploy/prod/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
