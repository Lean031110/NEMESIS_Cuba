# Estado actual de NÉMESIS CUBA

**Fecha de corte:** 2026-12-09.
**Rama de trabajo:** `feature/metabolism-nutrition`, apilada sobre
`feature/notification-system-completion` (PR #39) y publicada como PR #40.
Integra la experiencia de dos jugadores de la PR #38, las correcciones de
notificaciones NC-022, la autonomía NPC del primer barrio, el metabolismo con
alimentación real y, en esta entrega, la fundación de instituciones y
membresías. Ninguna de esas ramas está fusionada en `main`.
**Fuente de verdad:** código + pruebas ejecutadas; este documento resume, no sustituye
`docs/audit/REPOSITORY_STATUS.md`.

## 0.3. Metabolismo, alimentación y trabajador (2026-12-09)

- Migración aditiva `0021_metabolism_food.sql`: `game_food_effect` (efecto
  alimenticio por producto), `game_food_consumption` (recibo idempotente y
  auditable) e índice `game_character_life_due_idx`. La migración
  `0022_food_catalog_base.sql` convierte en catálogo base documentado los cuatro
  alimentos existentes (pan, arroz, frijol, aceite). No altera
  `economy_state_product` ni migraciones históricas.
- Dominio puro en `packages/domain/src/life.ts`: energía 3/h y hambre 4/h
  (saciedad; 100 = saciado), límites 0–100, tasas acotadas (máx. 20/h), siesta
  de 30 s con +25 de energía y `advanceLife` determinista.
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
  barrio con energía/saciedad y estados bajos. E2E en 360×640, 768×1024 y
  1280×720.
- Evidencia: 17 pruebas de dominio, 79 pruebas PostgreSQL en
  `tools/game-core/run.mjs`, API, E2E de tres viewports y
  `npm run bench:metabolism` (100/1.000/10.000 personajes). Detalle y
  limitaciones: `docs/metabolism/README.md`.

## 0.4. Instituciones y membresías (2026-12-09)

- Migración aditiva `0023_institutions.sql`: `institution`,
  `institution_membership` e `institution_invitation`. No altera tablas,
  columnas ni datos existentes. Índice parcial para una sola invitación
  pendiente por institución/persona y claves únicas de idempotencia.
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
  PostgreSQL (`npm run test:institutions`), migraciones 0016 → 0023 y E2E en
  360×640, 768×1024 y 1280×720. Detalle, límites y rendimiento:
  `docs/institutions/README.md`.
- Pendiente: aplicar las instituciones a tratamientos hospitalarios, nómina,
  producción, cargos públicos y tesorería institucional; empleo de NPC; prueba
  de carga específica de directorio/padrón. No hay despliegue ni fusión.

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
- Rutinas por franjas en `America/Havana`, necesidades, decisión pura y
  pathfinding validado por el servidor. Dos workers compiten con lease sin
  duplicar ni pisar ciclos; los fallos van a dead-letter y se reintentan con
  backoff.
- API: lista pública sin estado interno, ficha pública individual y métricas
  administrativas de la cola. La simulación no mueve saldos, ledger ni
  inventario económico.
- Escena Phaser renovada: HUD legible, edificios, NPC con nombre y actividad
  visible, selección y lista de vecinos. La etiqueta muestra la acción real
  (`Comiendo`, `Descansando`, `Yendo a …`), no la ranura horaria.
- Teléfono: corregida la carrera que cerraba un privado recién creado al
  llegar una lista anterior.
- Evidencia: `npm run test:npc` (11 pruebas PostgreSQL), benchmark 24/50 NPC y
  E2E `npc-autonomia` en 360×640, 768×1024 y 1280×720.
- Guía: `docs/world/NPC_AUTONOMY.md`.

## 1. Entrega actual

- Backend modular ejecutable: API Fastify, worker, kernel, runtime, dominio y
  economía/ledger.
- Migraciones 0001–0020 reproducibles desde vacío y sobre versiones anteriores.
- `npm run demo` ejecuta un flujo vertical real contra PostgreSQL y verifica
  persistencia tras reiniciar el pool.
- La experiencia de dos jugadores está cerrada en la rama: registro y login en
  dos contextos, búsqueda, amistad, chat en vivo, no leídos, bloqueo,
  desbloqueo, persistencia y reinicio de API.
- `npm run test:all` termina en 0: build, **432 pruebas de workspace**,
  **171 pruebas de laboratorio PostgreSQL**, migraciones `0016 → 0020`, E2E de
  navegador (3 viewports + dos jugadores + barrio + NPC) y demo con reinicio.
- El backend base está en `main`; esta rama añade correcciones de integración
  del teléfono y del WebSocket, aislamiento por conversación, paginación de
  backlog, cierre centralizado de sesión ante 401 y la autonomía NPC. Está
  publicada en `feature/notification-system-completion`, con la PR
  **#39**: https://github.com/Lean031110/NEMESIS_Cuba/pull/39.
- Verificación final del 2026-12-09 (`npm run test:all` → EXIT 0): build,
  formato, lint, tipos, 432 pruebas de workspace, 171 de laboratorio,
  migraciones y E2E completo en 360×640, 768×1024 y 1280×720, incluidos
  `identidad-privada`, `npc-autonomia` y el recorrido de dos jugadores.
  Artefacto: `artifacts/e2e/mxflfloe_d12v/`.
- CI de `b6badeb`: **12/12 checks PASS** (Node 22, Chromium 3 viewports,
  P1/P2 PG17/PG18, laboratorios PG17/PG18, economía PG17/PG18, secretos y
  contenedor/Compose).
- La PR #39 sigue en Draft y `main` no contiene esta entrega. No se fusiona ni
  se despliega desde esta sesión.

## 2. Verificado

| Área | Estado |
|---|---|
| Identidad, registro, login, sesiones | PASS (16 auth lab) |
| Identidad privada (nombre/teléfono) | PASS (9 unit API + E2E) |
| Autonomía NPC, rutinas, cola y aislamiento | PASS (11 lab + E2E + benchmark) |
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
- NPC: rutinas detalladas, percepción, cola durable, API y escena implementados.
  Faltan simulación agregada de NPC lejanos, economía NPC y más barrios.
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
  reinicio están cubiertos. Quedan pendientes la caché PWA offline y las
  instituciones sociales, que no existen como dominio.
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
