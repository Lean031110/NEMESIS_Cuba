# Entorno gratuito de pruebas — NÉMESIS CUBA

**Estado:** arquitectura de pruebas definida; despliegue externo pendiente de vincular y validar.  
**Alcance:** desarrollo, integración, QA manual, E2E remoto y demos temporales. No es producción.

## 1. Decisión de arquitectura

| Capa | Proveedor | Servicio | Responsabilidad |
|---|---|---|---|
| Código y CI | GitHub | Repository + Actions | Fuente de verdad, PR, CI y coordinación |
| Frontend y entrada HTTPS | Cloudflare | Workers Static Assets + Worker proxy | React/Vite, assets, fallback SPA, HTTPS y proxy |
| Backend | Render | Free Web Service | Fastify/Node.js, REST y WebSockets |
| PostgreSQL | Neon | Free PostgreSQL project | Persistencia de pruebas |
| Correo | Brevo | Free SMTP relay | Verificación y recuperación, si se autentica un dominio |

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

1. El origen upstream se configura con NEMESIS_API_ORIGIN; nunca se codifica en el código.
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
- NEMESIS_API_ORIGIN apunta al servicio Render de QA.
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

Crear un Free Web Service llamado nemesis-cuba-test-api.

- Root Directory: vacío (raíz del monorepo).
- Runtime: Node 22.
- Build Command: npm ci && npm run build.
- Start Command, tras implementar la selección de URL de migración descrita en la sección 6: node packages/runtime/dist/migrate-cli.js && npm run start -w @nemesis/api.
- Health Check Path: /ready, no solo /health.
- Auto-Deploy: After CI Checks Pass; no On Commit.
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

En la cuenta Neon existente, crear un proyecto independiente llamado nemesis-cuba-test. No compartir una base con producción ni introducir datos personales reales. Utilizar cuentas y datos sintéticos.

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

Fuentes:
- https://neon.com/docs/introduction/plans
- https://neon.com/docs/introduction/free-tier
- https://neon.com/docs/connect/connect-from-any-app
- https://neon.com/docs/connect/connection-pooling

## 6. Migraciones y arranque de staging

Trabajo necesario en el repositorio: actualizar packages/runtime/src/migrate-cli.ts para utilizar MIGRATION_DATABASE_URL cuando exista y DATABASE_URL como fallback local. El API debe continuar utilizando DATABASE_URL pooled. Redactar ambas URLs en logs; no mostrar credenciales.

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

Render (backend):

| Variable | Valor |
|---|---|
| NODE_ENV | staging |
| DATABASE_URL | Neon pooled |
| MIGRATION_DATABASE_URL | Neon direct |
| APP_ORIGIN | origen exacto HTTPS de Cloudflare |
| WORLD_ID | nemesis-cuba |
| DB_POOL_MAX | 3 inicialmente; subir solo tras medir |
| MAIL_TRANSPORT | capture para pruebas aisladas; smtp para correo real |
| EMAIL_VERIFICATION_REQUIRED | true |
| SMTP_URL | SMTP relay URL, secreto; solo cuando SMTP esté listo |
| MAIL_FROM | remitente del dominio autenticado |
| ADMIN_SECRET_KEY | secreto independiente, 32–256 caracteres |
| ECONOMY_RULE_SET_ALLOW_TEST_ONLY | false |
| ADMIN_TOKEN | solo si los módulos anteriores de economía/mundo lo necesitan; no sustituye MFA |

Render proporciona PORT. No fijar un puerto manual. Mantener MIGRATIONS_DIR en el valor por defecto al desplegar desde la raíz.

Cloudflare Worker:
- NEMESIS_API_ORIGIN: URL HTTPS de Render en variables del entorno.
- SITE_ORIGIN: origen público de QA para SEO si lo requiere el Worker.
- Cualquier token interno opcional debe ser un Worker Secret y verificarse en API; nunca confiar en headers del navegador.

GitHub Actions:
- No requiere secretos de despliegue cuando Cloudflare Workers Builds y Render Auto-Deploy realizan el despliegue desde Git.
- Cualquier futuro secreto en GitHub se guarda como Environment/Actions Secret con permisos mínimos.

## 8. Correo: comportamiento definitivo

Mantener EMAIL_VERIFICATION_REQUIRED=true siempre por defecto.

- Local y CI: MAIL_TRANSPORT=capture y verificación obligatoria. El transporte captura los mensajes para que Playwright/tests extraigan enlaces; no envía correos reales.
- Staging remoto sin proveedor de correo autenticado/configurado: no habilitar el registro externo como si pudiera verificar. La API debe informar email_unavailable y la interfaz explicarlo con claridad. No fingir envío ni desactivar verificación.
- Staging remoto en Render Free con correo real: MAIL_TRANSPORT=brevo_api (adaptador por HTTPS/443), EMAIL_VERIFICATION_REQUIRED=true, BREVO_API_KEY y MAIL_FROM válidos.
- SMTP solo para entornos donde la salida SMTP esté permitida; nunca usar 25/465/587 desde Render Free.
- Producción futura: proveedor transaccional autenticado y verificación obligatoria. Nunca utilizar EMAIL_VERIFICATION_REQUIRED=false para ocultar falta de correo.
- Fallos de correo deben producir error controlado; nunca responder éxito ficticio.
- No registrar tokens, contraseñas, URLs completas de recuperación ni credenciales/API keys.

Proveedor principal: Brevo Free. El plan gratuito consultado ofrece 300 envíos al día y no tiene límite de duración anunciado. El uso transaccional está sujeto al límite y a las colas/reintentos del proveedor; no es un SLA de producción.

**Importante: Render Free bloquea salida SMTP por 25, 465 y 587.** Por eso NO configurar Brevo SMTP por 587/465 en el backend Free: dará timeout aunque usuario, contraseña y dominio estén bien.

Decisión para Render Free: usar la API transaccional HTTP de Brevo sobre HTTPS/443. Hay que añadir un adaptador de correo HTTP (por ejemplo MAIL_TRANSPORT=brevo_api) a la abstracción EmailTransport existente, con endpoint oficial de Brevo, autenticación por API key, timeout, manejo de errores y tests. No migrar todo el sistema de correo a una dependencia propietaria: mantener EmailTransport y los adaptadores capture/disabled, y hacer que el adaptador Brevo sea un proveedor intercambiable. El secreto API key se configura en Render, nunca en Vite ni en el frontend.

Variables sugeridas para el nuevo adaptador:

    MAIL_TRANSPORT=brevo_api
    EMAIL_VERIFICATION_REQUIRED=true
    BREVO_API_KEY=<secreto>
    MAIL_FROM=no-reply@DOMINIO_PROPIO

El nombre exacto de las variables debe implementarse y validarse en env.ts/.env.example. Ampliar MailTransportKind y createMailTransport para admitir brevo_api; el adaptador llama POST https://api.brevo.com/v3/smtp/email con header api-key, content-type application/json y sender/to/subject/htmlContent o textContent. Añadir timeout, respuesta de éxito solo tras HTTP 201, errores tipados, pruebas de contrato e idempotencia cuando corresponda. No imprimir la API key ni el payload con enlaces.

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
5. Cloudflare Workers Builds despliega la rama estable y crea previews de ramas/PR si están habilitadas.
6. Render aplica migraciones antes de arrancar Fastify.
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
