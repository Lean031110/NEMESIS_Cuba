# Runbook — staging Free de NÉMESIS CUBA

> **HISTORICAL_SNAPSHOT — evidencia fechada.** Los servicios, cuentas, ramas, URLs, PR, permisos, despliegues, cifras y resultados descritos son los observados en la fecha indicada en el documento. No representan el estado actual ni autorizan cambios operativos. Consulta `docs/status/CURRENT_STATUS.md`, los workflows reales y GitHub antes de actuar.


> **Runbook con evidencia fechada.** Las URLs, nombres de servicios, límites de proveedor, secretos, estado de conexión y pasos de despliegue deben verificarse de nuevo en las cuentas y workflows actuales. No ejecutar comandos de modificación ni usar secretos a partir de capturas antiguas. El estado vigente se resume en `docs/status/CURRENT_STATUS.md`.


**Última comprobación:** 2026-12-10.  
**Uso:** integración y QA con datos sintéticos. Nunca producción.

> **Actualización 2026-12-31.** Este runbook es un snapshot del 2026-12-10. El
> estado vigente, con la evidencia del ensayo de reconciliación y del deploy
> live, está en
> [`STAGING_READINESS_2026-12-30.md`](STAGING_READINESS_2026-12-30.md). Cambios
> desde entonces que afectan a los pasos de abajo:
>
> - La rama activa de Neon `staging` fue reconciliada el 2026-12-30 y tiene 32
>   migraciones canónicas (**active staging RECONCILED PASS**, 32/32); el ensayo
>   previo en copia fue **rehearsal PASS**. Ya no está en 19 migraciones.
> - El backend Render `nemesis-cuba-test-api-74wj` está **live** desde el deploy
>   `dep-dcqoelbrjlhs738vg9rg` sobre `77ba3931` (#166): build successful,
>   `migrate pending=[]`, `kernel.started READY` y `mailTransport=brevo_api`
>   (**Render live PASS**). Ese commit **no** es `main` actual (`21c22697`, #179):
>   ni `21c22697` ni `507aaee0` están desplegados en Render.
> - `render.yaml` en esta rama apunta a `branch: main` (la rama
>   `feature/frontend-progressive-development` ya no existe) y mantiene
>   `autoDeployTrigger: off` por decisión del propietario. Mientras la alineación
>   no esté fusionada, el archivo de `main` sigue declarando la rama retirada;
>   **nunca** sincronices el Blueprint con el servicio.
> - El `startCommand` de staging ejecuta el migrador normal y después Fastify
>   (`migrate-cli.js && server.js`); con 32 migraciones canónicas informa 0
>   pendientes. Requiere `MIGRATION_DATABASE_URL` (conexión directa); la API usa
>   `DATABASE_URL` (pooled). `--reconcile-legacy-portal` no se añade aquí.
> - El Worker público `nemesis-cuba-edge` sigue sirviendo la versión del
>   **2026-12-11** (**Worker public bundle pending**): el deploy de `main` está
>   bloqueado por el gate de derechos de assets hasta integrar #172 y la
>   seguridad pendiente. La observabilidad (`logs` con `invocation_logs` y
>   `persist`, y `traces` con `persist`) **ya está habilitada** en el Worker
>   activo por `script-settings`; eso no publica un bundle nuevo.

Este documento refleja el estado observado de los proveedores y de la PR #44. Los valores secretos no se documentan aquí.

## 1. Estado real verificado

| Componente | Estado |
|---|---|
| Neon `nemesis-cuba-test` | Proyecto PostgreSQL 18, Free, `us-east-2` |
| Neon branch `staging` | Creada desde la branch de pruebas original; estado `ready`; no protegible en el plan Free |
| PostgreSQL de staging | 19 migraciones (0001–0019), 67 tablas base, 1 cuenta sintética, 1 personaje y 11 entradas editoriales |
| Rol de aplicación | `nemesis_staging_app`, permisos `read_write` limitados a `neondb/public`; acceso probado |
| Rol de migraciones | Se usa temporalmente `neondb_owner` en esta base sintética; reemplazar por un rol de migración dedicado antes de producción |
| Cloudflare | Worker `nemesis-cuba-edge` ya existe y usa `workers.dev`; su origen actual es obsoleto/temporal y no tiene `NEMESIS_EDGE_SECRET` configurado |
| GitHub | PR #44 sigue Draft. Workflows de deploy y smoke ahora usan Environment `staging`; el Account ID de Cloudflare se lee desde una variable |
| Render | Workspace `LBA-SERVER` seleccionado. Blueprint `Nemesis Cuba — Staging` creado y planificado; aún espera aprobación antes de crear recursos |
| Brevo | Cuenta conectada, pero el catálogo de dominios devuelve cero dominios autenticados. Correo transaccional real no está listo |

URLs observadas:
- Worker: `https://nemesis-cuba-edge.lean031110-lba.workers.dev`
- PR #44: https://github.com/Lean031110/NEMESIS_Cuba/pull/44
- PR #52, auditoría central: https://github.com/Lean031110/NEMESIS_Cuba/pull/52

**Importante:** Neon Free no permite proteger branches ni cambiar el timeout de suspensión del compute. La branch `staging` está lista pero no protegida. No afirmes lo contrario.

## 2. GitHub — crear el Environment staging

Los workflows `.github/workflows/deploy-cloudflare.yml` y `.github/workflows/staging-smoke.yml` declaran ahora `environment: staging`.

En el repositorio:
1. Abre **Settings → Environments → New environment**.
2. Crea el Environment con el nombre exacto `staging`.
3. Añade los siguientes **Environment secrets**:

| Nombre | Contenido |
|---|---|
| `CLOUDFLARE_API_TOKEN` | API Token de Cloudflare con Workers Scripts:Edit y Account Settings:Read |
| `EDGE_PROXY_SECRET` | Secreto aleatorio, mínimo 32 caracteres; será idéntico en Render |
| `E2E_USERNAME` | Usuario de la cuenta sintética, preferiblemente `qa_nemesis` |
| `E2E_PASSWORD` | Contraseña de una cuenta sintética válida en la branch Neon `staging` |

4. Añade estas **Environment variables**:

| Nombre | Contenido |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | ID de la cuenta Cloudflare |
| `STAGING_BASE_URL` | URL final del Worker; usar la URL `workers.dev` indicada arriba después de desplegar y verificar |

El Account ID no es secreto. No crees una variable pública para ningún token o contraseña. `EDGE_PROXY_SECRET` no se almacena en GitHub: se provisiona directamente en Cloudflare y Render desde sus integraciones, y el workflow confirma que Cloudflare conserva el secret al desplegar.

No envíes secretos por chat, PR, issue, prompt, commits, capturas ni logs. Introdúcelos directamente en GitHub.

### Cuenta sintética E2E

La cuenta existente se verificó en la base, pero no se dispone aquí de su contraseña en claro. No adivines ni reutilices una contraseña desconocida. El agente debe comprobar la cuenta en la rama Neon `staging` y, si hace falta, prepararla mediante `tools/test-env/create-test-account.mjs` con una contraseña nueva y aleatoria. El valor debe guardarse directamente en un gestor de secretos y en el Environment de GitHub; no debe imprimirse en logs.

## 3. Neon — conexiones de la branch staging

Proyecto: `nemesis-cuba-test`.  
Branch: `staging`.  
Base: `neondb`.

Se han preparado:
- `nemesis_staging_app`: usuario de aplicación de alcance limitado.
- `neondb_owner`: dueño actual usado temporalmente para ejecutar migraciones en esta base aislada y sintética.

Contratos:
- `DATABASE_URL`: URL pooled de `nemesis_staging_app`.
- `MIGRATION_DATABASE_URL`: URL directa (sin `-pooler`) de un usuario con permisos de migración. Por ahora la migración de staging puede usar `neondb_owner`, pero esta excepción no es aceptable para producción.

La integración de Neon puede obtener las cadenas directamente y pasarlas a Render sin mostrarlas en la conversación. No copies esas cadenas en documentos versionados, issues ni comentarios.

La branch de staging se creó a partir de la base sintética actual y contiene 19 migraciones, no está vacía. No ejecutar `DROP`, reset ni migraciones destructivas en ella.

## 4. Render — pendiente de elegir workspace

La cuenta Render conectada muestra dos workspaces:
- `My Workspace`
- `LBA-SERVER`

El workspace ha sido seleccionado por el propietario:
1. Inspeccionar los servicios y Blueprints existentes en ese workspace.
2. Reutilizar un servicio/Blueprint compatible si ya existe; no duplicar recursos.
3. Si no existe, planificar el Blueprint de `render.yaml` desde `main` (desde el 2026-12-30; la rama `feature/frontend-progressive-development` ya no existe).
4. Presentar el plan de Render al propietario y obtener su aprobación antes de aplicarlo.
5. Confirmar el servicio real, su hostname y su deploy ID.

El Blueprint debe usar:
- Node 22.
- Build desde la raíz: `npm ci && npm run build`.
- Start: migrador normal y después Fastify (`migrate-cli.js && server.js`). El
  historial activo ya es canónico 0001–0032 desde el 2026-12-30.
- Health check: `/ready`.
- `autoDeployTrigger: off`. El deploy live ya se verificó el 2026-12-31 sobre
  `77ba3931`, pero activar `checksPass` sigue siendo una decisión del
  propietario y no se hace en esta fase. No lo actives antes.
- Rama de staging explícita (`main`), no producción.

Variables esperadas en el servicio:

| Variable | Valor |
|---|---|
| `NODE_ENV` | `staging` |
| `WORLD_ID` | `cuba-dev` |
| `DB_POOL_MAX` | `5` |
| `DATABASE_URL` | Neon pooled, rol `nemesis_staging_app` |
| `MIGRATION_DATABASE_URL` | Neon directa, rol de migraciones |
| `APP_ORIGIN` | Origen HTTPS final de Cloudflare |
| `EDGE_PROXY_SECRET` | Secreto generado y distribuido directamente a Render y Cloudflare por las integraciones; no se guarda en GitHub |
| `MAIL_TRANSPORT` | `brevo_api` en staging; el blueprint lo conserva con `sync: false` y no lo sustituye por `disabled` |
| `EMAIL_VERIFICATION_REQUIRED` | `true` |
| `BREVO_API_KEY` | API key transaccional de Brevo |
| `MAIL_FROM` | Remitente de un dominio autenticado |
| `ECONOMY_RULE_SET_ALLOW_TEST_ONLY` | `true`, solo en esta base TEST_ONLY |
| `ADMIN_SECRET_KEY` | Render genera uno automáticamente con `generateValue`; no se expone |
| `ADMIN_TOKEN` | No configurar hasta demostrar qué endpoint vigente lo consume |

No publiques los valores en este runbook. Las variables que se cambien deben guardarse sin reemplazar las demás y sin desplegar antes de completar el lote de configuración.

## 5. Cloudflare — Worker existente

Worker: `nemesis-cuba-edge`.  
URL workers.dev: `https://nemesis-cuba-edge.lean031110-lba.workers.dev`.

El Worker tiene Static Assets y bindings `ASSETS`, `BACKEND_ORIGIN`, `SITE_ORIGIN` y `ENVIRONMENT`. La verificación del 2026-12-11 confirma:
- `BACKEND_ORIGIN` es `https://nemesis-cuba-test-api-74wj.onrender.com`, el hostname real del backend Render.
- El secreto del borde está configurado: `/public/status` responde 200 a través del Worker y 403 directamente en Render.
- No hay custom zone/domains asociados en la cuenta inspeccionada; workers.dev sí está habilitado.

Despliegue:
1. Confirmar el hostname real del backend en `wrangler.toml`.
2. Añadir `CLOUDFLARE_API_TOKEN` al Environment `staging` de GitHub.
3. Ejecutar **Actions → Desplegar staging — Worker y assets** o esperar al evento posterior a CI.
4. El workflow espera todos los checks del SHA, compila, despliega y ejecuta smoke HTTP + E2E remoto.
5. No se pasa `BACKEND_ORIGIN` por input: el valor canónico vive en `wrangler.toml`.
6. El workflow debe demostrar health, sitemap, robots, estado, rutas del portal y `/auth/session` a través del Worker.

No cambies el binding `BACKEND_ORIGIN` al nombre lógico sin sufijo: no resuelve.

## 6. Brevo — estado y verificación

La cuenta Brevo está conectada y el backend de staging acepta solicitudes de
recuperación (`202`), lo que confirma que `MAIL_TRANSPORT` no está en
`disabled`. La recepción final en un buzón controlado por el propietario sigue
siendo la comprobación pendiente. En la inspección inicial no había dominios
listados/autenticados y la integración disponible no exponía la API key
transaccional; esa situación debe revisarse en el panel antes de declarar el
correo listo para usuarios reales.

Para activar correo real:
1. El propietario debe disponer de un dominio cuyo DNS pueda modificar.
2. En Brevo, abrir **Settings → Senders, Domains & Dedicated IPs → Domains** (el nombre puede variar según la UI).
3. Añadir el dominio y publicar los registros que Brevo indique para su verificación, DKIM y DMARC.
4. Verificar el dominio y crear/validar un remitente, por ejemplo `no-reply@tu-dominio`.
5. Generar una API key transaccional y guardarla directamente en Render como `BREVO_API_KEY`.
6. Establecer `MAIL_FROM` con ese remitente.
7. Enviar un único correo de prueba a una dirección del propietario y verificar recepción y enlaces.

Render Free bloquea SMTP 25/465/587; el código debe usar la API HTTPS de Brevo, no SMTP. Si aún no hay dominio, deja el correo en estado bloqueado y mantén la verificación obligatoria; no simules envíos ni desactives la verificación para esconder el problema.

## 7. Orden seguro de activación

1. Confirmar workspace Render.
2. Inspeccionar/planificar el Blueprint y revisar el plan con el propietario.
3. Aprobar la creación del backend de staging y configurar sus variables.
4. Verificar `/ready` y que la API solo acepta las rutas privadas con el secreto de borde.
5. Desplegar el Worker con el hostname Render real y secreto compartido.
6. Guardar la URL del Worker como `STAGING_BASE_URL` en GitHub Environment `staging`.
7. Ejecutar el workflow de smoke remoto.
8. Validar login, logout, onboarding, WebSocket, cookies, rutas protegidas y correo cuando el dominio esté autenticado.
9. Guardar evidencia sanitizada; no incluir cookies, tokens, contraseñas, connection strings ni payloads privados.
10. Mantener PR #44 en Draft y no desplegar producción ni fusionar sin aprobación expresa.

## 8. Limitaciones y criterios de aceptación

- Neon Free no permite proteger branches ni cambiar el timeout de suspensión; la branch `staging` no está protegida.
- GitHub connector permite modificar archivos y PR, pero no crear/leer/editar secretos o Environments desde esta sesión.
- La integración Render exige que el propietario elija un workspace antes de cualquier operación.
- La integración Brevo no expone la API key transaccional para copiarla automáticamente a Render.
- Cloudflare Worker no puede servir API privada correctamente hasta que el origen real y el secreto estén configurados.

No declarar el entorno operativo hasta que:
- Render tenga un deploy `live` verificado. **Hecho el 2026-12-31** para
  `77ba3931` (`dep-dcqoelbrjlhs738vg9rg`); cualquier otro commit exige su propio
  deploy, porque `autoDeployTrigger` sigue en `off`.
- `/ready` pase.
- El Worker público sirva el bundle del SHA decidido y `/release.json` exista.
  **Pendiente**: sigue la versión del 2026-12-11.
- Worker devuelva 200 por rutas públicas y rutas API autorizadas.
- Render directo rechace las rutas privadas con 403.
- WebSocket real pase a través del Worker.
- Smoke autenticado remoto esté en PASS.
- Correo real se pruebe después de autenticar el dominio.
