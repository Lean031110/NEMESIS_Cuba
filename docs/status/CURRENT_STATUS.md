# Estado actual de NÉMESIS CUBA

## 0.0. Actualización 2026-12-10 — M5, PR #39

La rama `feature/notification-system-completion` integró `main` (`71e9eae`) en
`9a421e1`. Se resolvieron los conflictos de App/Auth/GameView/styles/package.json,
se eliminó `phone/phone.css`, se tokenizaron las 1.604 líneas de `styles.css` y se
sustituyeron los medidores inline por `<progress>` accesible. `npm run design:check`,
typecheck, lint, build, formato y 443 pruebas pasan. El laboratorio PostgreSQL real
no arranca en este contenedor por falta de `libpq.so.5`/`libicuuc.so.60`; CI lo cubre.
Detalle: `docs/audit/M5_NOTIFICATIONS_2026-12-10.md`.


**Fecha de corte:** 2026-12-09.
**Rama de trabajo:** `feature/notification-system-completion`, basada en `main`
@ `38f53d2`. `main` avanzó después a `cf2d85c` con trece commits de
documentación (VIS-001); esta rama integró `cf2d85c` con un merge que solo
resolvió `docs/DECISION_LOG.md` y no modifica `main`.

**HEAD remoto de código verificado:** `62ec930` (2026-12-09), con CI 12/12.
Integra la experiencia de dos jugadores de la PR #38, las correcciones de
notificaciones NC-022, la autonomía NPC del primer barrio y la persistencia de
necesidades/economía. La PR #39 está lista para revisión (Ready for review) y
`main` no contiene esta entrega.
**Rama Fase 6:** `feature/phase-6-npc-ai`, basada en el HEAD `c7597c2` de la
rama de notificaciones. Añade percepción/memoria persistidas, carga selectiva,
agregado provincial, producción NPC y gobierno con autorización. **No está
fusionada en `main`.**
**Fuente de verdad:** código + pruebas ejecutadas; este documento resume, no sustituye
`docs/audit/REPOSITORY_STATUS.md`.

## 0. Entrega de identidad privada (2026-12-09)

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

## 0.1. Entrega de notificaciones (2026-12-08)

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

## 0.2. Autonomía NPC y renovación del barrio (2026-12-09)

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

## 0.3. Auditoría final y correcciones (2026-12-09)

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

## 0.4. Necesidades, economía NPC e instituciones (2026-12-09)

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
- API autenticada: `GET /worlds/:worldId/institutions` y
  `GET /worlds/:worldId/institutions/:institutionId`, con aislamiento por
  mundo y 503 si el puerto no está configurado.
- Evidencia: `npm run test:npc` (16 pruebas PostgreSQL reales), `npm test`
  (443 pruebas de workspace), migraciones `0016 → 0022` con actualización desde
  0021 y datos NPC preservados, E2E en 360×640, 768×1024 y 1280×720.

## 0.5. Fase 6 — IA NPC, agregado, producción y gobierno (2026-12-10)

- Migración aditiva `0023_npc_phase6.sql`: nivel base de simulación,
  `npc_perception_snapshot`, `npc_region_population`, `npc_aggregate_run`,
  `npc_enterprise`, `npc_inventory`, `npc_production_run`,
  `government_proposal` y `government_decision`. No edita 0020–0022.
- Percepción y memoria: `observeNpcWorld` convierte personas, eventos y lugar
  en memoria persistente; cada ciclo deja una instantánea auditable. El motor
  determinista sigue decidiendo.
- Carga selectiva: `planNpcSimulation` reparte cupos detallados/lote por ciclo;
  el excedente se difiere. `base_simulation_level` conserva la configuración
  aunque un ciclo degrade el nivel efectivo.
- Agregado provincial: dos regiones semilla, avance determinista de alimento,
  necesidades, descontento e infraestructura. Es idempotente por región/ciclo y
  no crea NPC visibles ni posiciones.
- Producción NPC: dos empresas semilla transforman insumos en `npc_inventory` y
  reflejan alimentos en `npc_provision`; no toca carteras de jugador.
- Gobierno: propuestas regladas o de asesor, aprobación/rechazo administrativo y
  aplicación idempotente. Un asesor externo nunca aprueba ni aplica; un asesor
  de acción solo puede señalar acciones ya percibidas.
- API administrativa: agregado, producción, lista de propuestas, decisión y
  aplicación. Sin `ADMIN_TOKEN` responde 403; aplicar sin aprobación responde
  409.
- Evidencia: `packages/npc/tests/phase6.test.ts` (12), `npm run test:npc`
  (23 PostgreSQL reales), `npm test` (457), migraciones `0016 → 0023`,
  E2E en 360×640, 768×1024 y 1280×720 y demo con 23 migraciones.
- Documento de cierre: `docs/status/88_PHASE_6_NPC_AI_CLOSURE.md`.

## 1. Entrega actual

- Backend modular ejecutable: API Fastify, worker, kernel, runtime, dominio y
  economía/ledger.
- Migraciones 0001–0023 reproducibles desde vacío y sobre versiones anteriores.
- `npm run demo` ejecuta un flujo vertical real contra PostgreSQL y verifica
  persistencia tras reiniciar el pool.
- La experiencia de dos jugadores está cerrada en la rama: registro y login en
  dos contextos, búsqueda, amistad, chat en vivo, no leídos, bloqueo,
  desbloqueo, persistencia y reinicio de API.
- `npm run test:all` termina en 0: build, **457 pruebas Vitest de workspace**,
  **8 pruebas del escáner de secretos**, **229 pruebas de laboratorio
  PostgreSQL**, migraciones `0016 → 0023`, E2E de navegador (3 viewports + dos
  jugadores + barrio + NPC) y demo con reinicio (23 migraciones).
- El backend base está en `main`. La rama `feature/notification-system-completion`
  añade correcciones de integración del teléfono y del WebSocket, aislamiento
  por conversación, paginación de backlog, cierre centralizado de sesión ante
  401 y la autonomía NPC; está publicada en la PR **#39**:
  https://github.com/Lean031110/NEMESIS_Cuba/pull/39.
- La Fase 6 vive en `feature/phase-6-npc-ai`, apilada sobre el HEAD `c7597c2`
  de la PR #39. No se fusiona ni se despliega desde esta sesión.
- Verificación histórica del 2026-12-09 (`npm run test:all` → EXIT 0): build,
  formato, lint, tipos, 443 pruebas Vitest de workspace, 8 del escáner de
  secretos, 222 de laboratorio PostgreSQL, migraciones `0016 → 0022` y E2E
  completo en 360×640, 768×1024 y 1280×720, incluidos `identidad-privada`,
  `npc-autonomia` y el recorrido de dos jugadores.
  Artefactos: `artifacts/e2e/mxghb0r6_3ppn/`.
- Verificación Fase 6 del 2026-12-10 (`npm run test:all` → EXIT 0): 457
  pruebas Vitest, 229 de laboratorio PostgreSQL, `npm run test:npc` 23/23,
  migraciones `0016 → 0023`, E2E en tres viewports y demo con 23 migraciones.
  Artefacto E2E: `artifacts/e2e/mxgudjum_6pjb/`.
- CI de Fase 6 en `d37e095`: **12/12 checks PASS** (Node 22, secretos,
  contenedor/Compose, Economía PG17/PG18, P1/P2 PG17/PG18, laboratorio del
  runtime PG17/PG18 y Chromium con tres viewports).
- CI de `62ec930`: **12/12 checks PASS** (Node 22, secretos, contenedor,
  Economía PG17/PG18, P1/P2 PG17/PG18, laboratorio PG17/PG18 y Chromium con
  tres viewports). La CI histórica de `b6badeb` también fue 12/12; `8002175`
  había quedado en 11/12 por el timeout de `chat-unread`, corregido en
  `79308bc`.
- La PR #39 está en **Ready for review** y `main` (`cf2d85c`) no contiene esta
  entrega. No se fusiona ni se despliega desde esta sesión.

## 2. Verificado

| Área | Estado |
|---|---|
| Identidad, registro, login, sesiones | PASS (16 auth lab) |
| Identidad privada (nombre/teléfono) | PASS (9 unit API + E2E) |
| Autonomía NPC, rutinas, cola, fencing y aislamiento | PASS (16 lab + E2E + benchmark) |
| Movimiento autoritativo | PASS (18 P2 lab) |
| Ledger de doble partida, idempotencia, reconciliación | PASS (46 economy + 17 ledger) |
| Reloj, vida, siesta, inventario y auditoría | PASS (9 unit + 5 API + 15 game lab) |
| Administración por `ADMIN_TOKEN` | PASS (deny-by-default) |
| NPC persistido, decisión y acción | PASS (7 engine + 5 API + game lab) |
| Misiones y recompensas idempotentes | PASS (5 API + 3 game lab) |
| Eventos del mundo (lectura) | PASS (2 API + game lab) |
| Relaciones sociales | PASS (4 + 3 API + game lab) |
| Políticas versionadas y evaluables | PASS (10 engine + 5 API + 2 game lab) |
| CADECA, mercado estatal, Revolico, vivienda | PASS |
| Worker y ciclos económicos | PASS (11 unitarias + laboratorio) |
| Necesidades NPC, nómina, provisiones e instituciones | PASS (16 lab NPC + 8 API + migración 0022) |
| Fase 6: percepción, carga selectiva, agregado, producción y gobierno | PASS (12 unit + 23 lab NPC + 10 API + migración 0023) |
| Migraciones y bootstrap atómico | PASS |
| E2E web (3 viewports) | PASS |
| E2E dos jugadores | PASS (amistad, chat WS, no leídos, bloqueo, reinicio) |
| Demo backend | PASS |

## 3. Parcial o pendiente

- Mundo: primer barrio jugable ficticio con seis NPC visibles; sin mapa
  nacional ni interiores.
- Metabolismo: energía y saciedad (`hunger`, 100 = saciado) persistidas; la
  saciedad decae con el tiempo activo y la siesta no la consume. La decisión
  `eat` ya consume provisiones, pero falta un tick de metabolismo independiente
  del ciclo de rutina.
- Gobierno/reglas: base económica; falta motor genérico de políticas.
- NPC: rutinas detalladas, percepción, cola durable, necesidades, economía,
  instituciones, API y escena implementados. Faltan simulación agregada de NPC
  lejanos, producción/empresas NPC y más barrios.
- Misiones: definiciones, progreso y reclamo idempotente; faltan expiraciones.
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
  el dominio base de instituciones y membresías ya existe (migración 0022).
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
