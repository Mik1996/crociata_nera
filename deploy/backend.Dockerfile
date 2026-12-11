# Next.js backend (backend/): API, authentication and war sync scheduler.

# --- build -------------------------------------------------------------------
FROM node:24.23.0-alpine3.24 AS build
WORKDIR /app
ENV NODE_OPTIONS=--max-old-space-size=1536 NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY backend/ ./
RUN npm run build

# --- runtime -----------------------------------------------------------------
FROM node:24.23.0-alpine3.24
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001 HOSTNAME=0.0.0.0
# System fonts for the pieces of names the announcement fonts lack (emoji, other scripts), drawn by
# Pango through sharp (src/modules/announcements/image/svg-text.ts).
RUN apk add --no-cache fontconfig font-noto font-noto-cjk font-noto-emoji
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
# Files of the site the announcement pictures are drawn with (src/lib/assets/site-assets.ts).
COPY --chown=node:node public/assets/fonts/pdf ./site-assets/assets/fonts/pdf
COPY --chown=node:node public/commendations ./site-assets/commendations
COPY --chown=node:node public/images/clan-crest-black.webp public/images/clan-crest-red.webp public/images/clan-crest-gold.webp public/images/neutral-crest.webp ./site-assets/images/
# Every 1024 px Crusader: the announcements draw the stand ones, the registry of the clans imports
# them all once (migrateAllianceClans).
COPY --chown=node:node public/images/crusader/*-1024.webp ./site-assets/images/crusader/
# The identity of the site before it was configurable, imported once (migrateSiteIdentity).
COPY --chown=node:node public/icons ./site-assets/icons
COPY --chown=node:node public/images/crusader/crusader-trio-*.webp ./site-assets/images/crusader/
COPY --chown=node:node public/game/war-leagues ./site-assets/game/war-leagues
COPY --chown=node:node public/game/league-tiers/large ./site-assets/game/league-tiers/large
COPY --chown=node:node public/flags ./site-assets/flags
USER node
EXPOSE 3001
CMD ["node", "server.js"]
