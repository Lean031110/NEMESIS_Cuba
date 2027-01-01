# Auditoría general de `main` (2026-12-31 UTC, revisada 2027-01-01 UTC)

**Base auditada inicialmente:** `main` en
`527fbcdad191463cc1e0eead8fe481486c756cfe`, tras la integración secuencial de
#173, #160, #161, #162, #163 y #159.
**Revisión posterior:** `main` en `954195422377d3efcc448787976133aa32daec0b`, tras integrar #179 y
#174–#178. Esta revisión corrige las referencias que quedaron obsoletas y
responde a las dos observaciones P2 de la revisión del propietario en esta PR.
**Carácter:** auditoría de solo lectura sobre el árbol y los checks de GitHub.
No se hizo refactorización masiva ni se cambió código de producto en esta PR.
Las correcciones documentales de esta misma PR solo actualizan el índice, el
estado y el registro de decisiones; no alteran comportamiento.

## 1. Estado de integración y CI en el momento de la auditoría

- `main` `21c2269731a0904db5cd92ccf33414a82dbc48f8` contiene #179
  (`fix/notifications-ttl-race`), que elimina la carrera de reloj de la prueba
  de TTL de notificaciones dejada por #173. Su CI completa (`18/18` checks
  `success` + CodeRabbit `SKIPPED`, SonarCloud Quality Gate `OK`, CodeQL) pasó
  en ese SHA.
- Secuencia ejecutada el 2027-01-01 UTC, cada PR actualizada con el `main` real
  por merge no destructivo y fusionada por squash solo con su propia CI verde
  sobre el SHA validado:

| PR | Rama | SHA validado (CI `success` + CodeRabbit `SKIPPED`) | Squash en `main` |
|---|---|---|---|
| #174 | `chore/lockfile-optional-deps` | `2242aa4bfdbe34e25106170fddf35e0167458258` | `bbbbcb440c40a44ce4df1d15738c19b1fdd64075` |
| #175 | `docs/asset-license-audit` | `0adc6ce5a48785eb221edbc02baa62aadcb16850` | `1c651d49c7668750a96a8fda77b25a4ab53663f1` |
| #176 | `feat/android-perf-benchmark` | `50f8b63f5c90a9a8aa380b748036f0fe6345a0ca` | `87a438b86c29334292cf30447e65d65a16ff8996` |
| #178 | `docs/vehicle-evolution-architecture` | `1c5ef0949d9f5e4d17a3c0adee860493c7359276` | `954195422377d3efcc448787976133aa32daec0b` |

- #174 lo actualizó otro agente con `main` `21c22697` (merge `2242aa4b`) y su
  CI quedó en `success` salvo el check informativo externo «Code scanning AI
  findings on PR #174» (`github-advanced-security`), que falló por un error de
  su propia herramienta (fallo de `autofind` con exit 1, sin hallazgo) y no es
  un check obligatorio. No se usó para justificar el merge.
- La PR #164 (`integrate/phase2-evolution-2026-12-29`) está cerrada como
  sustituida y su rama se conserva.
- El workflow `Desplegar staging — Worker y assets` del run `53049444764` (push
  a `main` `21c22697`) falló **antes de desplegar**: esperó los 14 checks
  obligatorios hasta que estuvieron verdes (`Todos los checks obligatorios están
  verdes`), ejecutó `npm ci` y se detuvo en
  `node tools/assets-gallery/distribution-gate.mjs` con
  `DISTRIBUTION GATE BLOCKED — la distribución oficial queda bloqueada hasta la
  aprobación expresa del titular` y exit 1. La causa es el gate de assets
  cerrado (ningún recurso `approved`), no un fallo de compilación ni de E2E. No
  hubo build, publicación, smoke ni despliegue. El run anterior `53045407389`
  (SHA `527fbcda`) falló antes, con `Checks fallidos: Chromium headless · 5
  viewports:failure` por la carrera de TTL que corrigió #179.
- Ningún resultado de CI de un SHA se reutilizó para otro. No se hizo
  force-push ni se saltaron protecciones.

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
4. **Dependencias.** Tras #174, `package-lock.json` incluye los binarios
   opcionales de esbuild y rollup de todas las plataformas publicadas:
   `npm ci` limpio funciona con npm 11.19.1 y Node 24.22.1 (verificado en
   local), además de npm 10 en CI. `npm audit` (todos los niveles) da **0
   vulnerabilidades**. `ws` está en 8.23.4 y `minimatch` en 11.0.31
   (typescript-eslint) y 3.1.5 (ramas heredadas de herramientas); las PR de
   Dependabot #169 (`ws`) y #165 (`minimatch`) están cerradas sin fusionar
   porque el arreglo ya está en `main`. No se añadieron exclusiones,
   overrides ni supresiones de auditoría.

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
  (integrada como documento) define el contrato técnico para cambiarlo sin
  confundir orientación visual con coordenadas lógicas y mantiene la autoridad
  en el servidor. No se implementa V1 hasta su aceptación.

## 5. Rendimiento y memoria

- La instrumentación de #163 ya mide FPS, frame time p50/p95/máximo, frames
  lentos, heap real cuando existe y transiciones de interior. La PR #176
  integrada añade carga inicial, primera escena disponible, resumen de sesión,
  historial de interiores y resumen de crecimiento de heap, sin timers nuevos.
  Pruebas locales ejecutadas antes de fusionar #176: 5 archivos / 58 pruebas
  `pass` y `npm run typecheck` 0.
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
- **Arte:** 12 recursos en el catálogo, todos `draft` y
  `distributionReady=false`; 4 SVG v001 sin integrar; 20 prefabs son
  placeholders dibujados por código; 7 de 23 prefabs tienen consumidor en el
  piloto. La aceptación visual provisional del titular (2026-12-26) no es
  aprobación de derechos. El informe
  `docs/art/ASSET_LICENSE_AUDIT_2026-12-31.md` (PR #175, ya en `main`) verificó
  los 12 SHA-256 de la autorización del titular registrada en #170: coinciden
  los 12 con los archivos reales. Esa autorización cubre solo esos 12 archivos,
  no aprueba visualmente los 4 SVG y no pone `distributionReady=true`. El gate
  de distribución sigue **BLOQUEADO** (exit 1) y no se aprueba ningún recurso.
- **Portal y ayuda:** las funciones no implementadas se marcan como
  planificadas; no se encontraron botones que simulen funciones inexistentes.
- **Demo:** `tools/demo/run.mjs` usa PostgreSQL real y las mismas clases de la
  API, no mocks.
- **Documentación desactualizada corregida en esta PR:** `README.md`,
  `docs/README.md` y `CURRENT_STATUS.md` seguían en el corte `a3e5bfd`
  (2026-12-18), con migraciones «0001–0030», NC-101–NC-105 como no
  implementadas y `PR #74`/`0031` como candidatos no integrados. Esta revisión
  actualiza el corte a `main@954195422377d3efcc448787976133aa32daec0b`, retira las referencias a #179 como
  «pendiente de fusión» y actualiza `docs/DECISION_LOG.md` para que su regla
  vigente de NC-101–NC-105 (implementadas en `main`) no contradiga a
  `CURRENT_STATUS.md`; la nota antigua del 2026-12-17 queda como snapshot
  histórico.

## 7. Mejoras propuestas (PR pequeñas, verificables y reversibles)

1. **Hecho:** #179 se fusionó y `main` quedó verde; #174, #175, #176 y #178 se
   actualizaron con el `main` real, se validaron y se fusionaron por squash.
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
6. **Assets:** el titular debe decidir sobre #170/#172/#149 y completar la
   evidencia por recurso antes de abrir el gate. No abrir el gate ni marcar
   recursos como aprobados por esta auditoría.
7. **Vehículos:** si el propietario acepta la propuesta #178, implementar V1
   (dominio puro y grafo de una escena piloto) en una PR independiente con
   parámetros `TEST_ONLY`.

## 8. Pruebas y evidencia de esta auditoría

- Lectura estática del árbol de `main` `527fbcda` y de los SHA integrados, de
  los workflows y de los logs descargados de los runs `53049444764`,
  `53061909849` y `53066439488`.
- Comprobaciones de búsqueda en código para seguridad, contratos, módulos
  grandes, documentación y funcionalidades simuladas (resultados citados en las
  secciones anteriores).
- Local: `npm ci` con npm 11.19.1 (exit 0), `npm audit` (0 vulnerabilidades),
  `node tools/assets-gallery/validate.mjs` PASS (12 assets),
  `distribution-gate.mjs` exit 1 (esperado), `npm run format:check` 0 y
  `node --test`/Vitest de los archivos tocados por #176 (58/58).
- Servicios comprobados con GET de solo lectura el 2027-01-01: Worker
  `nemesis-cuba-edge` (`/health` 200, `/ready` 200 con 32/32 migraciones y
  kernel READY, `/public/status` 200, `/auth/session` 401, `/release.json`
  200 `text/html` del SPA porque el Worker activo no publica ese marcador) y
  Render (`/ready` 200, `/health/live` 200; `/release.json` y `/public/status`
  directos 403, solo alcanzables por el borde).
- No se ejecutó la suite completa en esta VM para esta PR de solo
  documentación; la CI de la PR validará formato y el resto de comprobaciones.
- No se tocó código de producto en esta PR, ni dependencias, assets, ramas
  históricas ni despliegues.
