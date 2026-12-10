# Estado real del repositorio — 2026-12-09

**Entrega en curso:** PR #40 `metabolism-nutrition`, apilada sobre la PR #39
`feature/notification-system-completion`, y la PR encadenada
`feature/mission-windows-tutorial`; no se desarrolló sobre `main`.
Las secciones 1.5, 1.6 y 1.7 resumen metabolismo/alimentación, instituciones y
misiones. El resto del documento conserva el historial de auditorías previas.

**Rama auditada:** `main` (PR #23, #25, #27, #28, #29, #30, #31, #32, #33 y #34 fusionados) @
`5c16356` (2026-12-08). El PR #31 añade perfiles sociales, solicitudes
bilaterales, visitas, migración 0014 y el ciclo de vida del kernel. El PR #33
(`5fcd8ad`) añade la migración 0015, recuperación del kernel y auditoría social
transaccional. El PR #34 (`5c16356`) añade la migración 0016 y el chat
multinivel con WebSocket, moderación y reportes.
**Base:** `main` + cadena Fase A → runtime → P1 → P2 → P2.1 → economía → kernel.
**Regla:** este documento distingue lo **verificado** de lo **implementado**, lo
**parcial** y lo **documentado**. No se marca VERIFIED por compilar ni por existir
un documento.

## 1. Punto de partida y estado de `main`

- `main` histórico era **solo documentación**. El backend se construyó en la
  rama de integración y se fusionó mediante el **PR #23** (squash
  `00a8872b2e9bd43dd69ce2ccab3d53dacbd2f8f1`) y el **PR #25** (squash
  `8ec606c`, núcleo lúdico, NPC, misiones, eventos y social) y el **PR #27**
  (squash `3dde162`, motor de políticas).
- `main` contiene ahora el backend ejecutable, las migraciones `0001`–`0011`, el
  demo, los laboratorios y la documentación operativa. La rama P0 añade
  `0012_character_time_offset.sql` y `0013_policy_gate.sql`.
- El CI de `main` ejecuta la misma batería que la rama fusionada. No se declara
  producción: el hosting duradero del backend sigue pendiente.


## 1.0. Integridad del chat y preparación de la experiencia (2026-12-07)

La revisión del PR #34 encontró defectos reales en el chat que impedían usarlo
como base de una experiencia de dos jugadores. Se corrigieron en una rama
pequeña y verificable:

| Defecto | Corrección | Evidencia |
|---|---|---|
| El historial de un privado podía consultarse si se adivinaba el UUID, aunque faltara la amistad | `#assertPrivateAccess` exige amistad bilateral en cada lectura, envío y listado; una solicitud pendiente no sirve | `npm run test:game` — privado exige amistad, historial denegado tras perderla |
| `unreadCount` era `lastSeq - lastRead` y contaba mensajes propios y retirados | El cálculo se hace en SQL con `sender_id IS DISTINCT FROM` y `deleted_at IS NULL` | `npm run test:game` — contador de no leídos |
| El WebSocket aceptaba cualquier origen y no revalidaba la sesión | Exige `Origin` en `APP_ORIGIN`; revalida la sesión y cierra con `1008 session_revoked` | `npm run test:game` — origen rechazado y revocación |
| El límite de ritmo era solo por conversación y se eludía abriendo privados | Lock de asesoría por jugador + límite global `CHAT_PLAYER_RATE_LIMIT_PER_MINUTE` | `npm run test:game` — ráfaga concurrente entre dos conversaciones |
| `mute` podía crear una membresía inexistente y el aviso nacional no tenía ruta | `mute` exige miembro; nueva ruta administrativa de avisos con `sender_kind='admin'` | `npm run test:game` — mute sin membresía y aviso administrativo |
| El historial no tenía paginación hacia atrás | `beforeSeq` + `hasMore`; `afterSeq` y `beforeSeq` excluyentes | `npm run test:game` — paginación y cursores inválidos |
| La auditoría del chat era opcional | Toda mutación exige auditoría o revierte | `npm run test:game` — fallo de auditoría no confirma mensaje |

Migración `0017_chat_admin_announcements.sql`: `sender_id` nullable,
`sender_kind` y `admin_id`, con restricción de forma para avisos. Verificada
desde una base con `0001–0016` y datos, y con el checksum reutilizado:
`npm run test:migrations`.

Suite ejecutada el 2026-12-07: `npm run test:all` → **EXIT 0**. Incluye 303
pruebas de workspace, 129 pruebas de laboratorios PostgreSQL, 59 pruebas del
laboratorio de juego, migración `0016 → 0017`, E2E de navegador y demo con
reinicio. El chat WS sigue siendo de una sola instancia; el bus distribuido
sigue pendiente de escala.

## 1.1. Auditoría final de la experiencia de dos jugadores (2026-12-08)

Se revisaron de nuevo el WebSocket, la privacidad de la búsqueda y el bloqueo.
Los defectos encontrados se corrigieron y tienen regresión:

| Defecto | Corrección | Evidencia |
|---|---|---|
| El backlog de `subscribed` se ignoraba al reconectar | `useChatSocket` procesa el lote con `subscribedMessages`; `ChatApp` lo fusiona y marca leído una vez | `apps/web/src/phone/chatMessages.test.ts` + `npm run test:game` |
| Un socket abierto seguía suscrito tras un bloqueo | `ChatHub.closePair()` cierra el privado de la pareja con `1008 chat_blocked` | `npm run test:game` + E2E de dos jugadores |
| Un bloqueado podía ver `bio`/`city` o encontrar a quien lo bloqueó | La búsqueda excluye bloqueos entrantes y oculta campos si el consultante bloqueó | `npm run test:game` |
| Una respuesta vieja de `loadActive` podía pisar otra conversación | token de petición + comprobación de la conversación activa | typecheck + E2E |
| Un `401` HTTP no cerraba la sesión del teléfono | `PhoneShell` llama a `onSignOut` ante `401` | typecheck + E2E |
| Búfer temprano de WebSocket sin límite | máximo 8; exceso cierra con `1009` | `npm run test:game` |

Suite completa del 2026-12-08: `npm run test:all` → **EXIT 0**, **333**
pruebas de workspace + **180** de laboratorios, migraciones `0016 → 0017`,
E2E de tres viewports y dos jugadores, y demo. Evidencia:
`artifacts/e2e/mxfcvvst_hk92/`. El detalle está en
`docs/audit/FINAL_AUDIT_2026-12-08.md`. Rama remota publicada y PR **#38** en Draft: https://github.com/Lean031110/NEMESIS_Cuba/pull/38.


## 1.2. Autonomía NPC, rutinas y renovación visual del barrio (2026-12-09)

Auditoría de la rama `feature/notification-system-completion` sobre `main`
`38f53d2`. Se encontró y corrigió un defecto crítico: la primera versión de la
simulación NPC insertaba en `runtime_events`, lo que rompía el checkpoint de
`runtime_world` (`el checkpoint no concuerda con el log de eventos`). La versión
final usa `npc_activity_event` y `runtime_outbox`; no toca la cadena del runtime.

| Área | Estado | Evidencia |
|---|---|---|
| Motor puro de necesidades, memoria, rutinas y cooldown | IMPLEMENTED + VERIFIED | `packages/npc/src/{engine,routine,first-neighborhood}.ts`, 15 pruebas unitarias |
| Agenda persistente por mundo/NPC, zona `America/Havana`, ranuras que cruzan medianoche | IMPLEMENTED + VERIFIED | migración `0020`, `tools/npc-lab/run.mjs` |
| Percepción desde PostgreSQL y decisión determinista | IMPLEMENTED + VERIFIED | `NpcAutonomyStore`, laboratorio NPC |
| Cola durable con `FOR UPDATE SKIP LOCKED`, lease, backoff y `dead` | IMPLEMENTED + VERIFIED | 16 pruebas PostgreSQL reales |
| Cercado de leases: token único, verificación antes de tocar el NPC y finalización/fallo condicionados | IMPLEMENTED + VERIFIED | migración `0021_npc_lease_fencing.sql`; `tools/npc-lab/run.mjs` reproduce expiración con el primer worker aún ejecutando |
| Idempotencia por `(world_id, npc_id, cycle_key)` y evento de actividad | IMPLEMENTED + VERIFIED | dos workers concurrentes; sin duplicados |
| Aislamiento entre mundos y tras reinicio | IMPLEMENTED + VERIFIED | laboratorio NPC |
| Fallo entre decisión y aplicación | IMPLEMENTED + VERIFIED | `dead` con error; no éxito |
| Camino transitable sin atravesar edificios | IMPLEMENTED + VERIFIED | `findPath` + pruebas de dominio; fallo `npc_path_blocked` |
| Benchmarks 24 y 50 NPC | IMPLEMENTED + VERIFIED | ~3 ms por decisión en laboratorio; no es garantía de producción |
| API pública de NPC visibles y métricas administrativas | IMPLEMENTED + VERIFIED | `/worlds/:worldId/npcs`, `/admin/npcs/simulation` |
| Barrio Phaser renovado, HUD, selección y lista de vecinos | IMPLEMENTED + VERIFIED | E2E 360×640, 768×1024, 1280×720 |
| Economía NPC (compras, salarios, inventario) | IMPLEMENTED + VERIFIED | migración `0022`, `NpcEconomyStore`; 16 pruebas PostgreSQL NPC |
| Población nacional agregada, clima e interiores | PLANNED | documentado en `docs/world/NPC_AUTONOMY.md` |

Evidencia de la ejecución final (2026-12-09, `npm run test:all` → **EXIT 0**):
**443** pruebas Vitest de workspace, **8** del escáner de secretos, **222** de
laboratorios PostgreSQL, migraciones `0016 → 0022`, E2E de tres viewports y dos
jugadores, y demo con reinicio (22 migraciones). El E2E comprueba lista, API,
ficha, HUD y píxeles de la escena. Artefactos: `test:all` en
`artifacts/e2e/mxghb0r6_3ppn/` y E2E final en `artifacts/e2e/mxghb0r6_3ppn/`.
El HEAD y el estado de CI quedan registrados en la PR #39. La CI histórica de
`b6badeb` fue 12/12; `8002175` obtuvo 11/12 porque Chromium agotó un timeout de
12 s frente a un sondeo de 15 s (`chat-unread`). El timeout se corrigió a 25 s
en un commit local pendiente de publicar. El HEAD final no se declara verde
hasta que GitHub ejecute los checks sobre el commit publicado.

## 1.3. Auditoría final de la rama candidata (2026-12-09)

Se auditó el árbol real de `feature/notification-system-completion` sobre
`main` `38f53d2`, con la PR #38 (`516330d`) ya integrada mediante el merge
`fdffe12`. No se restauraron commits ni se reescribió historia.

| Defecto | Corrección | Regresión |
|---|---|---|
| La saciedad (`hunger`, 100 = saciado) aumentaba con el tiempo activo, dejando al personaje saciado indefinidamente | `applyPassiveDecay` resta `satietyDecayPerHour`; la siesta sigue sin desgastar y recupera 25 de energía | `packages/domain/src/life.test.ts`, `packages/game-store/tests/life.test.ts`, `tools/game-core/run.mjs` |
| La cola NPC no verificaba dueño/token al ejecutar, finalizar o marcar fallo; un worker con lease vencido podía sobrescribir el trabajo reclamado por otro | `0021_npc_lease_fencing.sql` + `#assertLease`, `#finishRun` y `#markFailure` condicionados por `lease_owner` y `lease_token`; el último intento vencido pasa a `dead` | `tools/npc-lab/run.mjs` (16 pruebas PostgreSQL, incluidas expiración con worker viejo y dead-letter) |
| El HUD mostraba «Hambre» con semántica de saciedad | Etiqueta «Saciedad» | `apps/web/src/game/GameView.tsx` |

El resto de áreas revisadas (identidad, sesiones/CSRF, movimiento, chat,
notificaciones, outbox/worker, economía, migraciones y aislamiento entre mundos)
pasaron sus suites sin un defecto reproducible adicional en esta pasada.

## 1.4. Necesidades, economía NPC e instituciones (2026-12-09)

`main` avanzó de `38f53d2` a `cf2d85c` con trece commits de documentación
(reglas visuales de mundo y vivienda, VIS-001). La rama candidata integró
`cf2d85c` con un merge que solo resolvió `docs/DECISION_LOG.md`; `main` no
contiene esta entrega.

El remoto publicado sigue en `8002175`; hay dos commits locales y un merge de
`main` `cf2d85c` sin publicar porque la credencial disponible no tiene
`Contents: write`.

| Área | Estado | Evidencia |
|---|---|---|
| Decaimiento de necesidades NPC | IMPLEMENTED + VERIFIED | `packages/npc/src/needs.ts`; 6 pruebas unitarias; el laboratorio verifica persistencia de `needs_updated_at_ms` y que la saciedad no crece |
| Cartera NPC y estipendio inicial | IMPLEMENTED + VERIFIED | migración `0022`; `NpcEconomyStore.ensureNpc`; asiento `npc.stipend` contra tesorería |
| Salario diario idempotente | IMPLEMENTED + VERIFIED | `npc_economy_profile.last_wage_day` + lock `FOR UPDATE`; dos llamadas al mismo día pagan una vez |
| Compra de provisiones por ciclo | IMPLEMENTED + VERIFIED | `npc_purchase` + asiento `npc.provision_buy`; lock de cartera antes de decidir; asiento suma 0 |
| Instituciones y membresías | IMPLEMENTED + VERIFIED | `institution` / `institution_member`; siete instituciones sembradas; API autenticada con aislamiento por mundo |
| Aislamiento económico | IMPLEMENTED + VERIFIED | el laboratorio compara carteras de jugador e inventario antes/después de simular |

La migración `0022` es aditiva: no edita `0020` ni `0021`. Se probó desde una
base con `0001–0016`, datos de chat y un NPC/provisión creados antes de `0022`;
la actualización conservó el NPC, retroalimentó `needs_updated_at_ms` y convirtió
el precio por defecto de `pan` a 1200. El checksum del historial se reutilizó.

## 1.5. Metabolismo, alimentación y trabajador (2026-12-09)

Rama apilada sobre `feature/notification-system-completion` (PR #39), que a su
vez parte de `main` `38f53d2`. No se mezcló con las correcciones de
notificaciones ni con la autonomía NPC.

| Área | Estado | Evidencia |
|---|---|---|
| Dominio puro de energía, saciedad y siesta | IMPLEMENTED + VERIFIED | `packages/domain/src/life.ts`, 19 pruebas |
| Tasas configurables y acotadas (3/h, 4/h, máx. 20/h) | IMPLEMENTED + VERIFIED | límites 0–100 y pruebas de determinismo |
| Autoridad temporal del servidor y reloj del mundo | IMPLEMENTED + VERIFIED | `characterWorldTimeAt`; el cliente no envía su reloj |
| Migración aditiva `0023` (`game_food_effect`, `game_food_consumption`, índice) | IMPLEMENTED + VERIFIED | `npm run test:migrations` 0016 → 0025 |
| Migración aditiva `0024` (catálogo alimenticio base) | IMPLEMENTED + VERIFIED | `test_only=false` para pan, arroz, frijol y aceite |
| Consumo atómico con inventario real y auditoría | IMPLEMENTED + VERIFIED | transacción única; rollback probado |
| Idempotencia por `Idempotency-Key` | IMPLEMENTED + VERIFIED | dos peticiones iguales → un solo descuento |
| API autenticada con CSRF, origen y aislamiento | IMPLEMENTED + VERIFIED | `/players/me/{life,inventory,eat,rest}` |
| Trabajador por lotes con `FOR UPDATE SKIP LOCKED` y pool separado | IMPLEMENTED + VERIFIED | dos workers competidores; reinicio; desconectados |
| Métricas de lote (`scanned`, `processed`, `skipped`, `errors`, `lagMs`) | IMPLEMENTED + VERIFIED | evento `metabolism.batch` |
| Teléfono (Inicio/Inventario) y HUD del barrio | IMPLEMENTED + VERIFIED | E2E 360×640, 768×1024, 1280×720 |
| Reintento tras fallo de red con la misma clave | IMPLEMENTED + VERIFIED | `InventoryApp.test.tsx`; el segundo intento reutiliza la clave |
| Benchmark 100/1.000/10.000 personajes | MEASURED | 10.000 en 6,1 s, 4,01 consultas/personaje; no es prueba de usuarios concurrentes |
| Catálogo alimenticio base (pan, arroz, frijol, aceite) | IMPLEMENTED + VERIFIED | `0024`; valores de diseño, no nutrición clínica |
| Nutrición real, recetas y enfermedades | PLANNED | ampliar productos exige versión nueva de la regla económica |

Resultados reales (2026-12-09): `test:game` **79 PASS / 0 FAIL**,
`test:migrations` **0016 → 0026**, `test:tools` **8 PASS**, `test:pg-p1` 19,
`test:pg-p2` 18, `test:auth` 16, `test:notifications` 26, `test:npc` 16,
`test:ledger` 17, `test:economy-core` 46, `test:institutions` 35, E2E de tres
viewports y dos jugadores **E2E OK**, y benchmark 100/1.000/10.000.
Detalle de tasas, contrato y rendimiento en `docs/metabolism/README.md` y
`docs/api/METABOLISM_OPENAPI.yaml`.

## 1.6. Instituciones y membresías (2026-12-09)

Misma rama apilada `feature/metabolism-nutrition` (PR #40). No altera las
correcciones de notificaciones, la autonomía NPC ni el metabolismo.

| Área | Estado | Evidencia |
|---|---|---|
| Migración aditiva `0025` (`player_institution`, `player_institution_membership`, `player_institution_invitation`) | IMPLEMENTED + VERIFIED | `npm run test:migrations` 0016 → 0025 |
| Catálogo cerrado de 4 tipos y roles con rango/permisos | IMPLEMENTED + VERIFIED | `packages/domain/src/institution.ts`, 14 pruebas |
| Fundación, edición, archivo y límites (10 por personaje, 200 por institución) | IMPLEMENTED + VERIFIED | `test:institutions` 35 PASS |
| Invitaciones con vencimiento y una sola pendiente | IMPLEMENTED + VERIFIED | índice parcial y pruebas de vencimiento |
| Idempotencia de creación e invitación | IMPLEMENTED + VERIFIED | misma clave → mismo recurso; otra clave/contenido → 409 |
| Aceptar dos veces no duplica la membresía | IMPLEMENTED + VERIFIED | `replayed: true` y una sola fila activa |
| Rangos: nadie actúa sobre igual o superior; fundador inmutable | IMPLEMENTED + VERIFIED | pruebas de `owner_immutable`, `forbidden` |
| Transacciones, `FOR UPDATE` y auditoría en la misma operación | IMPLEMENTED + VERIFIED | rollback y `game_audit_log` |
| Aislamiento entre mundos y personas | IMPLEMENTED + VERIFIED | 404 entre mundos, 403 sin membresía |
| API autenticada con CSRF, origen y `Idempotency-Key` | IMPLEMENTED + VERIFIED | 11 pruebas de `services/api` |
| Teléfono (Mías, Directorio, Invitaciones) | IMPLEMENTED + VERIFIED | 4 pruebas web + E2E 3 viewports |
| Aplicación a hospitales, empresas y gobierno | PLANNED | esta entrega solo crea la fundación |
| Nómina, producción, tratamientos, cargos y tesorería institucional | PLANNED | fuera del alcance |
| Prueba de carga de directorio/padrón | PENDING | no se afirma escala |

Resultados reales (2026-12-09): `test:institutions` **35 PASS / 0 FAIL**,
`test:migrations` **0016 → 0026**, `npm test` **489 PASS** en workspaces,
`npm run test:e2e` **E2E OK** con el paso `instituciones` en 360×640, 768×1024
y 1280×720. Detalle en `docs/institutions/README.md` y contrato en
`docs/api/INSTITUTIONS_OPENAPI.yaml`. Las tablas de jugador usan prefijo
`player_` para no colisionar con `institution`/`institution_member` de NPC.

## 1.7. Misiones: ventanas, catálogo tutorial y comida real (2026-12-09)

Rama `feature/mission-windows-tutorial`, apilada sobre el HEAD corregido de la
PR #40 (`feature/metabolism-nutrition`). No se mezcló con notificaciones,
autonomía NPC ni metabolismo.

| Área | Estado | Evidencia |
|---|---|---|
| Migración aditiva `0026` (`starts_at_ms`, `expires_at_ms`, checks e índice) | IMPLEMENTED + VERIFIED | `test:migrations` 0016 → 0026 |
| Dominio puro de ventanas (`scheduled`/`available`/`expired`) | IMPLEMENTED + VERIFIED | 5 pruebas de `mission.test.ts` |
| Reclamo fuera de ventana bloqueado con 409 | IMPLEMENTED + VERIFIED | game lab y API |
| Reclamo ya pagado reproducible tras caducar | IMPLEMENTED + VERIFIED | mismo `journalId`, `replayed: true` |
| Condición `food_consumption_count` sobre consumos `committed` | IMPLEMENTED + VERIFIED | game lab con `game.eat` real |
| Catálogo tutorial idempotente (4 misiones, 0 CUP) | IMPLEMENTED + VERIFIED | doble siembra sin cambio de `version` |
| Pantalla de misiones con caducidad y programación | IMPLEMENTED + VERIFIED | 3 pruebas web |
| Recompensas del catálogo tutorial | INTENCIONALMENTE EN CERO | no crear fuente de CUP sin presupuesto |
| Eventos de mundo, encuestas, elecciones y ranking | PLANNED | fuera de alcance |
| Misiones encadenadas y requisitos previos | PLANNED | fuera de alcance |

Resultados reales de la rama: `test:game` **85 PASS / 0 FAIL**,
`test:migrations` **0016 → 0026**, `@nemesis/api` **110 PASS**,
`@nemesis/domain` **60 PASS**, `@nemesis/web` **110 PASS**. Detalle en
`docs/missions/README.md` y contrato en `docs/api/MISSIONS_OPENAPI.yaml`.

## 2. Evidencia ejecutada en esta rama

| Comprobación | Comando | Resultado |
|---|---|---|
| Build de todos los workspaces | `npm run build` | PASS |
| Lint | `npm run lint` | PASS |
| Formato de archivos cambiados | `prettier --check` | PASS |
| Pruebas de workspace | `npm test` | **489/489 PASS** |
| Escáner de secretos | `npm run test:tools` | **8/8 PASS** |
| Laboratorio P1 | `npm run test:pg-p1` | **19/19 PASS** |
| Laboratorio P2 | `npm run test:pg-p2` | **18/18 PASS** |
| Laboratorio de identidad | `npm run test:auth` | **16/16 PASS** |
| Laboratorio de notificaciones | `npm run test:notifications` | **26/26 PASS** |
| Laboratorio NPC (incluye fencing, necesidades, economía e instituciones) | `npm run test:npc` | **16/16 PASS** |
| Ledger hardening (0006) | `npm run test:ledger` | **17/17 PASS** |
| Núcleo lúdico + NPC + misiones + eventos + social + perfiles + visitas + chat + políticas + gate + vida (0007–0017) | `npm run test:game` | **85/85 PASS** |
| Instituciones de jugador | `npm run test:institutions` | **35/35 PASS** |
| Economía PostgreSQL real | `npm run test:economy-core` | **46/46 PASS** (PG 17.12) |
| Migraciones desde vacío y upgrade | `npm run test:migrations` | **0016 → 0026 PASS**, actualización desde 0021 con datos NPC preservados |
| E2E navegador | `npm run test:e2e` | **PASS** (3 viewports + dos jugadores) |
| Demo backend | `npm run demo` | **PASS** (flujo vertical + reinicio, 26 migraciones) |
| Suite completa | `npm run test:all` | **EXIT 0** |
| Auditoría de producción | `npm audit --omit=dev --audit-level=high` | **0 vulnerabilidades** |
| Escaneo de secretos | `node tools/security/scan-secrets.mjs --root .` | **sin secretos en el árbol actual** |

**Total de pruebas de workspace + laboratorios: 777** (499 Vitest + 278
PostgreSQL), más 8 del escáner de secretos. El E2E y la demo se ejecutan aparte
y también terminaron en 0. La verificación de esta entrega incluyó build,
lint, formato, 499 pruebas de workspace, 8 del escáner, laboratorios
P1/P2/auth/notificaciones/NPC/ledger/economía/juego/instituciones, migraciones
`0016 → 0026`, E2E de tres viewports y benchmark 100/1.000/10.000. Artefactos
E2E: `artifacts/e2e/mxgp3vtm_bpkl/`.


## 2.1. Continuación P0 (rama `feature/p0-rewards-clock-integrity`)

Esta rama corrige defectos reales reportados por el propietario y añade la
primera aplicación de políticas al camino económico:

| ID | Defecto real | Corrección | Evidencia |
|---|---|---|---|
| P0-08 | El servidor construía `GameStore` sin puerto de recompensas: reclamar una misión no podía pagar | `services/api/src/wiring.ts` crea el store con `rewards: economy`; sin puerto, el reclamo se rechaza | `npm run test:game` (misión pagada, 20 reclamos concurrentes, recuperación tras caída) |
| P0-09 | La siesta podía volver a contar el intervalo de 30 s tras completarse o tras reiniciar | `time_offset_ms` + `siesta_world_start_ms`; el offset se acumula y no se recalcula | `npm run test:game` (persistencia, 29 999/30 000/31 000 ms, lecturas concurrentes) |
| P0-10 | Un reclamo pagado pero no confirmado podía quedar sin recuperación | intención pendiente + recuperación `caida-tras-pago` | `npm run test:game` |
| P0-11 | El servicio social aceptaba identificadores inexistentes y el bloqueo no tenía efecto | valida personaje real del mismo mundo, límite de 500 relaciones, bloqueo bidireccional que elimina amistad/vecindad | `npm run test:game` y `services/api/src/social.test.ts` |
| P0-12 | Las políticas no se aplicaban a operaciones económicas y no había traza durable | `PolicyGate` dentro de la transacción; `game_policy_decision`; `effective_to`; bloqueo de versión concurrente | `npm run test:game` (deny real, allow real, traza con actor) |
| P0-13 | La imagen Docker no copiaba los manifiestos de los workspaces nuevos | Dockerfile con los 13 manifiestos, `npm prune --omit=dev`, usuario no root | `docker build` + `docker compose up` verificados |
| P0-14 | Faltaban `/health/live` y `/health/ready` | alias estables sobre los mismos handlers de liveness/readiness | `services/api/src/app.test.ts` + curl en Compose |

**Estado:** integrado en `main` mediante el PR #28 (squash `022c0aa`) con
CI completo en verde (12 checks, incluidos PG17/PG18, Docker/Compose y E2E).
El PR #29 añade la prueba de gate en mercado estatal y refuerza el margen del
test de heartbeat; también pasó CI completo.

## 3. Correcciones P0 de esta sesión

| ID | Problema | Corrección | Evidencia |
|---|---|---|---|
| P0-01 | Un `INSERT` directo en asientos podía dejar saldo y libro inconsistentes | triggers diferidos `economy_account_balance_must_match` y `economy_posting_reconcile_account` | `test:ledger` 17/17 |
| P0-02 | Lecturas podían inicializar la economía | marca atómica `economy_world_bootstrap`; lecturas devuelven `world_not_bootstrapped` | ledger + demo |
| P0-03 | API y worker podían usar reglas distintas | `resolveEconomyRuleSet` + checksum guardado en bootstrap | `rulePolicy.test.ts` 6/6, env tests |
| P0-04 | CADECA no usaba presión real de mercado | `getMarketPressureBp` desde observaciones; payload de ciclo | `economy.test.ts` |
| P0-05 | El worker no programaba los ciclos al arrancar | `scheduleEconomyCycleJobs` antes del bucle; ventana actual + siguiente | `services/worker/src/economy.test.ts` 3/3 |
| P0-06 | Faltaban pruebas de regresión | 17 ledger + 6 política + 3 scheduler + 5 dinero + 4 env | `test:all` |
| P0-07 | `process.exit()` en un laboratorio dejaba vivo el PostgreSQL embebido y hacía fallar al siguiente laboratorio | gancho `exit` síncrono en `startPostgres` que detiene el cluster y borra el directorio | `test:all` completo + 0 procesos huérfanos |

## 4. Correcciones P1

- P1-04: una cartera ausente ya no se interpreta como saldo 0; lanza
  `account_not_found` (corrupción explícita).
- P1-01: comisiones, impuestos, bandas y variaciones usan `mulBp`/`ratioBp` con
  `BigInt`; no hay punto flotante para dinero.
- P1-05: `TEST_ONLY` aceptado en development/test, explícito en staging y
  prohibido en producción.
- P1-07: reposición acotada por `restockUnits`, stock de referencia y
  presupuesto real.
- P1-08: ciclos del worker persistentes y deduplicados.

## 5. Matriz de capacidades

| Dominio | Estado | Evidencia / límite |
|---|---|---|
| Identidad, registro, login, sesiones | VERIFIED | Argon2id, sesiones opacas, CSRF, revocación, rate limit; 16/16 auth lab |
| Jugador y personaje | VERIFIED (alcance P2) | Un personaje activo por cuenta; `player_id` derivado de la sesión |
| Movimiento autoritativo | VERIFIED | `If-Match` + `Idempotency-Key` + secuencia; 18/18 P2 |
| Mundo | PARCIAL | Zona de prueba, posiciones y reloj; no hay mapa nacional |
| Reloj del mundo | VERIFIED | Epoch, tick, pausa/reanudación persistida y vista por personaje; 12 game lab |
| Siesta de 30 s | VERIFIED | Persistida, API `rest`, sin desgaste ni avance de reloj; recuperación única |
| Metabolismo | VERIFIED | Energía/saciedad persistidas, desgaste, alimentación transaccional, idempotencia y tick por lotes; faltan nutrición clínica, enfermedades y tratamientos |
| Economía y ledger | VERIFIED | Doble partida, inmutabilidad, idempotencia, concurrencia, reconciliación; 46 + 17 |
| CUP / NEM / CADECA | VERIFIED (regla vigente) | CADECA NEM→CUP-R, banda, spread, tope, tasa histórica |
| Mercado estatal y Revolico | VERIFIED | Precios, impuestos, comisión, escrow, anti-manipulación |
| Vivienda | VERIFIED (lógica) | Compra/venta con impuesto exactamente una vez y escrow |
| Empresas y producción | NO IMPLEMENTADO | Solo simulación de laboratorio |
| Gobierno | PARCIAL | Instituciones, tesorería, impuestos; no hay presupuesto ejecutado ni políticas completas |
| Motor de reglas | PARCIAL | `economy-v0` versionada y motor genérico de políticas con versiones y traza; falta aplicarlo en los flujos |
| NPC AI | PARCIAL | Motor determinista, rutinas, cola, necesidades, economía e instituciones; faltan simulación agregada y producción NPC |
| IA de gobierno | NO IMPLEMENTADO | Sin propuestas, aprobación ni ejecución auditada |
| Misiones | FUNCIONAL | Condición, progreso, ventanas de disponibilidad, catálogo tutorial y reclamo idempotente; faltan eventos de mundo, encuestas, elecciones y ranking |
| Eventos | PARCIAL | Lectura autenticada del log durable `runtime_events`; falta emisión de eventos de dominio |
| Social | FUNCIONAL | Perfiles con privacidad por campo (provincia independiente) y versión optimista, solicitudes bilaterales, amistad atómica, bloqueo que cancela pendientes, visitas, auditoría transaccional y administración; faltan feed y grupos |
| Chat | FUNCIONAL | Privado 1:1, canal nacional de solo lectura, canales `test_only`, idempotencia, cursor, bloqueo, mute, reportes, moderación auditada y WebSocket; falta bus multi-instancia |
| Auditoría y administración | PARCIAL | `game_audit_log`, `ADMIN_TOKEN` deny-by-default y economía admin; falta detección de anomalías |
| Kernel | FUNCIONAL | Registro, buses, orquestador, ciclo de vida con reintentos/recuperación, tipos crítico/opcional/declarativo, concurrencia start/stop, health y laboratorio causal; el servidor arranca y detiene módulos reales |
| API | PARCIAL | Auth, movimiento, economía, vida, alimentación, NPC, misiones, eventos, social, chat e instituciones; falta producción |
| Base de datos | VERIFIED (0001–0026) | Desde vacío, upgrade, reejecución, checksum y rollback; 17/17 en `/health/ready` |
| Cloudflare | ASSETS/GATEWAY + BACKEND TEMPORAL | `https://nemesis-cuba-edge.lean031110-lba.workers.dev`; `/` 200; `/api/health` 200 contra la API de esta sesión |
| Neon | PROVISIONADO Y VERIFICADO | Proyecto `crimson-mode-01412023`, PostgreSQL 17.12; migraciones aplicadas hasta 0006; faltan 0007–0011 |
| Frontend | FUNCIONAL (experiencia web) | Teléfono React 19 con inicio, gente, chat, mundo, economía, inventario, misiones y perfil; dos jugadores, verificación local, WebSocket y E2E Chromium; no es el juego visual final |

## 6. Qué está terminado y qué no

**Terminado y verificado**
- Identidad → sesión → personaje → movimiento autoritativo.
- Ledger de doble partida con inmutabilidad, idempotencia, concurrencia y
  reconciliación, reforzado por la migración 0006.
- CADECA, mercado estatal, Revolico, impuestos, tesorería y vivienda.
- Reloj, vida, siesta de 30 s, inventario, alimentación transaccional y auditoría general.
- NPC persistido: estado, decisión registrada y acciones validadas.
- Misiones con progreso verificado, ventanas de disponibilidad, catálogo tutorial, reclamo idempotente y recompensa contabilizada.
- Relaciones sociales unidireccionales, idempotentes y auditadas.
- Políticas versionadas, activables y evaluables con traza explicable.
- Migraciones 0001–0026 reproducibles.
- Kernel como paquete con contratos y pruebas.
- Worker con ciclos persistentes, metabolismo por lotes y demo vertical reproducible.

**Parcial**
- Mundo: sin mapa nacional ni localizaciones completas.
- Metabolismo: sin nutrición clínica, enfermedades, hospitales ni recetas.
- Gobierno/reglas: base económica, no motor de políticas.
- Auditoría: administrativa, no general.
- NPC: persistencia, API, percepción y rutinas listas; falta simulación agregada de NPC lejanos y producción.
- API: falta contrato de producción.
- Frontend: experiencia web jugable para dos personas; falta el mundo visual
  definitivo, mapas, arte, animaciones y editor de personaje.
- Eventos: lectura lista; falta emisión de eventos de dominio.
- Social: perfiles, búsqueda de personas, solicitudes, amistad, visitas y chat listos; faltan feed, grupos, fiestas y juegos.
- Cloudflare: assets y gateway desplegados; backend sin hosting duradero.

**No implementado**
- IA de gobierno.
- Producción, reputación y juegos sociales.
- Producción/empresas/nómina.
- Frontend visual del juego.

## 7. Bloqueos reales

1. **Cloudflare:** Worker desplegado y enlazado a la API de esta sesión; falta
   hosting duradero del backend para un staging permanente.
2. **Neon:** proyecto `crimson-mode-01412023` verificado; faltan backups
   comprobados y promoción a producción.
3. **Alcance restante:** emisión de eventos de dominio, reputación/visitas,
   producción, nutrición clínica y aplicación automática de políticas.

## 8. Siguiente orden de trabajo

1. Eventos del mundo, expiraciones y catálogo de misiones.
2. Servicio social con validación de servidor.
3. Producción/empresas/nómina sobre el ledger.
4. Nutrición, enfermedades y hospitales sobre el metabolismo actual.
5. Aplicar las migraciones pendientes en Neon y verificar `/ready`.
6. Cloudflare/Neon: hosting duradero y promoción a producción.

## 2.2. Continuación 2026-12-08 — experiencia de dos jugadores

**Rama:** `feature/two-player-phone-experience`, base `main` @ `38f53d2`
(PR #36). **No fusionada**; no se abrió PR desde esta sesión.

La entrega inicial `f0115c0` conectó el teléfono React 19 con Phaser 4, la API
Fastify, PostgreSQL y el WebSocket. La revisión de dos contextos reales encontró
defectos de integración que se corrigieron en esta continuación:

| Defecto | Corrección | Evidencia |
|---|---|---|
| Solicitud de amistad sin mensaje devolvía 400 | `message` opcional; solo se valida si viene | `social-network.test.ts` + E2E |
| El primer `subscribe` del WebSocket se perdía si llegaba antes de autenticar | búfer de mensajes tempranos en `services/api/src/chat.ts` | E2E dos jugadores |
| La amistad aceptada no aparecía hasta recargar | recarga de `SocialApp` al cambiar de pestaña y cada 15 s | E2E |
| La búsqueda seguía ofreciendo “Agregar” tras enviar | se refresca la búsqueda tras la acción | E2E |
| B seguía viendo el privado tras el bloqueo de A | sondeo de conversaciones y descarte de la activa no autorizada | E2E |
| El badge de no leídos no bajaba al leer | recarga de conversaciones tras `markRead` y sondeo de 5 s | E2E |
| Phaser se destruía al cambiar de app | `WorldApp` permanece montado; escena oculta e input pausado | E2E: un canvas, mismo motor, sin POST oculto |
| Chat sin recuperación si el WebSocket no estaba `live` | fallback HTTP por `afterSeq`, visibilidad y evento `online` | E2E |
| Buzón de captura disponible en staging | `testMailboxEnabled()` exige `development`/`test` | `auth.test.ts` |
| Búsqueda sin límite de ritmo | 30/minuto por jugador, `429 rate_limited` | `social-network.test.ts` + E2E |

**Pruebas ejecutadas:** build, typecheck, lint, formato, **333/333** workspace,
**180/180** laboratorios PostgreSQL, migraciones `0016 → 0017`, demo con
reinicio y E2E Chromium en 360×640, 768×1024, 1280×720 y dos jugadores.
**E2E:** PASS; evidencia en `artifacts/e2e/mxfcvvst_hk92/`.

**Límites:** el hub WebSocket es de una instancia; el límite de búsqueda es en
memoria por proceso; el mapa sigue siendo `TEST_ONLY`; no hay despliegue de
producción. El detalle está en
`docs/status/85_TWO_PLAYER_EXPERIENCE_CLOSURE.md`.
