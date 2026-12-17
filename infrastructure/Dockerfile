FROM node:24-bookworm-slim AS runtime
WORKDIR /srv/temply
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/ apps/
COPY packages/ packages/
COPY services/ services/
RUN npm ci --omit=dev --ignore-scripts --workspace @temply/api --workspace @temply/admin --workspace @temply/mail-ingress \
    && mkdir -p /var/lib/temply/attachments \
    && chown node:node /var/lib/temply/attachments
USER node

FROM node:24-bookworm-slim AS web-build
WORKDIR /srv/temply
ENV CI=1 EXPO_OFFLINE=1
COPY package.json package-lock.json ./
COPY apps/ apps/
COPY packages/ packages/
COPY services/ services/
COPY scripts/ scripts/
COPY design/ design/
RUN npm ci --ignore-scripts
RUN npm run build:web

FROM caddy:2-alpine AS web
COPY infrastructure/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /srv/temply/apps/web/dist /var/www/temply
