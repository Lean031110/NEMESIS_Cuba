# AGENTS.md — NÉMESIS CUBA

Monorepo npm (workspaces) con React/Vite en `apps/web`, Fastify/PostgreSQL en
`services/api`, dominio compartido en `packages/*` y migraciones SQL aditivas en
`db/migrations`.

## Comandos de referencia

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run test:migrations
npm run test:portal
npm run test:admin
npm run test:e2e
```

Los laboratorios usan PostgreSQL 17 embebido. Si falla `libpq.so.5`:

```bash
LD_LIBRARY_PATH=$PWD/tools/runtime-hardening-pg17/node_modules/@embedded-postgres/linux-x64/native/lib npm run test:e2e
```

El E2E sirve `apps/web/dist`, así que hay que ejecutar `npm run build -w @nemesis/web`
antes de probar cambios de UI.

## Arquitectura que no se debe romper

- El servidor es la autoridad. El cliente no calcula saldos, movimiento,
  permisos ni estados de publicación.
- Las cookies de sesión son `HttpOnly`; el CSRF va en una cookie legible y se
  envía por cabecera. No usar `localStorage` para sesiones.
- La administración (`/admin`) tiene tabla, cookie y MFA propios. No reutiliza
  la sesión de jugador ni el `ADMIN_TOKEN` de economía/mundo.
- Las migraciones históricas no se reescriben. Añadir una migración nueva.
- El portal público no importa Phaser ni el mundo jugable; el motor se carga
  solo en `/juego`.
- El contenido editorial se sirve desde PostgreSQL mediante
  `/public/content/:kind`. El HTML llega saneado del servidor.

## Rutas y superficies

- Público: `/`, `/el-juego`, `/mundo`, `/novedades`, `/noticias`,
  `/anuncios`, `/eventos`, `/comunidad`, `/sugerencias`, `/reportar`,
  `/estado`, `/ayuda`, `/tutoriales`, `/documentacion`,
  `/preguntas-frecuentes`, `/reglas`.
- Autenticación: `/entrar`, `/registro`, `/verificar-correo`, `/recuperar`,
  `/restablecer`.
- Onboarding: `/crear-personaje` configura el personaje existente; no crea uno
  nuevo.
- Juego: `/juego`, `/personaje`.
- Administración: `/admin` (no enlazada desde el portal público).

## Contenido y datos

- `npm run content:seed` siembra noticias, anuncios y versiones desde
  `apps/web/src/content/*` de forma idempotente. Requiere `DATABASE_URL`.
- `npm run admin:create -- <usuario> <rol>` crea el primer administrador y
  muestra el secreto TOTP una sola vez. Requiere `ADMIN_SECRET_KEY`.
- `EMAIL_VERIFICATION_REQUIRED=false` permite registro sin correo; es una
  decisión explícita. Con verificación activa y correo deshabilitado, el
  registro responde `email_unavailable`.

## Pruebas

- `tools/portal-lab/run.mjs`: portal, onboarding, comunidad, reportes,
  sugerencias, estado y estadísticas.
- `tools/admin-lab/run.mjs`: MFA, CSRF, CMS, publicación y auditoría.
- `tools/e2e/run.mjs`: Playwright en 360×640, 390×844, 768×1024, 1280×720 y
  1366×768. Incluye axe (WCAG 2.2 AA), desbordamiento horizontal y consola.
- `artifacts/` está ignorado por git; las capturas se citan desde la última
  ejecución.
