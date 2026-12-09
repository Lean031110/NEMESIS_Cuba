# Estado actual de NÉMESIS CUBA

**Fecha de corte:** 2026-12-09.
**Rama de trabajo:** `feature/notification-system-completion`, basada en `main`
@ `38f53d2`. Integra la experiencia de dos jugadores de la PR #38, las
correcciones de notificaciones NC-022 y la autonomía NPC del primer barrio.
Ninguna de esas ramas está fusionada en `main`.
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
- Evidencia: `npm run test:npc` (13 pruebas PostgreSQL, incluidas dos de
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

## 1. Entrega actual

- Backend modular ejecutable: API Fastify, worker, kernel, runtime, dominio y
  economía/ledger.
- Migraciones 0001–0021 reproducibles desde vacío y sobre versiones anteriores.
- `npm run demo` ejecuta un flujo vertical real contra PostgreSQL y verifica
  persistencia tras reiniciar el pool.
- La experiencia de dos jugadores está cerrada en la rama: registro y login en
  dos contextos, búsqueda, amistad, chat en vivo, no leídos, bloqueo,
  desbloqueo, persistencia y reinicio de API.
- `npm run test:all` termina en 0: build, **435 pruebas Vitest de workspace**,
  **8 pruebas del escáner de secretos**, **219 pruebas de laboratorio
  PostgreSQL**, migraciones `0016 → 0021`, E2E de navegador (3 viewports + dos
  jugadores + barrio + NPC) y demo con reinicio.
- El backend base está en `main`; esta rama añade correcciones de integración
  del teléfono y del WebSocket, aislamiento por conversación, paginación de
  backlog, cierre centralizado de sesión ante 401 y la autonomía NPC. Está
  publicada en `feature/notification-system-completion`, con la PR
  **#39**: https://github.com/Lean031110/NEMESIS_Cuba/pull/39.
- Verificación final del 2026-12-09 (`npm run test:all` → EXIT 0): build,
  formato, lint, tipos, 435 pruebas Vitest de workspace, 8 del escáner de
  secretos, 219 de laboratorio PostgreSQL, migraciones `0016 → 0021` y E2E
  completo en 360×640, 768×1024 y 1280×720, incluidos `identidad-privada`,
  `npc-autonomia` y el recorrido de dos jugadores.
  Artefacto: `artifacts/e2e/mxg8ge9n_e22t/`.
- CI de `b6badeb`: **12/12 checks PASS** (histórico: Node 22, Chromium 3
  viewports, P1/P2 PG17/PG18, laboratorios PG17/PG18, economía PG17/PG18,
  secretos y contenedor/Compose). El HEAD de esta auditoría debe pasar los
  mismos 12 checks más cualquier check nuevo; no se declara verde hasta que
  GitHub los ejecute sobre el commit publicado.
- La PR #39 sigue en Draft y `main` no contiene esta entrega. No se fusiona ni
  se despliega desde esta sesión.

## 2. Verificado

| Área | Estado |
|---|---|
| Identidad, registro, login, sesiones | PASS (16 auth lab) |
| Identidad privada (nombre/teléfono) | PASS (9 unit API + E2E) |
| Autonomía NPC, rutinas, cola, fencing y aislamiento | PASS (13 lab + E2E + benchmark) |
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
- Metabolismo: energía y saciedad (`hunger`, 100 = saciado) persistidas; la
  saciedad decae con el tiempo activo y la siesta no la consume. Falta
  alimentación y tick del worker.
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
