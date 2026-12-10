# Runbook — entorno de pruebas Free

Este runbook continúa el estado real del 2026-12-10. Neon ya está provisionado
y verificado; Render, Cloudflare y Brevo requieren credenciales del propietario.

## 1. Lo que ya está hecho

| Pieza | Estado |
|---|---|
| Proyecto Neon `nemesis-cuba-test` (PG 18.7) | CREADO |
| 19 migraciones + contenido editorial + cuenta `qa_nemesis` | APLICADO |
| API probada contra Neon en configuración `staging` | PASS |
| Secreto de borde en API | PROBADO; el secreto de GitHub NO está cargado |
| Worker + assets + pruebas (10/10) | LISTO, sin desplegar |
| `render.yaml` | LISTO, sin aplicar |
| Credenciales E2E remotas (`E2E_USERNAME`/`E2E_PASSWORD`) | PENDIENTES; no cargadas |

## 2. Crear el backend en Render

1. Entra en Render con la cuenta del propietario y abre
   `https://render.com/deploy?repo=https://github.com/Lean031110/NEMESIS_Cuba`.
2. Render leerá `render.yaml` de la rama configurada
   (`feature/frontend-progressive-development` hasta el merge).
3. Rellena los valores `sync: false`:

| Variable | Origen |
|---|---|
| `DATABASE_URL` | Neon, host `-pooler`, base `neondb`, `sslmode=require` |
| `MIGRATION_DATABASE_URL` | Neon, host directo (sin `-pooler`) |
| `APP_ORIGIN` | URL HTTPS del Worker; se conoce tras el paso 3 |
| `BREVO_API_KEY` | Brevo → SMTP & API → API Keys |
| `MAIL_FROM` | remitente de un dominio autenticado en Brevo |
| `EDGE_PROXY_SECRET` | el mismo valor del secreto de GitHub |
| `ADMIN_TOKEN` | generar 32+ caracteres aleatorios |
| `ADMIN_SECRET_KEY` | generar 32+ caracteres aleatorios, distinto del anterior |

No cambies `NODE_ENV=staging`, `WORLD_ID=cuba-dev`,
`ECONOMY_RULE_SET_ALLOW_TEST_ONLY=true` ni `MAIL_TRANSPORT=brevo_api`.
`ECONOMY_RULE_SET_ALLOW_TEST_ONLY=true` solo es válido porque este entorno usa
la regla `TEST_ONLY`; producción exige una regla `APPROVED`.

El arranque ejecuta `packages/runtime/dist/migrate-cli.js` antes de Fastify. Si
la migración falla, el servicio no arranca. `/ready` es el health check.


## 3. Cuenta sintética para smoke

La cuenta no se crea desde el navegador en CI: se prepara una vez contra la base
de pruebas, con una contraseña aleatoria guardada solo en el gestor de secretos.

```bash
npm run build
ALLOW_TEST_ACCOUNT=yes \
TEST_ACCOUNT_CONFIRM_HOST=<host exacto de DATABASE_URL> \
NODE_ENV=development DATABASE_URL=<neon pooled> \
TEST_USERNAME=qa_nemesis TEST_EMAIL=qa@nemesis.test \
TEST_PASSWORD=<12+ caracteres aleatorios> WORLD_ID=cuba-dev \
node tools/test-env/create-test-account.mjs
```

El script exige `ALLOW_TEST_ACCOUNT=yes`, rechaza `NODE_ENV=production`, exige
que `TEST_ACCOUNT_CONFIRM_HOST` coincida con el host de la URL y no modifica
una cuenta si usuario y correo no pertenecen al mismo registro. Guarda
`E2E_USERNAME`/`E2E_PASSWORD` como secretos de GitHub.

## 4. Desplegar el Worker

1. Crea un API Token de Cloudflare con `Workers Scripts:Edit` y
   `Account Settings:Read`.
2. Guárdalo como secreto `CLOUDFLARE_API_TOKEN` del repositorio.
3. Ejecuta el workflow **Desplegar borde en Cloudflare**.
4. Copia la URL `https://….workers.dev` que publica el workflow.
5. Vuelve a Render y actualiza `APP_ORIGIN` con esa URL exacta (sin barra
   final). Render reiniciará el servicio.
6. Guarda la URL como variable de repositorio `STAGING_BASE_URL`.

El workflow publica `NEMESIS_EDGE_SECRET` en el Worker y verifica `/health`,
`/robots.txt`, `/sitemap.xml` y `/public/status`.

## 5. Correo real

Render Free no puede usar SMTP 25/465/587. El adaptador `brevo_api` usa HTTPS.
Para activar el registro público:

1. Autentica un dominio propio en Brevo (código, DKIM y DMARC).
2. Usa un remitente de ese dominio en `MAIL_FROM`.
3. Configura `BREVO_API_KEY` en Render.
4. Comprueba un registro real y la recepción del enlace.

Si no hay dominio, el registro debe mostrar que el correo no está disponible.
No se desactiva `EMAIL_VERIFICATION_REQUIRED` para ocultarlo.

## 6. Verificación remota

```bash
export E2E_BASE_URL=https://<worker>
export E2E_USERNAME=qa_nemesis
export E2E_PASSWORD=<secreto>
npm run test:e2e:remote
```

El workflow **Smoke del entorno de pruebas** ejecuta lo mismo con
`STAGING_BASE_URL`, `E2E_USERNAME` y `E2E_PASSWORD`, y sube capturas.

Criterios mínimos:

- `/public/status` responde 200 por el Worker y 403 en Render directo.
- Login y logout funcionan con cookies `__Host-`.
- `/crear-personaje` conserva la configuración tras recargar.
- `/robots.txt` y `/sitemap.xml` usan el origen real.
- No hay errores de consola ni desbordamiento horizontal en 360×640 y 1280×720.

## 7. Verificación local reproducible

```bash
npm ci
npm run build
npm run test:edge
npm run typecheck
npm run lint
npm test
npm run test:e2e
```

Para probar la API contra Neon sin desplegar:

```bash
set -a; . ./.env.test.local; set +a
NODE_ENV=staging APP_ORIGIN=http://127.0.0.1:4173 \
MAIL_TRANSPORT=disabled EMAIL_VERIFICATION_REQUIRED=false \
ECONOMY_RULE_SET_ALLOW_TEST_ONLY=true EDGE_PROXY_SECRET=<secreto> \
node services/api/dist/server.js
```

No guardes `.env.test.local` ni cadenas de conexión en Git.

## 8. Bloqueos externos actuales

| Bloqueo | Qué falta |
|---|---|
| Render | token o creación manual del Blueprint |
| Cloudflare | `CLOUDFLARE_API_TOKEN` |
| Brevo | API key y dominio remitente autenticado |
| URL pública | depende de Render + Cloudflare |

Mientras existan, el entorno remoto no se declara operativo. La base, las
migraciones, la API y el onboarding sí están verificados contra PostgreSQL real.
