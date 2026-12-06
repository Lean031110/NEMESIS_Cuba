# NÉMESIS CUBA — imagen única para API, migrador y worker (P1).
#
# Los servicios dependen del paquete de espacio de trabajo `@nemesis/runtime`,
# así que la imagen se construye desde la raíz con el lockfile único: instalar
# dentro de cada servicio dejaría `@nemesis/runtime` sin resolver.
#
# Datos: solo sintéticos. La cadena de conexión llega por entorno, nunca
# horneada en la imagen.

FROM node:22-alpine AS build
WORKDIR /app

# Capa de dependencias: reproducible con `npm ci` y el lockfile raíz. `npm ci`
# exige que **todos** los espacios de trabajo del lockfile estén presentes, así
# que se copian los package.json de cada uno y nada más en esta capa.
COPY package.json package-lock.json .nvmrc ./
COPY apps/admin/package.json apps/admin/
COPY apps/web/package.json apps/web/
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/domain/package.json packages/domain/
COPY packages/runtime/package.json packages/runtime/
COPY services/api/package.json services/api/
COPY services/worker/package.json services/worker/
RUN npm ci --no-audit --no-fund

# Código y compilación completa del espacio de trabajo. Se copian también las
# apps porque `npm run build --workspaces` las incluye.
COPY tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
COPY services ./services
COPY db ./db
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/services ./services
COPY --from=build /app/db ./db
EXPOSE 3000
CMD ["node", "services/api/dist/server.js"]
