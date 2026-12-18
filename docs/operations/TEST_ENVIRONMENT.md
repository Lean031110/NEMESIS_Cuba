# Entorno gratuito de pruebas — NÉMESIS CUBA

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7f0c35ac2971cd4228a36fa70caebc7cac1aaab76d27aa39ff3ffd340d0598c8 -->

**Estado de la candidata 0030: bloqueado para staging.** Las observaciones anteriores de esta guía son históricas. Según el [propietario](https://github.com/Lean031110/NEMESIS_Cuba/pull/74), Render falló el 14/12 al comparar 0018: el historial contiene `0018_public_portal.sql` y el código `0018_notifications.sql`. Neon staging tiene 19 entradas, con 0018/0019 divergentes. El comando instalado es antiguo. El Worker de Cloudflare no está certificado y falta CLOUDFLARE_API_TOKEN en el Environment staging. No reiniciar ni sincronizar servicios, cambiar secretos, ejecutar migraciones ni restaurar sobre esa base.

### Reconciliación previa a cualquier nueva autorización

1. Pedir al administrador un inventario de proyecto, branch, base, rol, puntos de conexión y escritores, sin credenciales. Confirmar identidad cruzada en los paneles de Neon y Render. Exigir copia preservada con fecha, versión y prueba de restauración independiente antes de proponer un corte.
2. Contrastar en modo lectura cada versión, nombre y SHA-256 con el archivo original de la revisión que se desplegó y el manifiesto actual. Separar versiones ausentes de identidades incompatibles. No renombrar filas ni recalcular checksums. Verificar también objetos físicos, relaciones, saldos, inventario y continuidad del reloj: el historial por sí solo no los certifica.
3. Reproducir únicamente con datos sintéticos en PostgreSQL 17 y 18. Si hay divergencia, detener la actualización y presentar un plan separado de transformación o una instalación sintética nueva. No copiar datos reales. Conservar el original como punto de retorno y solicitar revisión independiente.

Fastify comprueba datos ya preparados; la siembra automática queda limitada a NODE_ENV=test. La verificación de servicio usa DATABASE_URL. El mantenimiento requiere MIGRATION_DATABASE_URL directa. Para recuperar un prefijo anterior a 0027 seguir el [procedimiento aislado](../metabolism/README.md): sin evidencia de aislamiento desde la creación, detenerse.

### Identidad de cierre OMEGA II

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bc370057a48cbc599f900c8db0e26b0e529fb97f49c5653ec6a0b88196784aeb -->

El ciclo 0 comienza en la génesis, aunque el día UTC esté incompleto. Para los siguientes, `scheduledTick` es el primer tick que alcanza la medianoche UTC según epoch y paso persistidos. `tick` es la ejecución real; `runAtTick` puede cambiar al reintentar. El trabajo, evento y outbox usan la misma identidad por mundo y ciclo, con sufijos :event y :apply. La fecha de nómina y el cierre corresponden al período programado; las llegadas usan la ejecución real. El recibo dailyReceipt de indicadores conserva ambos ticks, ciclo y día sin modificar el esquema. Ejemplo: 1440 → 1445 liquida el ciclo 1 una vez; un acuse perdido admite repetir la publicación del mismo cierre. Un recibo incompatible, ausente tras publicación o huérfano bloquea la admisión. No reconstruir pagos por calendario. Reproducir con npm run test:economy-world y npm run test:migrations sobre bases sintéticas desechables.

Antes de sustituir escritores de órdenes que calculaban el día como tick / 1440, detener escrituras y ejecutar en la copia de 0030 `psql -X -v ON_ERROR_STOP=1 -f tools/economy-world/check-order-handoff.sql`. Si faltan calendarios, hay órdenes con génesis fuera de medianoche o ticks distintos de 60 segundos, detener el relevo y conciliar cada ciclo con los recibos y el ledger; no reinterpretar filas. También exigir evidencia de que el calendario nunca cambió. No es un control de reinicio de escritores nuevos.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
**Alcance:** desarrollo, integración, QA manual, E2E remoto y demos temporales. No es producción.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fcb5939de45ee2be56977795179cceeb9a1e79bd665b0386e663f57eb4e44e95 -->

## Relevo de calendario diario en una copia aislada

El worker acota el avance al menor de `WORKER_MAX_CATCHUP_TICKS`, 60 ticks y un día UTC entero en ticks redondeado hacia abajo. Reintenta la ventana antes de avanzar. El paso y origen son los persistidos. No corregirlos cambiando variables. Esto no implementa todavía NC-101/102.

Inventariar procesos, roles y conexiones, bloquear reinicios y acceso de los escritores, detener API, tareas administrativas y workers, drenar sesiones y comprobar transacciones preparadas. Verificar una restauración completa, checksums y continuidad de pausas y siestas. Sin evidencia íntegra, detenerse. Ejecutar el migrador explícito en la copia; el plan no prueba el DDL.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e3b8ce807a6a153e9f39440ba8173db564c04d04861c7eee3c641ebd668ac9b0 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:dd8f2505eb7ac057138ba4ab41f18a0e02b13bf5f9e78be9b77d4923b9161093 -->

Para cada trabajo legado futuro o vencido **sin reclamar**, conciliar primero ciclo, asientos, días ya liquidados, eventos y mensajes incluso archivados. Exigir secuencia sin huecos y reloj JSON y columnas coincidentes. Ante cualquier duda o efecto previo, detenerse. Solo con el corte mantenido y copia verificada, abrir una transacción dedicada y bloquear en modo exclusivo `runtime_world`, `runtime_jobs`, `runtime_events`, `runtime_outbox`, `economy_cycle_run`, `economy_indicator_snapshot` y `economy_payroll_run`. Ejecutar `tools/economy-world/handoff-daily.sql` con mundo ($1), ciclo original ($2) y tick observado del mundo ($3). Exigir el tick legado 1440 × ciclo distinto del esperado; si ya coincide, no convertir. La operación conserva identidad y comprueba ausencia de intentos, lease, error, eventos, mensajes y recibos económicos del período o posteriores. Un trabajo vencido queda elegible solo cuando se alcance su tick UTC corregido. Nunca aplicar durante el arranque.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a00e88eeb403eb6bda89eafeedc7aa6beafeddd5e215ef7ccfa8fa52c1cfb225 -->

Exigir una fila y comparar con el primer tick en o después de la medianoche UTC del ciclo. Si no coincide, revertir toda la transacción. Conservar prueba antes/después. No editar intentos, claves, pagos ni mensajes. Un mensaje emitido con fecha incorrecta necesita conciliación independiente. Antes de reabrir verificar saldos, existencias, posiciones, colas, reloj e historial, y ensayar reinicio con binarios compatibles. Ante discrepancias mantener aislamiento y restaurar íntegramente la copia, sin retocar el registro del migrador. No autoriza un corte real.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8516e2dfef56e42be443d63824702a74f6b9c5a49ecdb0816ac943900e53fd8b -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:348897dd10d4ef87e3f4e2bfb391b66e21c433b5e416139d8b4e266164c3e2b2 -->

**Compatibilidad de arranque.** Antes del bootstrap económico y de reclamar trabajos, se leen el reloj persistido, los trabajos, los eventos y el outbox en una misma transacción de solo lectura con aislamiento `REPEATABLE READ`. Se exige cobertura contigua desde el ciclo cero hasta el día UTC del tick persistido, incluido. Solo se admite ausencia total al crear el calendario en tick cero. Un trabajo terminado necesita su evento `economy.world.daily.scheduled` v1 y su mensaje correspondiente, incluso si ya se confirmó; una entrega pendiente o agotada no es una liquidación y requiere su procedimiento de recuperación. La comprobación no sustituye la conciliación de recibos y asientos. Un historial antiguo purgado o un período no demostrable bloquean el relevo. No reiniciar automáticamente. Los ciclos finalizados por versiones que no emitían el evento quedan bloqueados: no inventar evidencia histórica. Un evento de planificación no es comprobante de nómina. Conciliar por mundo, compañía y día contra líneas, recibos, asientos y saldos; el trabajo agotado o el mensaje en dead-letter detienen el relevo.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7b440d87c4226bbbf97b54363f514c88e641adbb0b9c11bc3b378218422baba5 -->

**Alcance del bloqueo.** La comprobación se repite en cada reinicio, incluso después del relevo. Un fallo diario terminal impide iniciar el worker completo, incluidas las entregas ajenas a economía. Detener los reinicios, preservar la copia y conciliar la causa y el efecto antes de recuperar el trabajo mediante el procedimiento autorizado. No borrar el fallo ni volver a pagar por calendario. Si la versión histórica nunca emitió el evento, mantener la versión compatible y el respaldo anterior al corte hasta aprobar una vía de compatibilidad con evidencia independiente. No mezclar binarios ni degradar contra un esquema ya actualizado.

**Claves de ticks heredados.** En el mismo corte de lectura, cada `world.tick` pendiente o arrendado debe tener libre su clave de evento y outbox (`world-tick:<tick>`). Un proceso antiguo pudo publicar el trabajo A bajo la clave de B. Incluso si el contenido se parece, una clave ocupada con trabajo vivo exige parar y contrastar el ID, el tick original, el evento y el comprobante de entrega en la copia independiente. No editar claves publicadas, vaciar colas ni reclamar de nuevo para desbloquear el arranque.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

**Reinicio del worker (#95 y #96).** La ruta de servicio confirma el reloj y `world.tick` en una transacción bajo el bloqueo del mundo. Un corte anterior a COMMIT revierte ambos; tras COMMIT se recupera la misma clave. El calendario mantiene la ventana actual y la siguiente antes del avance acotado. La fase pendiente en memoria solo optimiza el reintento. Validar con `npm run test:pg-p1` y `npm run test:economy-world` en copias desechables. Si faltan pruebas, aislar escritores y restaurar la copia íntegra compatible. No se autoriza 0031 en instalaciones reales ni la transición NC-101/102.

<!-- /coderabbit-ai-generated:v1 -->

Ejemplo: origen a medianoche, paso de cuatro minutos y tick 1440 corresponden al ciclo 4. Aunque se convierta el trabajo 1, tener solo 0, 1, 4 y 5 no acredita 2 ni 3. Conservar el corte, la copia y los registros originales; buscar evidencia íntegra de los trabajos y mensajes, contrastar pagos y efectos por día. Ensayar la restauración íntegra en otra copia con el mismo mundo, IDs y claves. Si la evidencia no existe, pedir decisión del propietario y revisión independiente antes de cualquier reparación. No generar trabajos históricos, cambiar el tick ni pagar períodos por inferencia. Revertir el código no reabre el servicio de forma segura: mantener escritores detenidos y restaurar el conjunto compatible verificado.

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a5e9892c4c7a159a7a9ba7274ba712f325ab52d951c256f6d10042cfa708aaed -->

El servicio existente en `LBA-SERVER` y la propuesta del repositorio deben contrastarse antes de cualquier publicación. El nombre lógico del Blueprint no autoriza crear otro servicio.

<!-- /coderabbit-ai-generated:v1 -->

- Root Directory: vacío (raíz del monorepo).
- Runtime: Node 22.
- Build Command: npm ci && npm run build.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b74f8ea9c680d94cb31b5cdd75e9331a0b9221eb9add3dd1fa401d78f83109d1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:47240b0a13994a6bb84b62792d85846efbba430d9aeae5418488dd2b34cd0dc7 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9b55d0b3ca674241ddf5817fd61d62d2b98defd85304a071e77478ef82cfc591 -->

- **Estado observado por el propietario el 13-12-2026** ([revisión](https://github.com/Lean031110/NEMESIS_Cuba/pull/74#pullrequestreview-6320643939)): `nemesis-cuba-test-api-74wj`, rama `feature/frontend-progressive-development`, último despliegue `fe4dd71da3dd5624427a0cfe8518b4e9c7473a46`, `autoDeploy=no`, `autoDeployTrigger=off`. Su comando `node packages/runtime/dist/migrate-cli.js && node services/api/dist/server.js` **puede aplicar DDL**. No reiniciar para probarlo. El binario anterior ignora opciones desconocidas: cambiar solo el flag no protege la base.
- **Propuesta sin aplicar**: `node packages/runtime/dist/migrate-cli.js --service-start && node services/api/dist/server.js` únicamente con el nuevo binario validado. No sincronizar el Blueprint ni cambiar el servicio sin autorización independiente. Antes de publicar, comprobar juntos SHA, rama, comando, historial y desactivación de despliegues automáticos.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
- Health Check Path: /ready, no solo /health.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d951e104ad6465ae7b4d057a9fd020f4d93e23013440d7e7b3540f6af852b81b -->

- Auto-Deploy: `off`, también en el Blueprint propuesto. Los checks no autorizan una publicación.

<!-- /coderabbit-ai-generated:v1 -->
- No guardar archivos persistentes en Render. Todos los datos permanentes viven en Neon.
- Escoger una región razonablemente cercana a Neon y verificar latencia antes de fijarla.

Límites del servicio Free: 0,1 CPU, 512 MB RAM, 750 horas de instancia al mes por workspace, suspensión tras 15 minutos sin tráfico entrante y cold start aproximado de un minuto. El filesystem es efímero. Es válido para QA intermitente y demos; no para disponibilidad continua, pruebas de carga o prometer 50 jugadores simultáneos.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:be1bbe56e083ff736f92d17b3fcf3e8d126171b57834cdae8cb88bc763fce1d6 -->

Las migraciones son una operación independiente del inicio de Fastify. Seguir el [procedimiento de corte](../../db/migrations/README.md) y verificar el [historial temporal](../metabolism/README.md) en una copia restaurable.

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

<!-- coderabbit-ai-generated-section:v1:f961bff4c481b028bd89bac66f7d00e23687b70dbe8b115c2445d4a1ac505eb5 -->

Desde la raíz, tras `npm ci` y `npm run build`, usar `node packages/runtime/dist/migrate-cli.js` con un modo explícito:

- `--service-start`: solo `DATABASE_URL` de la aplicación. Un SELECT compara el historial completo con el manifiesto por versión, nombre y SHA-256. Rechaza historial ausente, atrasado, adelantado o alterado (salida 1); configuración inválida, argumentos ausentes, duplicados o incompatibles salen con 2. No crea tablas ni toma el lock del migrador. No certifica que nadie haya alterado objetos fuera del historial.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f9c2feb160bd7693cef32c6b8f4238d711f49b954d3ae44f47745c99de53413d -->

- `--dry-run`: plan de mantenimiento; permite pendientes y no ensaya DDL. `--apply`: aplica explícitamente el lote completo en la ventana aprobada. Ambos usan `MIGRATION_DATABASE_URL` directa obligatoria en todos los entornos, incluso local; rechazar endpoints Neon `-pooler` y confirmar en el proveedor que el resto son directos, fuera del proceso de servicio. La preparación parcial de alimentos tiene su [procedimiento independiente](../metabolism/README.md).

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0edb14d921da4d2006d99c176fec5baebb84809cc1185972ee08a04a1da0e974 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0f7283ae7c3eecd466b4fa94d39fc1222b3bb4be279671cf599ad09c6a78aee1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:793ba544ad566ada6c0e607f04ed16680faa222ff69c7253f70b1878ae6bd624 -->

- Solo tras una verificación satisfactoria se inicia Fastify con `DATABASE_URL`. La API no migra; fuera de NODE_ENV=test verifica datos ya preparados sin sembrarlos. Las operaciones normales de juego pueden escribir después de la admisión. El control no excluye escritores antiguos. Ante fallo detener el arranque, mantener el aislamiento y contrastar copia, historial y manifiesto; nunca corregir el registro a mano. Incluso al iniciar el servidor directamente, el módulo de base comprueba el historial antes de inicializar servicios dependientes. Las rutas de aplicación responden 503 mientras el Kernel no esté READY o DEGRADED; los diagnósticos, incluido `GET /public/status`, conservan las restricciones del borde. Un 200 de estado público puede informar de componentes degradados; comprobar `/ready` antes de admitir tráfico.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Reproducir en PostgreSQL 17 y 18 desechables con `NEMESIS_TEST_PG_URL` de laboratorio y `npm run test:migrations`. El laboratorio invoca el CLI compilado, comprueba que una base vacía sigue vacía y contrasta el historial incluso con conexiones de solo lectura.

<!-- /coderabbit-ai-generated:v1 -->

Comprobar migraciones desde base vacía, actualización desde una base con datos sintéticos existentes y segunda ejecución sin duplicados ni pérdida de datos. En producción futura debe utilizarse un job de release/migración controlado, no hacer competir varias instancias por migrar al arrancar.

## 7. Variables y secretos

Todos los secretos reales deben configurarse en el panel de Render o Cloudflare Secrets. Nunca guardarlos en Git, archivos versionados, PR, capturas, artefactos ni logs.

Render (backend), según `render.yaml`:

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a48f071ca7505dc0c5644f63896c509f150d602a749ce5c450bc5c054d56370c -->

| Variable | Valor |
|---|---|
| NODE_ENV | staging |
| DATABASE_URL | Neon pooled |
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

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated-section:v1:698921b974a40f4388c1d6ba4d9cd2c83e538b1486d5e3d199ab7a5375bab165 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:44bfdd66099c4eadc230c769a445f2b78993339b9f17c7f7c60f870158d7b7b4 -->

- Verificar el workflow en el SHA de destino. En la rama de QA desde `ecaeaa2` se exige `workflow_dispatch` y `backend_sha` igual al commit validado. La confirmación es del operador; no consulta Render. No despachar con un binario anterior ni sin comprobar la branch sintética y el historial.

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated-section:v1:c5a1e17d49ff3f353b75b7c720fe8e3d1e3fea33063e4d6f9e2f97b3d4e2ef0c -->

4. Mantener Render con Auto-Deploy en `Off`. Publicar manualmente solo con autorización separada, nunca por push o fusión.

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fb31a74e6c20df1088626d6a04cdeeed140894427835664f8a0b1ea563f5db8d -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c9f22d4d867ad51dca054bc8c4fd24ad975ed05964c80c09ba433b479a8f9520 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:60978ab9ea6c777eb23629256a1a721f6c44cebebdd3b7966ad3986c833e10b9 -->

5. En esta candidata (no en `main` a fecha del 13-12-2026), `deploy-cloudflare.yml` solo admite inicio manual autorizado y exige los checks del mismo SHA. Una fusión no publica staging. La rama de pruebas incluye todo `main` de `b6e5675` más la autorización manual, pero conserva el migrador antiguo. No reiniciar ese binario. Los datos previos de Render y Neon son históricos; revalidarlos antes de cualquier operación.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:20da66833995fd8d1489ab0142bad3a114846de0444cc6b809d77e8012ccfde2 -->

6. El arranque propuesto verifica el esquema antes de Fastify; no realiza mantenimiento.

<!-- /coderabbit-ai-generated:v1 -->
7. Smoke tests contra el origen Cloudflare: portada, deep links, /health, /ready, cookies, login/registro si SMTP está verificado y WebSocket.
8. Si un smoke test falla, detener la promoción y conservar logs. No ocultar el fallo.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0d2ad3ca79d9f370647c02c2bbfc57254936f2a06b5804560cf086b7ebbfcdb0 -->

Mantener Render en modo manual aunque todos los checks pasen.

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
