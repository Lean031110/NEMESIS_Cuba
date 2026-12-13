# Entorno gratuito de pruebas — NÉMESIS CUBA

**Estado:** arquitectura de pruebas definida; despliegue externo pendiente de vincular y validar.  
**Alcance:** desarrollo, integración, QA manual, E2E remoto y demos temporales. No es producción.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fcb5939de45ee2be56977795179cceeb9a1e79bd665b0386e663f57eb4e44e95 -->

## Relevo de calendario diario en una copia aislada

El worker acota el avance al menor de `WORKER_MAX_CATCHUP_TICKS`, 60 ticks y un día UTC entero en ticks redondeado hacia abajo. Reintenta la ventana antes de avanzar. El paso y origen son los persistidos. No corregirlos cambiando variables. Esto no implementa todavía NC-101/102.

Inventariar procesos, roles y conexiones, bloquear reinicios y acceso de los escritores, detener API, tareas administrativas y workers, drenar sesiones y comprobar transacciones preparadas. Verificar una restauración completa, checksums y continuidad de pausas y siestas. Sin evidencia íntegra, detenerse. Ejecutar el migrador explícito en la copia; el plan no prueba el DDL.

Para cada trabajo antiguo futuro sin intentos, conciliar primero ciclo, asientos, días ya liquidados, eventos y mensajes incluso archivados. Exigir una secuencia sin huecos y reloj JSON y columnas coincidentes. Ante cualquier duda, efecto previo o día ya liquidado, detenerse. Con el corte mantenido, abrir transacción, bloquear runtime_world, runtime_jobs, runtime_events y runtime_outbox en modo exclusivo y parametrizar mundo ($1) y ciclo ($2). Solo para un tick legado distinto del esperado:

```sql
UPDATE runtime_jobs j SET run_at_tick = ceil((1440::numeric * 60000 * $2::bigint
    - mod(w.epoch_ms,86400000)) / w.tick_ms)::bigint, updated_at = now()
FROM runtime_world w
WHERE w.id = $1 AND w.id = j.world_id AND $2::bigint > 0
  AND w.tick_ms BETWEEN 1 AND 86400000
  AND j.subsystem = 'economy' AND j.handler = 'economy.world.daily'
  AND j.id = 'economy-world-daily-' || $2::bigint
  AND j.dedupe_key = 'economy.world.daily:' || $2::bigint
  AND j.payload = jsonb_build_object('cycle', $2::bigint)
  AND j.status = 'pending' AND j.attempts = 0 AND j.last_error IS NULL
  AND j.lease_owner IS NULL AND j.lease_until_ms IS NULL
  AND j.run_at_tick = 1440 * $2::bigint AND j.run_at_tick > w.tick
  AND NOT EXISTS (SELECT 1 FROM runtime_outbox o WHERE o.world_id=w.id
    AND o.dedupe_key=j.dedupe_key || ':apply')
  AND NOT EXISTS (SELECT 1 FROM runtime_events e WHERE e.world_id=w.id
    AND (e.subject=j.id OR e.idempotency_key=j.dedupe_key || ':event'))
RETURNING j.world_id, j.id, j.run_at_tick;
```

Exigir una fila y comparar con el primer tick en o después de la medianoche UTC del ciclo. Si no coincide, revertir toda la transacción. Conservar prueba antes/después. No editar intentos, claves, pagos ni mensajes. Un mensaje emitido con fecha incorrecta necesita conciliación independiente. Antes de reabrir verificar saldos, existencias, posiciones, colas, reloj e historial, y ensayar reinicio con binarios compatibles. Ante discrepancias mantener aislamiento y restaurar íntegramente la copia, sin retocar el registro del migrador. No autoriza un corte real.

## 1. Decisión de arquitectura

<!-- /coderabbit-ai-generated:v1 -->

| Capa | Proveedor | Servicio | Responsabilidad |
|---|---|---|---|
| Código y CI | GitHub | Repository + Actions | Fuente de verdad, PR, CI y coordinación |
| Frontend y entrada HTTPS | Cloudflare | Workers Static Assets + Worker proxy | React/Vite, assets, fallback SPA, HTTPS y proxy |
| Backend | Render | Free Web Service | Fastify/Node.js, REST y WebSockets |
| PostgreSQL | Neon | Free PostgreSQL project | Persistencia de pruebas aislada por branch |
| Correo | Brevo | API transaccional HTTPS | Verificación y recuperación, solo tras autenticar un dominio |

No portar el Fastify actual a Cloudflare Workers. El backend usa Fastify, @fastify/websocket, pg, @node-rs/argon2, Nodemailer, app.listen y señales de proceso Node. Un port exigiría adaptar y volver a validar dependencias, sesiones y persistencia sin beneficio suficiente para QA.

No crear Render PostgreSQL ni otra base de datos. Neon es la única base PostgreSQL del entorno.

## 2. Red: mismo origen para las cookies

El frontend utiliza credentials same-origin. Las sesiones son cookies __Host-, HttpOnly y SameSite=Lax. La presencia abre /ws/presence en el host del navegador.

El navegador no debe llamar directamente al dominio onrender.com: el cambio de sitio registrable puede romper las cookies SameSite=Lax y el flujo de sesión. Cloudflare será la única entrada pública y reenviará las rutas dinámicas al origen Render.

    Navegador — HTTPS, mismo origen
        |
        v
    Cloudflare Worker + Static Assets
        |-- /auth/*     ----|
        |-- /worlds/*      |
        |-- /public/*      |---- HTTPS ----> Render: Fastify API
        |-- /admin/*       |                    |
        |-- /ws/*          |                    v
        |-- /health*       |                 Neon PostgreSQL
        |-- /ready         |
        |
        |-- rutas SPA, JS, CSS, imágenes
        v
    apps/web/dist

Requisitos del proxy:

1. El origen upstream se configura con BACKEND_ORIGIN; nunca se codifica en el código.
2. Reenvía método, ruta, query, body y cabeceras necesarias.
3. Conserva el Origin original del navegador para que Fastify valide APP_ORIGIN.
4. Reenvía Set-Cookie íntegramente y no añade Domain a las cookies __Host-.
5. No cachea respuestas de autenticación, jugador, administración, reportes, sugerencias privadas ni estado personalizado.
6. Reenvía /ws/* como WebSocket y valida handshake, heartbeat, cierre, reconexión y logout.
7. El upstream es fijo y controlado por configuración; nunca se acepta un destino indicado por el usuario (evitar SSRF).
8. Revisa las rutas del proxy frente a apps/web/vite.config.ts al añadir endpoints.
9. Los archivos estáticos no deben invocar el Worker. Solo las rutas API y WebSocket ejecutan código del Worker.

## 3. Cloudflare — frontend y previews

Usar Workers Static Assets. Configurar la integración Git de Cloudflare con el repositorio Lean031110/NEMESIS_Cuba.

- Build desde la raíz del monorepo.
- Build command: npm ci && npm run build -w @nemesis/web.
- Output: apps/web/dist.
- Configuración Wrangler en la raíz del repositorio.
- Activar Preview Builds para ramas y PR.
- BACKEND_ORIGIN apunta al servicio Render de QA.
- SITE_ORIGIN define el origen público real para SEO y sitemap.
- Mantener VITE_API_URL vacío o relativo al mismo origen público.

La configuración Wrangler debe utilizar Static Assets con not_found_handling = single-page-application para que las recargas directas de /crear-personaje y /anuncios/slug entreguen index.html. Las rutas API deben tener precedencia sobre el fallback HTML. run_worker_first debe limitarse a rutas dinámicas; no activar para todo el sitio. Verificar con Wrangler la ruta exacta /admin (página SPA) frente a /admin/* (API).

Límites del plan Free consultados: 100.000 invocaciones Worker al día, 10 ms de CPU por invocación y 128 MB de memoria. Las solicitudes a Static Assets son gratuitas e ilimitadas; las rutas que invocan el Worker sí cuentan para cuota. Al exceder la cuota pueden responder 429.

Fuentes:
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/
- https://developers.cloudflare.com/workers/ci-cd/builds/
- https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/
- https://developers.cloudflare.com/workers/examples/websockets/

## 4. Render — Fastify

El Blueprint `Nemesis Cuba — Staging` crea el proyecto `Nemesis Cuba`, con el entorno `staging` y servicio `nemesis-cuba-test-api-74wj` en el workspace `LBA-SERVER`. El plan está pendiente de aprobación; los servicios existentes de otros proyectos quedan intactos.

- Root Directory: vacío (raíz del monorepo).
- Runtime: Node 22.
- Build Command: npm ci && npm run build.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b74f8ea9c680d94cb31b5cdd75e9331a0b9221eb9add3dd1fa401d78f83109d1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:47240b0a13994a6bb84b62792d85846efbba430d9aeae5418488dd2b34cd0dc7 -->

- Start Command: `node packages/runtime/dist/migrate-cli.js --service-start && node services/api/dist/server.js`. Si una base existente aún debe cruzar 0027 o 0031, detener escritores y completar la migración explícita de mantenimiento según [el procedimiento de actualización](../../db/migrations/README.md) antes de iniciar Render.. En bases pobladas anteriores a 0027, completar primero el [corte aislado de metabolismo](../metabolism/README.md) con los escritores detenidos.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
- Health Check Path: /ready, no solo /health.
- Auto-Deploy: `checksPass`; Render despliega solo cuando los checks de GitHub del commit están verdes. El workflow de Cloudflare espera además E2E, PostgreSQL, P1/P2, economía, migraciones, contenedor y secretos.
- No guardar archivos persistentes en Render. Todos los datos permanentes viven en Neon.
- Escoger una región razonablemente cercana a Neon y verificar latencia antes de fijarla.

Límites del servicio Free: 0,1 CPU, 512 MB RAM, 750 horas de instancia al mes por workspace, suspensión tras 15 minutos sin tráfico entrante y cold start aproximado de un minuto. El filesystem es efímero. Es válido para QA intermitente y demos; no para disponibilidad continua, pruebas de carga o prometer 50 jugadores simultáneos.

Render Free no ofrece Pre-Deploy Commands; por eso el arranque de staging ejecutará migraciones antes de iniciar Fastify. Si la migración falla, la API no debe arrancar. La migración usa advisory lock e historial idempotente; hay que demostrar el comportamiento al reiniciar dos veces.

Fuentes:
- https://render.com/docs/free
- https://render.com/docs/compute-plans
- https://render.com/docs/deploy-node-fastify-app
- https://render.com/docs/monorepo-support
- https://render.com/docs/deploys
- https://render.com/docs/configure-environment-variables

## 5. Neon — PostgreSQL único

En la cuenta Neon existente se creó el proyecto independiente `nemesis-cuba-test` (PostgreSQL 18, `aws-us-east-2`). La branch `staging` fue creada desde la branch base de este proyecto y está en estado `ready`; no comparte base con producción y solo contiene datos sintéticos.

Límites Free consultados:
- 100 proyectos por cuenta.
- 10 branches por proyecto.
- 100 CU-horas de compute por proyecto y mes.
- 1 GB de almacenamiento PostgreSQL por proyecto.
- 5 GB de transferencia pública por proyecto y mes.
- Scale-to-zero después de 5 minutos de inactividad.
- Compute Free hasta 2 CU.

La cuota de compute y transferencia se comparte por proyecto y se reinicia por periodo. Al llegar al límite el compute puede suspenderse hasta el reinicio o un upgrade; no tratarlo como bug de aplicación. El almacenamiento es un límite persistente, no mensual.

Usar dos conexiones:

- DATABASE_URL: conexión pooled de Neon (host que incluye -pooler) para el pool pg del backend.
- MIGRATION_DATABASE_URL: conexión directa de Neon para el migrador.

El migrador usa un advisory lock de sesión y una conexión dedicada. No ejecutar ese bloqueo sobre PgBouncer en transaction mode. Limitar DB_POOL_MAX inicialmente a 3 o 5, medir conexiones reales y no crear un pool por request.

El proyecto original utiliza `neondb_owner`. En la branch separada `staging` se creó el rol `nemesis_staging_app` con acceso `read_write` limitado a `neondb/public`, y se verificó su acceso DML. El rol propietario `neondb_owner` se mantiene temporalmente para ejecutar migraciones en esta base sintética; crear y validar un rol de migración dedicado sigue pendiente antes de cualquier uso con datos sensibles. En el plan Free la branch no se puede proteger, así que debe tratarse como un entorno de pruebas, no como una frontera de seguridad.

Fuentes:
- https://neon.com/docs/introduction/plans
- https://neon.com/docs/introduction/free-tier
- https://neon.com/docs/connect/connect-from-any-app
- https://neon.com/docs/connect/connection-pooling

## 6. Migraciones y arranque de staging

Implementado en `packages/runtime/src/migrate-cli.ts`: usa `MIGRATION_DATABASE_URL` (conexión directa) cuando existe. En `NODE_ENV=staging` y `NODE_ENV=production` es obligatoria y el proceso sale con código 2 si falta; `DATABASE_URL` solo sirve de fallback en desarrollo/pruebas locales. El API sigue usando `DATABASE_URL` pooled. Ambas URLs se redactan en logs.

Secuencia de arranque:

1. Render descarga el commit.
2. Ejecuta npm ci.
3. Ejecuta npm run build y compila packages/runtime/dist/migrate-cli.js.
4. Ejecuta el migrador utilizando la conexión directa MIGRATION_DATABASE_URL.
5. El migrador toma advisory lock, aplica migraciones pendientes y valida nombres/checksums.
6. Si hay error o historial incoherente, sale con código distinto de cero y Fastify no arranca.
7. Fastify arranca con DATABASE_URL pooled.
8. Render y smoke tests verifican /ready.

Comprobar migraciones desde base vacía, actualización desde una base con datos sintéticos existentes y segunda ejecución sin duplicados ni pérdida de datos. En producción futura debe utilizarse un job de release/migración controlado, no hacer competir varias instancias por migrar al arrancar.

## 7. Variables y secretos

Todos los secretos reales deben configurarse en el panel de Render o Cloudflare Secrets. Nunca guardarlos en Git, archivos versionados, PR, capturas, artefactos ni logs.

Render (backend), según `render.yaml`:

| Variable | Valor |
|---|---|
| NODE_ENV | staging |
| DATABASE_URL | Neon pooled |
| MIGRATION_DATABASE_URL | Neon direct |
| APP_ORIGIN | origen exacto HTTPS de Cloudflare |
| WORLD_ID | cuba-dev (solo pruebas) |
| DB_POOL_MAX | 5 en el blueprint; subir solo tras medir |
| MAIL_TRANSPORT | `brevo_api` en staging (verificado: `/auth/password/forgot` responde 202); `capture` en local/CI. `render.yaml` usa `sync: false` para no sustituirlo por `disabled` |
| EMAIL_VERIFICATION_REQUIRED | true |
| BREVO_API_KEY | secreto de la API HTTPS de Brevo; nunca en Vite |
| MAIL_FROM | remitente de un dominio autenticado en Brevo |
| ADMIN_SECRET_KEY | secreto independiente, 32–256 caracteres |
| ECONOMY_RULE_SET_ALLOW_TEST_ONLY | true solo en este entorno TEST_ONLY; false en producción |
| ADMIN_TOKEN | secreto de operaciones; no sustituye MFA ni RBAC |
| EDGE_PROXY_SECRET | 32+ caracteres; idéntico al Worker |

Render proporciona PORT. No fijar un puerto manual. Mantener MIGRATIONS_DIR en el valor por defecto al desplegar desde la raíz.

Cloudflare Worker (`wrangler.toml`):
- BACKEND_ORIGIN: URL HTTPS de Render en variables del entorno.
- SITE_ORIGIN: origen público de QA para SEO; vacío usa el origen de la petición.
- NEMESIS_EDGE_SECRET: Worker Secret compartido con Render; nunca se expone al navegador.

GitHub Actions:
- El Environment `staging` debe contener `CLOUDFLARE_API_TOKEN`, `E2E_USERNAME` y `E2E_PASSWORD` como Environment secrets. El secreto de borde no pasa por GitHub.
- `CLOUDFLARE_ACCOUNT_ID` se lee desde Environment variable, no desde un secreto. Si falta, el workflow intenta resolverla con la API usando el token.
- `STAGING_BASE_URL` o `STAGING_SITE_ORIGIN` son Environment variables; el smoke usa el workers.dev canónico si no existen.
- El workflow de despliegue se dispara al terminar CI, espera todos los checks obligatorios y omite el despliegue si falta el token. No hay despliegue simulado.
- Cualquier otro secreto se guarda como Environment/Actions Secret con permisos mínimos.

## 8. Correo: comportamiento definitivo

Mantener EMAIL_VERIFICATION_REQUIRED=true siempre por defecto.

- Local y CI: MAIL_TRANSPORT=capture y verificación obligatoria. El transporte captura los mensajes para que Playwright/tests extraigan enlaces; no envía correos reales.
- Staging remoto sin proveedor de correo autenticado/configurado: `MAIL_TRANSPORT=disabled` y `EMAIL_VERIFICATION_REQUIRED=true`. La API arranca, pero registro, reenvío de verificación y recuperación responden `email_unavailable`; no se crea una cuenta a medias. No fingir envío ni desactivar verificación. El cambio de validación de entorno permite este estado solo en staging; producción sigue rechazándolo.
- Staging remoto actual: `MAIL_TRANSPORT=brevo_api` (adaptador por HTTPS/443), `EMAIL_VERIFICATION_REQUIRED=true`, `BREVO_API_KEY` y `MAIL_FROM` válidos. El endpoint de recuperación acepta solicitudes (202); la recepción final en un buzón debe comprobarse con una dirección controlada por el propietario.
- El correo transaccional incluye versión HTML y texto alternativo, enlace canónico `/verificar-correo?token=` o `/restablecer?token=`, caducidad y aviso de seguridad. El token no se registra ni se devuelve por API.
- SMTP solo para entornos donde la salida SMTP esté permitida; nunca usar 25/465/587 desde Render Free.
- Producción futura: proveedor transaccional autenticado y verificación obligatoria. Nunca utilizar EMAIL_VERIFICATION_REQUIRED=false para ocultar falta de correo.
- Fallos de correo deben producir error controlado; nunca responder éxito ficticio.
- No registrar tokens, contraseñas, URLs completas de recuperación ni credenciales/API keys.

Proveedor principal: Brevo Free. El plan gratuito consultado ofrece 300 envíos al día y no tiene límite de duración anunciado. El uso transaccional está sujeto al límite y a las colas/reintentos del proveedor; no es un SLA de producción.

**Importante: Render Free bloquea salida SMTP por 25, 465 y 587.** Por eso NO configurar Brevo SMTP por 587/465 en el backend Free: dará timeout aunque usuario, contraseña y dominio estén bien.

Decisión para Render Free: usar la API transaccional HTTP de Brevo sobre HTTPS/443. Implementado `BrevoApiEmailTransport` (`MAIL_TRANSPORT=brevo_api`) sobre la abstracción `EmailTransport`, con endpoint oficial, API key, timeout, errores tipados y pruebas. No migrar todo el sistema de correo a una dependencia propietaria: mantener EmailTransport y los adaptadores capture/disabled, y hacer que el adaptador Brevo sea un proveedor intercambiable. El secreto API key se configura en Render, nunca en Vite ni en el frontend.

Variables sugeridas para el nuevo adaptador:

    MAIL_TRANSPORT=brevo_api
    EMAIL_VERIFICATION_REQUIRED=true
    BREVO_API_KEY=<secreto>
    MAIL_FROM=no-reply@DOMINIO_PROPIO

Variables implementadas y validadas en `env.ts`/`.env.example`: `MAIL_TRANSPORT=brevo_api`, `BREVO_API_KEY`, `MAIL_FROM`. El adaptador llama `POST https://api.brevo.com/v3/smtp/email` con `api-key`, `content-type: application/json` y `sender/to/subject/textContent`. Cualquier HTTP 2xx es éxito; hay timeout y errores tipados. No se imprimen la API key ni el payload con enlaces.

Brevo documenta el SMTP relay en smtp-relay.brevo.com y soporta los puertos 587, 465 y 2525. Render Free bloquea 25, 465 y 587; el puerto 2525 podría ser una alternativa SMTP, pero no se asume disponible: solo permitirlo como fallback tras una prueba de conectividad real desde el servicio Render. La opción primaria sigue siendo HTTPS API/443.

Si se prueba SMTP 2525, verificar específicamente con Render Free y Brevo, configurar TLS/STARTTLS conforme a la documentación de ambos proveedores, y registrar solo el resultado (nunca credenciales). No cambiar automáticamente al puerto 2525 sin test.

Codificar los caracteres especiales de las credenciales SMTP si se utiliza ese fallback. Configurar todos los secretos solo en Render.

Requisito externo: el remitente debe pertenecer a un dominio que el propietario controle y autentique. No se puede autenticar gmail.com o yahoo.com como dominio remitente. Hay que publicar los registros DNS que indique Brevo (código de verificación, DKIM y DMARC) y confirmar el dominio. La propagación puede tardar hasta 48 horas.

Por tanto:
- Si el propietario ya tiene dominio y acceso a DNS, el envío puede funcionar con coste de proveedor 0 dentro del plan Free.
- Si no existe dominio controlable, no prometer correo transaccional real completamente gratis. Mantener capture en CI y posponer activación de envío externo hasta disponer de dominio.
- No utilizar Gmail personal como remitente transaccional.
- No comprar ni registrar un dominio sin autorización explícita.

Alternativas evaluadas: Resend Free publica 3.000 mensajes al mes y 100 al día; Mailjet Free publica 6.000 al mes y 200 al día. No integrar tres proveedores: Brevo es el elegido, con Resend/Mailjet como alternativa si Brevo no puede verificarse.

Fuentes:
- https://render.com/docs/free (restricción de puertos SMTP en Free)
- https://render.com/articles/can-i-send-email-over-smtp-from-render (25/465/587 bloqueados; API HTTPS es alternativa)
- https://developers.brevo.com/reference/sendtransacemail (API transaccional HTTPS)
- https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan
- https://developers.brevo.com/docs/smtp-integration
- https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC
- https://help.brevo.com/hc/en-us/articles/17286219877778-FAQs-About-domain-authentication-Brevo-code-DKIM-DMARC
- https://resend.com/pricing
- https://www.mailjet.com/pricing/

## 9. CI y despliegues

El repositorio es público; los runners estándar GitHub-hosted son gratuitos para repositorios públicos según la política de GitHub Actions.

Flujo:

1. PR: ejecutar los workflows actuales y exigirlos antes de merge.
2. Las previews Cloudflare de PR pueden compartir el backend y base de QA común, identificando explícitamente que los datos son compartidos.
3. No crear automáticamente una base Neon distinta por cada PR.
4. Push/merge a la rama estable: Render utiliza After CI Checks Pass; no On Commit.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fb31a74e6c20df1088626d6a04cdeeed140894427835664f8a0b1ea563f5db8d -->

5. En `main`, `deploy-cloudflare.yml` solo admite inicio manual autorizado y exige los checks del mismo SHA. Una fusión no publica staging. La rama independiente `feature/frontend-progressive-development` conserva su disparador. No enviar cambios allí como parte de la consolidación. `staging-smoke.yml` valida el origen público.

<!-- /coderabbit-ai-generated:v1 -->
6. Render aplica migraciones antes de arrancar Fastify (`startCommand` del blueprint).
7. Smoke tests contra el origen Cloudflare: portada, deep links, /health, /ready, cookies, login/registro si SMTP está verificado y WebSocket.
8. Si un smoke test falla, detener la promoción y conservar logs. No ocultar el fallo.

Render After CI Checks Pass no debe desplegar si no detecta checks o si alguno falla.

Fuentes:
- https://docs.github.com/en/actions/reference/usage-limits-billing-and-administration
- https://render.com/docs/deploys
- https://developers.cloudflare.com/workers/ci-cd/builds/

## 10. Alternativas evaluadas

| Proveedor | Capacidad | Decisión |
|---|---|---|
| Cloudflare Workers Static Assets | Frontend, assets, proxy ligero | Elegido |
| Render Free | Fastify, Node, WebSockets | Elegido |
| Neon Free | PostgreSQL | Único DB |
| Koyeb Free | 512 MB, 0,1 vCPU, una instancia Free por organización y scale-to-zero tras una hora | Alternativa si Render no sirve |
| Vercel Hobby | Frontend y funciones serverless | No elegido para el servidor Fastify/WebSocket actual |
| Google Cloud Run | Backend contenedorizado con cuota gratuita | No elegido por requerir cuenta de billing y vigilar cuotas |
| Railway/Fly.io | Hosting de backend | No asumir plan gratis permanente sin verificar condiciones actuales |
| Render Static Sites | Frontend estático | No hace falta: Cloudflare aporta assets, Worker proxy y SPA fallback |

Fuente Koyeb: https://www.koyeb.com/docs/reference/instances

## 11. Criterios de aceptación

No declarar la infraestructura de QA lista hasta demostrar:

- [ ] Render construye monorepo desde raíz con Node 22.
- [ ] Migrador usa conexión directa y API usa pooled.
- [ ] Migración inicial y segunda ejecución pasan sin duplicados/pérdida.
- [ ] /ready solo responde ready con PostgreSQL, migraciones y kernel coherentes.
- [ ] Cloudflare sirve index, JS, CSS e imágenes.
- [ ] Recarga directa de rutas profundas funciona.
- [ ] API HTTP funciona por el mismo host Cloudflare y crea cookies __Host- correctas.
- [ ] Las cookies persisten durante login, recarga, rutas protegidas y logout.
- [ ] Set-Cookie se reenvía sin alterar Secure, HttpOnly, Path=/ ni añadir Domain.
- [ ] /ws/presence funciona a través de Cloudflare; heartbeat, reconexión y logout pasan.
- [ ] No hay persistencia en disco local Render.
- [ ] No se cachean sesiones, CSRF, administración, reportes privados, inventario, economía ni estado personalizado.
- [ ] Rate limiting no confía ciegamente en IP/headers entregados por el cliente vía proxy.
- [ ] SMTP capture pasa en CI y SMTP real solo se activa tras verificar dominio/remitente.
- [ ] Robots, sitemap y canonical no contienen un workers.dev hardcodeado.
- [ ] Staging utiliza datos sintéticos y secretos independientes.
- [ ] Se documentan cold starts, 429, suspensión de Neon y recuperación.

## 12. Prohibiciones

- No crear Render PostgreSQL.
- No poner la URL Render como VITE_API_URL del navegador.
- No debilitar SameSite, Secure, HttpOnly ni CSRF para solucionar cookies.
- No desactivar verificación para simular envío de correo.
- No guardar secretos en GitHub, workflows, logs o artefactos.
- No cachear respuestas privadas.
- No desplegar a producción ni utilizar datos reales.
- No presentar el hosting Free como infraestructura para carga o disponibilidad de producción.
- No afirmar que el despliegue está completo antes de pasar los smoke tests remotos.

**Resultado esperado:** entorno de QA con coste mensual de proveedor de 0 USD dentro de cuotas Free, siempre que se utilice un dominio propio ya disponible para el correo real. Si no existe dominio controlable, el correo real queda pendiente y la captura sigue cubriendo CI. Las cuotas Free pueden cambiar; revalidarlas antes de provisionar.

## 13. Estado verificado de esta ejecución (2026-12-10)

| Elemento | Estado | Evidencia |
|---|---|---|
| Proyecto Neon independiente | CREADO | `nemesis-cuba-test`, `frosty-resonance-96688864`, PostgreSQL 18.7, `aws-us-east-2` |
| Migraciones | PASS | 19/19 aplicadas (`0001` → `0019`) con `MIGRATION_DATABASE_URL` directa |
| Contenido editorial | PASS | 11 entradas publicadas (noticias, anuncios y versiones del repositorio) |
| Cuenta sintética | PASS | `qa_nemesis` verificada; sin datos personales reales |
| API con configuración de staging | PASS | kernel READY, 9 módulos; `/health` y `/ready` 200 |
| Secreto de borde | PASS | `/public/status` 403 sin cabecera y 200 con `x-nemesis-edge-secret` |
| Onboarding persistente | PASS | `PUT /worlds/cuba-dev/players/me/onboarding` → 201; origen Playa, La Habana guardado |
| Estadísticas públicas | PASS | 1 cuenta, 1 personaje, 184 territorios registrados |
| Worker de borde | PASS en pruebas unitarias y dry-run | 10/10 en `npm run test:edge`; `wrangler deploy --dry-run` válido; **sin desplegar** |
| GitHub Actions | NO VERIFICADO | No se cargaron secretos en esta sesión; faltan `EDGE_PROXY_SECRET`, `E2E_USERNAME`, `E2E_PASSWORD`, `CLOUDFLARE_API_TOKEN` y `STAGING_BASE_URL` |
| Render | BLOQUEADO | `render.yaml` listo; falta token/creación del servicio |
| Brevo | BLOQUEADO | adaptador probado; falta `BREVO_API_KEY` y dominio remitente autenticado |

No se declara el entorno remoto operativo hasta que existan URL pública, Worker
desplegado, API en Render y correo verificado. La base Neon y los contratos de
aplicación sí quedaron verificados contra PostgreSQL real.
