# Entorno gratuito de pruebas — NÉMESIS CUBA

**Estado:** arquitectura de pruebas definida; despliegue externo pendiente de vincular y validar.  
**Alcance:** desarrollo, integración, QA manual, E2E remoto y demos temporales. No es producción.

## 1. Decisión de arquitectura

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

<!-- coderabbit-ai-generated-section:v1:4eb45b6fcfa3b617adf6450e933fb41804af2cf3489185fbac3603c66c11a2a5 -->

- Último arranque comunicado por el propietario: migrador sin argumentos seguido de Fastify. Este binario aplica pendientes y no se debe reiniciar.

<!-- /coderabbit-ai-generated:v1 -->
- Health Check Path: /ready, no solo /health.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1d116b0742faadbdb87a035869ea14afeb450bd576ebbf663bac7ec6c2846fda -->

- Auto-Deploy comunicado: desactivado. Reconfirmar en LBA-SERVER antes de publicar.

<!-- /coderabbit-ai-generated:v1 -->
- No guardar archivos persistentes en Render. Todos los datos permanentes viven en Neon.
- Escoger una región razonablemente cercana a Neon y verificar latencia antes de fijarla.

Límites del servicio Free: 0,1 CPU, 512 MB RAM, 750 horas de instancia al mes por workspace, suspensión tras 15 minutos sin tráfico entrante y cold start aproximado de un minuto. El filesystem es efímero. Es válido para QA intermitente y demos; no para disponibilidad continua, pruebas de carga o prometer 50 jugadores simultáneos.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1a71245065b0b45475d158bc52238f8bb9b11a089a88d544f0ed8285f3016d22 -->

El blueprint histórico no es una instrucción de despliegue. No sincronizarlo hasta validar el arranque de solo lectura.

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1e3564567786019db6219011fdbd7b8151a45fe6f93fc091c7cc7f380a71e6b5 -->

Bloqueado sobre esta base: el CLI de `main` en `b6e5675` puede aplicar migraciones incluso con argumentos desconocidos. No usar `--service-start` hasta integrar y probar el binario de #74. Exigir verificación del historial con la conexión pooled. Solo mantenimiento explícito con conexión directa en una copia sintética restaurable. Comprobar checksums y DDL real en la copia; el plan no garantiza compatibilidad. No autoriza 0031.

<!-- /coderabbit-ai-generated:v1 -->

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
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a5d1485bac21e29cac13fd0a1d491cf68d4cdecfc388055f5d35bfd2ad7bd5aa -->

- El despacho manual requiere confirmar el SHA del backend compatible. Si faltan secretos o comprobaciones no hay publicación.

<!-- /coderabbit-ai-generated:v1 -->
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
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bb2561c2329e64abc89123c8d320e77890ec01c1e336e09e1f3c6561d0fe5d45 -->

4. Verificar en Render que los disparadores automáticos sigan apagados.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fb31a74e6c20df1088626d6a04cdeeed140894427835664f8a0b1ea563f5db8d -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0f430d48fece8055639cf34426dd870a312341ed73e15756ebeaf3238b22a89c -->

5. En esta propuesta solo `workflow_dispatch` en `main` o la rama de pruebas permite publicar. `backend_sha` es una confirmación del operador: debe coincidir con el SHA, no sustituye la consulta al proveedor.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b2fafb661a9a4cc191f8adb79783a68dd3967893cb08799ce086c3f4ec69a331 -->

6. Solo arrancar un binario que haya demostrado la verificación de historial sin escrituras.

<!-- /coderabbit-ai-generated:v1 -->
7. Smoke tests contra el origen Cloudflare: portada, deep links, /health, /ready, cookies, login/registro si SMTP está verificado y WebSocket.
8. Si un smoke test falla, detener la promoción y conservar logs. No ocultar el fallo.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bf86b979a73e310164e37a1b6307b54c80c6e141e9f2aadc7c5694a9fd495c7a -->

Exigir CI del mismo commit, backend verificado y smoke real. Un job omitido no equivale a una publicación.

<!-- /coderabbit-ai-generated:v1 -->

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
