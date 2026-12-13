# Runbook — staging Free de NÉMESIS CUBA

**Última comprobación:** 2026-12-10.  
**Uso:** integración y QA con datos sintéticos. Nunca producción.

Este documento refleja el estado observado de los proveedores y de la PR #44. Los valores secretos no se documentan aquí.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a618e3f6a7bdfed32b794f88e4b35d46422d2818e5c61b3a315ca55703745e01 -->

## 1. Registro histórico del 10 de diciembre de 2026 (no acredita la configuración actual)

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:593ad5f2547e3cd2b81eb8282d50d82eedf807748c72416561116f8aac0b5a45 -->

| Nombre | Contenido |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Token acotado a la cuenta de QA para publicar el Worker |
| `E2E_USERNAME` | Usuario sintético del entorno aislado |
| `E2E_PASSWORD` | Contraseña de esa cuenta sintética |


<!-- /coderabbit-ai-generated:v1 -->
4. Añade estas **Environment variables**:

| Nombre | Contenido |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | ID de la cuenta Cloudflare |
| `STAGING_BASE_URL` | URL final del Worker; usar la URL `workers.dev` indicada arriba después de desplegar y verificar |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d55205f9a874ce3df8b313d6e12b1ab1fc1e7bf4a22ca56ac579fb31c55ea173 -->

La variable de cuenta de QA es obligatoria. No almacenar el secreto compartido en GitHub: corresponde a `EDGE_PROXY_SECRET` en Render y `NEMESIS_EDGE_SECRET` en Cloudflare. Verificar ambos extremos mediante el smoke sin imprimir valores.

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:238aae4c113415ef4db6bef55afa1ec00a155986a8f3b64644b3c58833fad463 -->

El registro de 19 migraciones es histórico. Exigir evidencia actual de una rama Neon sintética e independiente, su historial completo y una copia verificada. No ejecutar reset, DDL ni migraciones reales como parte del arranque.

## 4. Render — servicio existente

El propietario identificó `nemesis-cuba-test-api-74wj` en la rama de pruebas, con publicación automática desactivada y un binario antiguo que puede migrar al iniciar. No duplicar el servicio ni sincronizar el Blueprint. Confirmar en el panel la identidad del servicio, el SHA y el comando antes de cualquier actuación.


<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5f0deab0051088dc7da51f19edef42732295ee112b75a20371971d2aa55099e1 -->

El Blueprint debe usar:
- Node 22.
- Build desde la raíz: `npm ci && npm run build`.
- Start: `node packages/runtime/dist/migrate-cli.js --service-start && node services/api/dist/server.js` solo con el nuevo binario. Consultar [estado observado](TEST_ENVIRONMENT.md#6-migraciones-y-arranque-de-staging).
- Health check: `/ready`.
- `autoDeployTrigger: off`.
- Rama de staging explícita, no producción.

<!-- /coderabbit-ai-generated:v1 -->

Variables esperadas en el servicio:

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f0ab1078676810f64f5db4dff246a34bd4e4d06bb2c52ebe158c22d1cc2e2b33 -->

| Variable | Valor |
|---|---|
| `NODE_ENV` | `staging` |
| `WORLD_ID` | `cuba-dev` |
| `DB_POOL_MAX` | `5` |
| `DATABASE_URL` | Neon pooled, rol `nemesis_staging_app` |
| `APP_ORIGIN` | Origen HTTPS final de Cloudflare |
| `EDGE_PROXY_SECRET` | Secreto generado y distribuido directamente a Render y Cloudflare por las integraciones; no se guarda en GitHub |
| `MAIL_TRANSPORT` | `brevo_api` en staging; el blueprint lo conserva con `sync: false` y no lo sustituye por `disabled` |
| `EMAIL_VERIFICATION_REQUIRED` | `true` |
| `BREVO_API_KEY` | API key transaccional de Brevo |
| `MAIL_FROM` | Remitente de un dominio autenticado |
| `ECONOMY_RULE_SET_ALLOW_TEST_ONLY` | `true`, solo en esta base TEST_ONLY |
| `ADMIN_SECRET_KEY` | Render genera uno automáticamente con `generateValue`; no se expone |
| `ADMIN_TOKEN` | No configurar hasta demostrar qué endpoint vigente lo consume |

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:964caf61b20b6ba85afa370e6f981269aa9616d72e43c053bd22d929c53db4b8 -->

1. Comprobar el servicio existente y Auto-Deploy desactivado. Identificar la rama Neon independiente y su origen sintético; no usar una copia con datos reales. Confirmar el rol de aplicación sin permisos de mantenimiento.
2. Comparar el SHA integrado con el de la rama de pruebas, comprobar el nuevo binario, el historial completo y la preparación del mundo en una copia aislada. Detenerse ante cualquier discrepancia.
3. Solo con los controles satisfechos, aplicar el comando verificador al binario compatible y publicar manualmente el servicio existente. Comprobar el SHA real antes de declarar `backend_sha` al workflow.


<!-- /coderabbit-ai-generated:v1 -->4. Verificar `/ready` y que la API solo acepta las rutas privadas con el secreto de borde.
5. Desplegar el Worker con el hostname Render real y secreto compartido.
6. Guardar la URL del Worker como `STAGING_BASE_URL` en GitHub Environment `staging`.
7. Ejecutar el workflow de smoke remoto.
8. Validar login, logout, onboarding, WebSocket, cookies, rutas protegidas y correo cuando el dominio esté autenticado.
9. Guardar evidencia sanitizada; no incluir cookies, tokens, contraseñas, connection strings ni payloads privados.
10. Mantener PR #44 en Draft y no desplegar producción ni fusionar sin aprobación expresa.

## 8. Limitaciones y criterios de aceptación

- Neon Free no permite proteger branches ni cambiar el timeout de suspensión; la branch `staging` no está protegida.
- GitHub connector permite modificar archivos y PR, pero no crear/leer/editar secretos o Environments desde esta sesión.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:beb760a02bf5a88642274c4b9a0fa9fe7f06aa2b2b6a52091a0d55a300c59371 -->

- El servicio y la base deben poder verificarse directamente en sus paneles antes de proceder.

<!-- /coderabbit-ai-generated:v1 -->
- La integración Brevo no expone la API key transaccional para copiarla automáticamente a Render.
- Cloudflare Worker no puede servir API privada correctamente hasta que el origen real y el secreto estén configurados.

No declarar el entorno operativo hasta que:
- Render deploy llegue a estado `live`.
- `/ready` pase.
- Worker devuelva 200 por rutas públicas y rutas API autorizadas.
- Render directo rechace las rutas privadas con 403.
- WebSocket real pase a través del Worker.
- Smoke autenticado remoto esté en PASS.
- Correo real se pruebe después de autenticar el dominio.
