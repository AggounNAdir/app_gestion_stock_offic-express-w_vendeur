# syntax=docker/dockerfile:1

# ── Étape 1 : compilation du front (Vite) ──────────────────────────────
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ── Étape 2 : image d'exécution (sans outils de build) ─────────────────
FROM node:22-alpine AS runtime
# tini : arrêt propre du conteneur (docker stop) et récupération des signaux
RUN apk add --no-cache tini
WORKDIR /app
ENV NODE_ENV=production \
    API_ENV=production

# Dépendances de production seulement (tsx est dans "dependencies")
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# Code serveur, script de rotation et front compilé
COPY tsconfig.json server.ts ./
COPY src/server ./src/server
COPY scripts ./scripts
COPY --from=build /app/dist ./dist

# Dossier des sauvegardes (monté par docker-compose), inscriptible par l'utilisateur non-root
RUN mkdir -p /app/backups && chown node:node /app/backups

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node_modules/.bin/tsx", "server.ts"]
