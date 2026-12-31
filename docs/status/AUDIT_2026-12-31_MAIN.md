# Auditoría general de `main` (2026-12-31 UTC)

**Base auditada:** `main` en `527fbcdad191463cc1e0eead8fe481486c756cfe`,
tras la integración secuencial de #173, #160, #161, #162, #163 y #159.
**Carácter:** auditoría de solo lectura sobre el árbol y los checks de GitHub.
No se hizo refactorización masiva ni se cambió código de producto en esta PR.
Las correcciones documentales de esta misma PR solo actualizan el índice y el
estado; no alteran comportamiento.

## 1. Estado de integración y CI en el momento de la auditoría

- `main` `527fbcdad191463cc1e0eead8fe481486c756cfe` contiene #173, #160, #161,
  #162, #163 y #159. #164 está cerrada como sustituida y su rama
  `integrate/phase2-evolution-2026-12-29` se conserva.
- La CI de `main` en ese SHA quedó en **FAILURE**, no por el código de producto
  sino por una carrera de reloj que quedó en `tools/notifications-lab/run.mjs`:
  - Job `Chromium headless · 5 viewports` del run `53045407401` (job
    `164254700823`), paso «Laboratorios PostgreSQL de notificaciones,
    migraciones y autonomía NPC»:
    `✗ expiración de 24 h (TTL corto verificable): AssertionError: visible antes de expirar`
    (`run.mjs:742`); resultado `25 pruebas OK, 1 fallidas`.
  - El job «Esperar checks, desplegar y hacer smoke» del run `53045407389`
    falló **antes de desplegar** porque uno de los checks obligatorios
    (`Chromium headless · 5 viewports`) estaba en `failure`; su log dice
    `Checks fallidos: Chromium headless · 5 viewports:failure` y no ejecutó
    ningún despliegue. No se desplegó ni publicó nada.
- Corrección abierta en la PR #179 (`fix/notifications-ttl-race`, commit
  `c5fdf6f0`): el TTL de 60 ms se verifica directamente en la fila y la rama
  «visible → caducada → barrido» usa un TTL de 1 h con caducidad forzada por
  `UPDATE`. No se aumentaron timeouts ni se eliminó ninguna aserción. Está
  pendiente de su CI y de fusión para devolver `main` a verde.
- PR independientes abiertas al corte: #174 (lockfile con binarios opcionales
  para npm 11; CI `SUCCESS` en su HEAD), #175 (auditoría de assets; CI
  `SUCCESS` en su HEAD), #176 (ampliación de la sonda de rendimiento; CI
  `SUCCESS` en su HEAD), #178 (propuesta de vehículos; sin CI al corte) y #179.

## 2. Arquitectura, dependencias y organización

Comprobado:

- Monorepo con workspaces `apps/*`, `services/*`, `packages/*`; cliente
  React+Vite+Phaser, API Fastify y PostgreSQL; `engines.node >=22.0.0`.
- Paquetes de dominio separados (`domain`, `territory`, `economy`,
  `economy-store`, `economy-world`, `kernel`, `npc`, `notifications`,
  `policy`, `runtime`, `game-store`). El servidor es la autoridad en los
  módulos revisados; el cliente usa `movementClient`/`routePlan` y no escribe
  saldos, inventarios ni resultados de dominio.
- 33 entradas en `db/migrations` (0001–0032 más el README), con runner
  expand/contract y pruebas PG17/PG18 en CI.

Hallazgos:

1. **Contrato compartido sin consumidor.** `packages/contracts` solo contiene
   `eventEnvelope.ts` (65 líneas) y no tiene ninguna importación en `apps`,
   `packages` ni `services`. Los DTO de la API están duplicados a mano en
   `apps/web/src/api/types.ts` (325 líneas) y
   `apps/web/src/api/economyWorldTypes.ts` (171 líneas). Riesgo de deriva entre
   frontend y backend; no se corrigió aquí porque exige una PR propia y
   compatible.
2. **Módulos muy grandes.** Los mayores son
   `packages/economy-world/src/store.ts` (5140 líneas),
   `packages/economy-store/src/store.ts` (2374),
   `packages/economy-world/src/catalog.ts` (2070),
   `packages/territory/src/data/catalogData.ts` (1881),
   `services/api/src/portal.ts` (1512),
   `services/api/src/auth.ts` (1427),
   `apps/web/src/admin/AdminPage.tsx` (1417),
   `apps/web/src/game/NeighborhoodScene.ts` (1406) y
   `packages/game-store/src/chat.ts` (1306). No se propone un refactor masivo:
   dividir por caso de uso en PR pequeñas con las pruebas actuales como red.
3. **Trabajo duplicado menor.** La lectura de cookies CSRF está repetida en
   `apps/web/src/api/csrf.ts` y `apps/web/src/admin/adminApi.ts`; se puede
   unificar en una utilidad compartida en una PR pequeña.
4. **Dependencias.** `package.json` raíz no tiene dependencias de ejecución;
   las principales están en los workspaces. El lockfile actual requiere npm 10
   para `ci` limpio; la PR #174 añade los binarios opcionales de todas las
   plataformas para que npm 11.19.1 también funcione sin cambiar versiones.

## 3. Seguridad, persistencia y validaciones

Comprobado por inspección estática:

- No se encontraron `eval`, `new Function`, `innerHTML` ni tokens en
  `localStorage`. Las cookies de sesión son `HttpOnly`; el CSRF se lee de una
  cookie legible y se envía por cabecera. La administración usa su propia
  sesión, MFA y cookies.
- Los tres `dangerouslySetInnerHTML` del portal
  (`EventsPage.tsx`, `NewsPages.tsx`, `AnnouncementsPage.tsx`) reciben
  `bodyHtml` generado por `renderMarkdown` en `packages/domain/src/markdown.ts`:
  escapa todo el HTML, solo permite etiquetas de una lista cerrada y enlaces
  `http(s)` absolutos. No hay una segunda política de saneado en el cliente.
- Las consultas SQL revisadas usan parámetros (`$1`, `$2`, …); no se observó
  interpolación de datos de usuario en SQL. Las rutas sensibles de identidad,
  chat, portal y notificaciones devuelven `429` con limitadores.
- Migraciones versionadas; el runner comprueba checksums/estado y la CI de PR
  ejecuta las pruebas de actualización de esquema en PG17/18 (el nombre del
  check conserva «0001 → 0030», pero el árbol ya contiene hasta `0032`).
- No se hizo pentest, prueba de carga ni revisión legal; este apartado no
  sustituye esas validaciones.

## 4. Contratos frontend, backend y simulación

- El movimiento por destino y la autoridad del servidor están cubiertos por
  `movementClient.test.ts`, E2E de 5 ventanas y los laboratorios P1/P2.
- La simulación NPC y la economía tienen sus propios paquetes y pruebas de
  integración. La sonda `perfProbe` es de solo lectura: no modifica el estado
  del juego, lee `performance.memory` con `null` si no existe y no añade
  listeners ni timers propios.
- El punto débil es la falta de DTO compartidos (hallazgo 2.1): el contrato se
  mantiene por pruebas y disciplina, no por tipos compartidos entre frontend y
  backend.
- El render de vehículos sigue siendo decoración estática: no hay entidad de
  dominio, ruta, colisión ni persistencia de vehículos. La propuesta #178
  define la arquitectura para cambiarlo sin confundir orientación visual con
  coordenadas lógicas.

## 5. Rendimiento y memoria

- La instrumentación de #163 ya mide FPS, frame time p50/p95/máximo, frames
  lentos, heap real cuando existe y transiciones de interior. La PR #176 añade
  carga inicial, resumen de sesión, historial de interiores y resumen de
  crecimiento de heap, sin timers nuevos.
- **No hay mediciones en Android físico.** El único dato local es
  `docs/art/evidence/performance-local.json` (Chromium headless de
  escritorio/VM) y no se presenta como móvil. El procedimiento para dos
  teléfonos está en `docs/operations/ANDROID_DEVICE_BENCHMARK.md`.
- No se observaron resultados de rendimiento inventados en la documentación
  revisada; no se puede afirmar una mejora o regresión de rendimiento sin la
  medición real pendiente.

## 6. Funcionalidades incompletas o simuladas y verdad documental

- **Vehículos:** decoración estática (8 celdas del atlas consumidas, 24 sin
  consumidor; dos dibujos por modelo). Así lo declara `NEXT_PHASE_PLAN.md` y lo
  comprueba `assetConsumers.test.ts`.
- **Arte:** 12 recursos en el catálogo, todos `draft`,
  `owner-review-required` y `distributionReady=false`; 4 SVG v001 sin
  integrar; 20 prefabs son placeholders dibujados por código; 7 de 23 prefabs
  tienen consumidor en el piloto. La aceptación visual provisional del titular
  (2026-12-26) no es aprobación de derechos. El informe
  `docs/art/ASSET_LICENSE_AUDIT_2026-12-31.md` (PR #175) lo detalla. El gate de
  distribución sigue cerrado.
- **Portal y ayuda:** las funciones no implementadas se marcan como
  planificadas; no se encontraron botones que simulen funciones inexistentes.
- **Demo:** `tools/demo/run.mjs` usa PostgreSQL real y las mismas clases de la
  API, no mocks.
- **Documentación desactualizada corregida en esta PR:** `README.md` y
  `docs/README.md` seguían en el corte `a3e5bfd` (2026-12-18), con migraciones
  «0001–0030», NC-101–NC-105 como no implementadas y `PR #74`/`0031` como
  candidatos no integrados; en realidad `main` está en `527fbcda`, tiene
  migraciones hasta `0032` y NC-101–NC-105 implementadas. También se actualiza
  `CURRENT_STATUS.md`, que aún decía que #159 estaba pendiente de fusión y que
  #164 seguía en borrador. Se añaden al índice los documentos nuevos de la
  integración, benchmark Android, auditoría de assets, propuesta de vehículos y
  esta auditoría.

## 7. Mejoras propuestas (PR pequeñas, verificables y reversibles)

1. **Ahora:** fusionar #179 con su CI verde para devolver `main` a verde;
   después actualizar y revisar #174, #175, #176 y #178 con el `main` real y su
   propia CI. No se fusionó ninguna PR nueva en esta auditoría; la corrección
   de CI (#179) queda pendiente de fusión cuando esté verde.
2. **Contratos:** crear DTO compartidos en `packages/contracts` y hacer que
   `apps/web/src/api/types.ts` y `economyWorldTypes.ts` los reexporten o los
   usen, sin romper la API; prueba de contrato adicional.
3. **Utilidad de cookies:** unificar la lectura de la cookie CSRF de `csrf.ts` y
   `adminApi.ts` en una función compartida con prueba.
4. **Módulos grandes:** empezar por `services/api/src/portal.ts` y
   `auth.ts`, separando rutas por dominio con pruebas existentes; después
   evaluar `economy-world/store.ts`. Sin cambios de comportamiento ni de esquema
   en la misma PR.
5. **Hardware:** ejecutar el procedimiento de `ANDROID_DEVICE_BENCHMARK.md` en
   los dos teléfonos y registrar los valores reales; hasta entonces no fijar
   umbrales.
6. **Assets:** el titular debe aportar identidad/titularidad y declaración de
   derechos; no abrir el gate ni marcar recursos como aprobados por esta
   auditoría.
7. **Vehículos:** si el propietario acepta la propuesta #178, implementar V1
   (dominio puro y grafo de una escena piloto) en una PR independiente con
   parámetros `TEST_ONLY`.

## 8. Pruebas y evidencia de esta auditoría

- Lectura estática del árbol de `main` `527fbcda`, de los workflows y de los
  logs descargados del run `53045407401` y del run `53045407389`.
- Comprobaciones de búsqueda en código para seguridad, contratos, módulos
  grandes, documentación y funcionalidades simuladas (resultados citados en las
  secciones anteriores).
- No se ejecutó la suite completa en esta VM para esta PR de solo
  documentación; la CI de la PR validará formato y el resto de comprobaciones.
- No se tocó código de producto, dependencias, assets, ramas históricas ni
  despliegues.
