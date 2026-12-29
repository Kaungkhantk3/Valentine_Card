# Build context: apps/web. Builds the site, then serves it with Caddy, which
# also handles HTTPS and forwards API and photo requests (see Caddyfile).
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Baked into the JavaScript at build time: rebuild after changing it.
ARG VITE_API_URL
RUN test -n "$VITE_API_URL" || { echo "VITE_API_URL is required"; exit 1; }
RUN npm run build

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
