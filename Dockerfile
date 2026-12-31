# syntax=docker/dockerfile:1.7
# Imágenes de producción (Etapa 9, D-051). Las usa docker-compose.prod.yml:
#   herramientas → migraciones, usuario de la base, cifrado de legado y primer Administrador
#   api          → la API compilada, solo con dependencias de producción, sin privilegios
#   web          → Caddy con el frontend compilado: HTTPS, archivos estáticos y proxy a la API
# El entorno de desarrollo usa Dockerfile.dev.

FROM node:22-bookworm-slim AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
# Detrás de un proxy con certificado propio (opcional, solo para compilar): --secret id=ca,src=ca.crt
RUN --mount=type=secret,id=ca --mount=type=cache,target=/root/.npm \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; \
    npm ci --no-audit --no-fund

FROM dependencias AS fuente
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
COPY db db

FROM fuente AS herramientas
ENV NODE_ENV=production
USER node
CMD ["sh", "-c", "npm run db:migrate && npm run db:rol-app && npm run db:cifrar-legado"]

FROM fuente AS compilacion
RUN npm run build -w @ciep/api && npm run build -w @ciep/web

FROM node:22-bookworm-slim AS api
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=secret,id=ca --mount=type=cache,target=/root/.npm \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; \
    npm ci --omit=dev --no-audit --no-fund --workspace @ciep/api
COPY --from=compilacion /app/apps/api/dist apps/api/dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--enable-source-maps", "apps/api/dist/server.js"]

FROM caddy:2-alpine AS web
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=compilacion /app/apps/web/dist /srv
