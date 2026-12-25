# ---------- Stage 1: build ----------
# Has all the dev tools (TypeScript etc). We only keep what it produces.
FROM node:24-alpine AS build
WORKDIR /app

# Copy only the package files first, so Docker can cache the install step.
# If only source code changes, this layer is reused and npm ci is skipped.
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci

COPY apps apps
RUN npm run build

# ---------- Stage 2: run ----------
# Small final image: production packages + the compiled JS only.
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --workspace @krikbuzz/server && npm cache clean --force

# Argon2 is compiled code. Fail the build here if it can't load, instead of after a deploy.
RUN node -e "import('@node-rs/argon2').then((a) => a.hash('test'))"

COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/web/dist apps/web/dist

# Don't run as root inside the container.
USER node
EXPOSE 3000

# Docker asks the app "are you alive?" every 30 s.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "apps/server/dist/index.js"]
