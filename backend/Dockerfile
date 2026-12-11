# Prisma 7 + stack requieren Node 24.10+.
FROM node:24.10-alpine AS builder
WORKDIR /app
# Corepack trae Yarn 4; respeta la versión declarada en package.json#packageManager
RUN corepack enable
COPY package.json yarn.lock .yarnrc.yml prisma.config.ts ./
COPY prisma ./prisma
RUN yarn install --immutable
COPY . .
# Prisma 7: generate ya no es automático tras instalar; hay que invocarlo explícito.
RUN yarn prisma generate && yarn build

FROM node:24.10-alpine
WORKDIR /app
# Imagen de producción: los avisos (push, correo, WhatsApp) salen de verdad
# aunque el servidor no defina NODE_ENV=production (ver comun/compuerta-saliente).
# Una variable de entorno del contenedor manda sobre el archivo .env.
# Para usar esta imagen en pruebas: `docker run -e MODO_SALIENTE=dry-run ...`.
ENV MODO_SALIENTE=real
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./
COPY --from=builder /app/src/generated ./src/generated
COPY --from=builder /app/package.json ./
EXPOSE 3000
CMD ["node", "dist/main.js"]
