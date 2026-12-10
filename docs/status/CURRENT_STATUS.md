# Estado actual de NÉMESIS CUBA

**Fecha de corte:** 2026-12-09.
**Rama de trabajo:** `feature/mission-windows-tutorial`, apilada sobre
`feature/metabolism-nutrition` (PR #40), que a su vez se apoya en
`feature/notification-system-completion` (PR #39). Integra la experiencia de
dos jugadores de la PR #38, las correcciones de notificaciones NC-022, la
autonomía NPC del primer barrio, el metabolismo con alimentación real, la
fundación de instituciones de jugadores y las ventanas/catálogo tutorial de
misiones. Ninguna de esas ramas está fusionada en `main`.
**Fuente de verdad:** código + pruebas ejecutadas; este documento resume, no sustituye
`docs/audit/REPOSITORY_STATUS.md`.

## 0.5. Metabolismo, alimentación y trabajador (2026-12-09)

- Migración aditiva `0023_metabolism_food.sql`: `game_food_effect` (efecto
  alimenticio por producto), `game_food_consumption` (recibo idempotente y
  auditable) e índice `game_character_life_due_idx`. La migración
  `0024_food_catalog_base.sql` convierte en catálogo base documentado los cuatro
  alimentos existentes (pan, arroz, frijol, aceite). No altera
  `economy_state_product` ni migraciones históricas.
- Dominio puro en `packages/domain/src/life.ts`: energía 3/h y saciedad 4/h
  (100 = saciado), límites 0–100, tasas acotadas (máx. 20/h), siesta de 30 s
  con +25 de energía y `advanceLife` determinista.
- `LifeStore` en `packages/game-store/src/life.ts`: avance con el reloj del
  servidor/mundo, consumo atómico con `FOR UPDATE`, inventario real, clave de
  idempotencia y recibo reutilizable; `InventoryStore` en `inventory.ts`.
- API autenticada: `GET /players/me/life`, `GET /players/me/inventory`,
  `POST /players/me/eat` (CSRF, origen, `Idempotency-Key`, sin `characterId`
  ni cantidades del cliente) y `POST /players/me/rest`. Contrato en
  `docs/api/METABOLISM_OPENAPI.yaml`.
- Trabajador por lotes con pool separado (2 conexiones), `FOR UPDATE SKIP
  LOCKED`, `last_applied_ms` como punto de control y métricas
  `metabolism.batch`. Procesa personajes desconectados y recupera el tiempo de
  una interrupción sin duplicar.
- Teléfono: app Inventario con efecto por alimento y consumo; Inicio y HUD del
  barrio con energía/saciedad y estados bajos. Un reintento tras un fallo de
  red reutiliza la misma clave de idempotencia. E2E en 360×640, 768×1024 y
  1280×720.
- Evidencia: 19 pruebas de dominio, 85 pruebas PostgreSQL en
  `tools/game-core/run.mjs`, pruebas de API y web, E2E de tres viewports y
  `npm run bench:metabolism` (100/1.000/10.000 personajes; 6,1 s para 10.000
  registros desconectados en el contenedor). Detalle y limitaciones:
  `docs/metabolism/README.md`.

## 0.6. Instituciones y membresías (2026-12-09)

- Migración aditiva `0025_player_institutions.sql`: `player_institution`,
  `player_institution_membership` y `player_institution_invitation`. No altera
  tablas, columnas ni datos existentes. Índice parcial para una sola invitación
  pendiente por institución/persona y claves únicas de idempotencia. Los nombres
  `institution`/`institution_member` quedan reservados para las instituciones
  NPC de la migración `0022`.
- Dominio puro en `packages/domain/src/institution.ts`: catálogo cerrado de
  cuatro tipos (hospital, empresa, gobierno, comunidad), roles con rango y
  permisos, nombre 3–60, descripción 1–280, límite de 10 instituciones por
  personaje, 200 miembros por institución e invitaciones de 7 días.
- `InstitutionStore` en `packages/game-store/src/institution.ts`: creación,
  directorio, detalle, edición, invitaciones, aceptación/rechazo, cambio de rol,
  remoción, salida y archivo. Cada mutación es una transacción PostgreSQL con
  bloqueo `FOR UPDATE`, verificación de rango y auditoría en la misma
  transacción. Idempotencia en creación e invitación; aceptar dos veces no
  duplica la membresía.
- API autenticada en `services/api/src/institutions.ts`: 13 rutas bajo
  `/worlds/:worldId/...`, CSRF y origen existentes, personaje derivado del
  principal, aislamiento por mundo, validación estricta del cuerpo y
  `Idempotency-Key` en creación e invitación. Contrato en
  `docs/api/INSTITUTIONS_OPENAPI.yaml`.
- Teléfono: app Instituciones con pestañas Mías, Directorio e Invitaciones,
  fundación, padrón, invitación, cambio de rol, remoción, salida y archivo.
  Integrada al teléfono existente; sin un segundo teléfono ni cambios a Phaser.
- Evidencia: 14 pruebas de dominio, 11 de API, 4 de web, 35 del laboratorio
  PostgreSQL (`npm run test:institutions`), migraciones 0016 → 0025 y E2E en
  360×640, 768×1024 y 1280×720. Detalle, límites y rendimiento:
  `docs/institutions/README.md`.
- Pendiente: aplicar las instituciones a tratamientos hospitalarios, nómina,
  producción, cargos públicos y tesorería institucional; empleo de NPC; prueba
  de carga específica de directorio/padrón. No hay despliegue ni fusión.

## 0.7. Entrega de identidad privada (2026-12-09)

- `GET/PUT /auth/account/private`: el dueño de la sesión consulta y actualiza
  nombre completo y teléfono opcionales. El correo solo se muestra en esa
  vista privada; `GET /auth/session` no incluye `fullName` ni `phone`.
- Validación de servidor: nombre de 2–120 letras con espacios normalizados;
  teléfono de 7–32 caracteres; cuerpo con campos desconocidos rechazado.
- `PUT` exige CSRF, origen permitido y límite de 20 cambios por cuenta/hora.
- El perfil del teléfono separa la identidad pública de la privada y ya no
  muestra el correo en la cabecera pública.
- Corregida la carrera de la bandeja: si la primera carga llega vacía porque el
  worker aún no confirmó el evento, se reintenta una vez a los 1,5 s sin reducir
  el intervalo normal de sondeo.
- Evidencia: 9 pruebas de `services/api/src/auth.test.ts`, typecheck completo,
  build web y E2E con el paso `identidad-privada` (360×640, 768×1024,
  1280×720). Contrato: `docs/api/IDENTITY_PRIVATE_OPENAPI.yaml`.

## 0.8. Entrega de notificaciones (2026-12-08)

- Centro de notificaciones persistente NC-022 implementado en
  `db/migrations/0018_notifications.sql`,
  `0019_notification_retention_and_chat_mute.sql` y `packages/notifications`.
- API Fastify con bandeja, contador, sincronización, lectura, archivo y
  preferencias; contrato en `docs/api/NOTIFICATIONS_OPENAPI.yaml`.
- Worker durable con lease, backoff, dead-letter, reintento administrativo y
  purga de 24 h. Se corrigió el temporizador de apagado que mataba el proceso a
  los pocos segundos.
- Teléfono con campana, badge, bandeja, detalle, filtros, preferencias y
  estados de carga/error/desconexión en 360×640, 768×1024 y 1280×720.
- Evidencia: pruebas de workspace, 26 pruebas de laboratorio PostgreSQL
  (`npm run test:notifications`) y E2E de navegador con dos jugadores reales y
  tres viewports (`npm run test:e2e`). El E2E de dos jugadores verifica el aviso
  persistente de un mensaje de chat, su origen, el aislamiento del emisor y la
  persistencia tras reiniciar la API.
- Primer barrio jugable: geometría autoritativa, siete lugares y escena Phaser
  (`docs/world/FIRST_NEIGHBORHOOD.md`). Es contenido ficticio `TEST_ONLY`.
- Estado detallado y limitaciones: `docs/notifications/README.md`.

## 0.9. Autonomía NPC y renovación del barrio (2026-12-09)

- Migración `0020_npc_autonomy.sql`: agenda, percepción y cola durable
  `npc_simulation_run`; el evento NPC se guarda en `npc_activity_event` y no
  contamina la cadena de checkpoints de `runtime_events`.
- Migración aditiva `0021_npc_lease_fencing.sql`: token único por reclamación y
  cercado de ejecución, finalización y registro de fallos. Un worker con lease
  vencido no puede confirmar ni sobrescribir el trabajo que otro ya reclamó.
- Rutinas por franjas en `America/Havana`, necesidades, decisión pura y
  pathfinding validado por el servidor. Dos workers compiten con lease sin
  duplicar ni pisar ciclos; los fallos van a dead-letter y se reintentan con
  backoff. Un lease vencido en el último intento pasa a `dead`, no queda
  eternamente en `failed`.
- API: lista pública sin estado interno, ficha pública individual y métricas
  administrativas de la cola. La simulación no mueve saldos, ledger ni
  inventario económico.
- Escena Phaser renovada: HUD legible, edificios, NPC con nombre y actividad
  visible, selección y lista de vecinos. La etiqueta muestra la acción real
  (`Comiendo`, `Descansando`, `Yendo a …`), no la ranura horaria.
- Teléfono: corregida la carrera que cerraba un privado recién creado al
  llegar una lista anterior.
- Evidencia: `npm run test:npc` (16 pruebas PostgreSQL, incluidas dos de
  cercado de leases), benchmark 24/50 NPC y E2E `npc-autonomia` en 360×640,
  768×1024 y 1280×720.
- Guía: `docs/world/NPC_AUTONOMY.md`.

## 0.10. Auditoría final y correcciones (2026-12-09)

Auditoría directa del árbol, no de informes previos. Se encontraron y
corrigieron dos defectos funcionales y una inconsistencia de etiqueta:

| Defecto | Corrección | Evidencia |
|---|---|---|
| `applyPassiveDecay()` sumaba hambre aunque el contrato define 100 = saciado; un personaje podía quedar saciado indefinidamente | La saciedad ahora decrece de forma proporcional y determinista con el tiempo activo (`satietyDecayPerHour`), limitada a 0–100. La siesta sigue sin consumir vida y mantiene la recuperación de 25 puntos | `packages/domain/src/life.test.ts` y `packages/game-store/tests/life.test.ts` incluyen regresiones que fallan con la lógica anterior; `npm run test:game` verifica la persistencia |
| La cola NPC reclamaba con `FOR UPDATE SKIP LOCKED` pero ejecución y finalización no comprobaban propietario ni token; un worker viejo podía confirmar o sobrescribir el trabajo recuperado por otro | Migración `0021`: `lease_token` por reclamación. La transacción de ejecución bloquea y verifica el run; finalización y fallo exigen dueño y token. El lease vencido se recupera y, en el último intento, pasa a `dead` | `npm run test:npc` — prueba real de expiración mientras el primer worker sigue ejecutando; el worker viejo queda `fenced` y el NPC no cambia |
| El HUD etiquetaba como «Hambre» un valor donde 100 significa saciedad completa | Etiqueta «Saciedad» en `GameView`; contrato de frontend actualizado | `apps/web/src/game/GameView.tsx`, `docs/architecture/FRONTEND_CONTRACT.md` |

No se reescribieron módulos que ya funcionaban. Las áreas de identidad,
sesiones/CSRF, movimiento, chat, notificaciones, outbox/worker, economía,
migraciones y aislamiento entre mundos se revisaron y se validaron con sus
suites; no apareció un defecto reproducible adicional en esta pasada.

## 0.11. Necesidades, economía NPC e instituciones (2026-12-09)

- Migración aditiva `0022_npc_needs_economy_institutions.sql`: reloj de
  necesidades por NPC (`needs_updated_at_ms`), cartera económica NPC,
  `npc_economy_profile`, `npc_purchase`, `institution` e `institution_member`.
  No edita migraciones históricas.
- `packages/npc/src/needs.ts`: decaimiento puro y determinista. La satisfacción
  (100 = cubierta) baja con el tiempo activo; nunca sube por el mero paso del
  tiempo y queda acotada a 0–100. `NpcAutonomyStore` persiste el reloj y aplica
  el decaimiento en la misma transacción que la acción, sin reiniciar desde
  epoch tras un reinicio.
- `packages/game-store/src/npc-economy.ts`: salario diario idempotente por
  NPC/día, estipendio inicial `TEST_ONLY`, compra de provisiones por ciclo y
  asientos de doble partida contra tesorería y mercado estatal. Las compras se
  serializan por cartera para que dos workers no dupliquen el mismo ciclo.
- `NpcAutonomyStore` ejecuta nómina y compra de provisiones antes de reclamar
  la cola. La simulación no toca carteras de jugador ni inventario ajeno.
- API autenticada: `GET /worlds/:worldId/npc-institutions` y
  `GET /worlds/:worldId/npc-institutions/:institutionId`, con aislamiento por
  mundo y 503 si el puerto no está configurado. El prefijo `npc-` evita
  colisionar con las instituciones de jugador.
- Evidencia: `npm run test:npc` (16 pruebas PostgreSQL reales), `npm test`
  (pruebas de workspace), migraciones `0016 → 0025` con actualización desde
  0021 y datos NPC preservados, E2E en 360×640, 768×1024 y 1280×720.

## 0.12. Misiones: ventanas y catálogo tutorial (2026-12-09)

- Migración aditiva `0026_mission_windows.sql`: `starts_at_ms` y
  `expires_at_ms` en `game_mission`, checks de no negatividad y orden, e índice
  parcial por caducidad. Las definiciones existentes no se reescriben.
- Dominio puro en `packages/domain/src/mission.ts`: disponibilidad
  `scheduled`/`available`/`expired`, validación de instantes y determinismo.
  El servidor evalúa la ventana; el navegador solo la muestra.
- `MissionStore` persiste las ventanas, bloquea el reclamo fuera de ventana
  (`mission_not_available`, `mission_expired`) y reproduce un reclamo ya pagado
  con el mismo diario aunque la ventana haya caducado. La condición
  `food_consumption_count` cuenta recibos `committed` de `game_food_consumption`.
- Catálogo tutorial idempotente de cuatro misiones continuas y sin CUP
  (`primer-paseo`, `primera-siesta`, `primera-compra`, `primera-comida`).
  `ensureTutorialMissions` usa `ON CONFLICT DO NOTHING`; reiniciar no duplica ni
  incrementa la versión.
- API administrativa acepta y valida `startsAtMs`/`expiresAtMs`; el listado del
  jugador devuelve `availability` y `available`. El teléfono muestra caducidad,
  programación y bloquea el botón cuando no corresponde.
- Evidencia: 5 pruebas de dominio, 4 casos PostgreSQL nuevos, 2 de API y 3 de
  web; `test:game` 85 PASS, `test:migrations` 0016 → 0026. Detalle en
  `docs/missions/README.md` y `docs/api/MISSIONS_OPENAPI.yaml`.
- Pendiente: eventos de mundo, encuestas, elecciones, ranking provincial y
  misiones encadenadas. El catálogo tutorial no paga CUP.

## 1. Entrega actual

- Backend modular ejecutable: API Fastify, worker, kernel, runtime, dominio y
  economía/ledger.
- Migraciones 0001–0026 reproducibles desde vacío y sobre versiones anteriores.
- `npm run demo` ejecuta un flujo vertical real contra PostgreSQL y verifica
  persistencia tras reiniciar el pool.
- La experiencia de dos jugadores está cerrada en la rama: registro y login en
  dos contextos, búsqueda, amistad, chat en vivo, no leídos, bloqueo,
  desbloqueo, persistencia y reinicio de API.
- Verificación de esta entrega (2026-12-09): **499 pruebas Vitest de
  workspace**, **8 del escáner de secretos**, **278 pruebas de laboratorio
  PostgreSQL** (juego 85, instituciones 35, P1 19, P2 18, auth 16,
  notificaciones 26, NPC 16, ledger 17, economía 46) más la verificación de
  migraciones `0016 → 0026`, E2E de navegador en 360×640, 768×1024 y 1280×720
  (incluye `alimentacion`, `instituciones`, `identidad-privada`,
  `npc-autonomia` y dos jugadores) y benchmark 100/1.000/10.000 personajes.
- La PR #40 (`metabolism-nutrition`) está apilada sobre
  `feature/notification-system-completion` (PR #39), no sobre `main`. La rama
  `feature/mission-windows-tutorial` se apila sobre la PR #40. El recorrido de
  alimentación y las ventanas de misión se probaron contra PostgreSQL real y
  la API real. No se fusiona ni se despliega desde esta sesión.
- El backend base sigue en `main`; esta rama no reescribe notificaciones ni la
  autonomía NPC. El HEAD publicado y el estado de CI se registran en la PR #40:
  https://github.com/Lean031110/NEMESIS_Cuba/pull/40.

## 2. Verificado

| Área | Estado |
|---|---|
| Identidad, registro, login, sesiones | PASS (16 auth lab) |
| Identidad privada (nombre/teléfono) | PASS (9 unit API + E2E) |
| Autonomía NPC, rutinas, cola, fencing y aislamiento | PASS (16 lab + E2E + benchmark) |
| Movimiento autoritativo | PASS (18 P2 lab) |
| Ledger de doble partida, idempotencia, reconciliación | PASS (46 economy + 17 ledger) |
| Reloj, vida, siesta, inventario y auditoría | PASS (11 unit + 5 API + game lab) |
| Metabolismo, alimentación e idempotencia | PASS (19 domain + 80 game lab + API/web + E2E) |
| Trabajador de metabolismo por lotes | PASS (desconectados, concurrencia, reinicio, benchmark 10.000) |
| Administración por `ADMIN_TOKEN` | PASS (deny-by-default) |
| NPC persistido, decisión y acción | PASS (7 engine + 5 API + game lab) |
| Misiones, ventanas y recompensas idempotentes | PASS (7 API + 14 game lab + 5 dominio + 3 web) |
| Catálogo tutorial de misiones | PASS (idempotente; no versiona al reiniciar) |
| Eventos del mundo (lectura) | PASS (2 API + game lab) |
| Relaciones sociales | PASS (4 + 3 API + game lab) |
| Políticas versionadas y evaluables | PASS (10 engine + 5 API + 2 game lab) |
| CADECA, mercado estatal, Revolico, vivienda | PASS |
| Worker y ciclos económicos | PASS (11 unitarias + laboratorio) |
| Necesidades NPC, nómina, provisiones e instituciones | PASS (16 lab NPC + 8 API + migración 0022) |
| Migraciones y bootstrap atómico | PASS |
| E2E web (3 viewports) | PASS |
| E2E dos jugadores | PASS (amistad, chat WS, no leídos, bloqueo, reinicio) |
| Demo backend | PASS |

## 3. Parcial o pendiente

- Mundo: primer barrio jugable ficticio con seis NPC visibles; sin mapa
  nacional ni interiores.
- Metabolismo: energía y saciedad persistentes, alimentación transaccional,
  siesta y tick por lotes en el trabajador implementados. Faltan nutrición real,
  enfermedades y tratamientos; el catálogo base tiene cuatro alimentos y
  ampliarlo exige una versión nueva de la regla económica.
- Gobierno/reglas: base económica; falta motor genérico de políticas.
- NPC: rutinas detalladas, percepción, cola durable, necesidades, economía,
  instituciones, API y escena implementados. Faltan simulación agregada de NPC
  lejanos, producción/empresas NPC y más barrios.
- Misiones: definiciones, progreso, reclamo idempotente, ventanas de disponibilidad
  y catálogo tutorial implementados. Faltan eventos de mundo, encuestas,
  elecciones, ranking provincial y misiones encadenadas.
- Eventos: lectura del log durable. Social, chat, economía y misiones ya emiten
  eventos durables de notificación; faltan eventos de mundo y difusión
  administrativa general.
- Social: perfiles, amistad bilateral, visitas y bloqueo implementados; faltan
  reputación y juegos sociales.
- Chat: privado y avisos nacionales implementados; el WebSocket es de una sola
  instancia y el límite de búsqueda es en memoria por proceso. El backlog se
  pagina por `afterSeq` y el cliente aísla mensajes, borradores y respuestas
  tardías por conversación.
- Notificaciones: bandeja persistente, outbox, worker, API y teléfono
  integrados y verificados. El E2E de dos jugadores y la recuperación tras
  reinicio están cubiertos. Quedan pendientes la caché PWA offline y las instituciones sociales avanzadas;
  el dominio base de instituciones y membresías de jugador ya existe (migración 0025).
- Phaser: una sola instancia conservada entre apps; el barrio y sus NPC siguen
  siendo contenido `TEST_ONLY`, no el mapa nacional.
- Políticas: motor genérico y API admin; falta aplicarlas en los flujos económicos.
- IA de gobierno, misiones, social, producción/empresas: **no implementados**.
- Cloudflare: evidencia previa de Worker `nemesis-cuba-edge` y assets; no revalidado en esta rama. El backend no tiene hosting duradero.
- Neon: evidencia previa de proyecto verificado hasta 0006; no revalidado en esta rama. Faltan migraciones posteriores, backups y hosting duradero.

## 4. Bloqueos

1. Cloudflare: Worker y assets publicados; backend enlazado temporalmente a esta sesión, sin hosting duradero.
2. Neon: base verificada hasta 0006; faltan 0007–0011, backups y hosting duradero.
3. Fases 6–7 requieren servicios nuevos (simulación agregada, producción,
   reputación) y aplicar políticas a los flujos económicos.

## 5. Comandos

```bash
npm run build
npm run demo
npm run test:all
```

Guías:

- `docs/operations/LOCAL_DEVELOPMENT.md`
- `docs/architecture/FRONTEND_CONTRACT.md`
- `docs/testing/TEST_MATRIX.md`
- `docs/roadmap/PHASES_AND_ACCEPTANCE.md`
- `docs/operations/CLOUDFLARE_DEPLOYMENT.md`
- `docs/status/85_TWO_PLAYER_EXPERIENCE_CLOSURE.md`
- `docs/audit/FINAL_AUDIT_2026-12-08.md`
