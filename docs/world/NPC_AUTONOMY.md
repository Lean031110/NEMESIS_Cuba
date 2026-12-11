# Autonomía NPC y barrio jugable

**Estado:** IMPLEMENTED + VERIFIED — Fase 6 (2026-12-10)
**Rama:** `feature/phase-6-npc-ai`
**Base:** `feature/notification-system-completion` @ `c7597c2`; `main` @ `cf2d85c`
**Evidencia:** `packages/npc/tests/phase6.test.ts` (12 pruebas unitarias),
`tools/npc-lab/run.mjs` (23 pruebas PostgreSQL reales, incluidas percepción,
memoria, carga selectiva, agregado, producción, gobierno, concurrencia y
fencing), `npm test`, `npm run test:migrations` y E2E en tres viewports.

Este documento describe la simulación autónoma del primer barrio y el núcleo de
la Fase 6: percepción y memoria persistidas, carga selectiva, agregado regional,
producción NPC y propuestas de gobierno con autorización. El cliente dibuja y
transmite intenciones; el servidor decide y persiste.

## 1. Principio de autoridad

- El cliente nunca envía posición, rutina, necesidad ni decisión de un NPC.
- `@nemesis/npc` contiene el motor puro y determinista: necesidades, memoria,
  evaluación de acciones, cooldown y `applyAction`.
- `NpcAutonomyStore` (`@nemesis/game-store`) construye la percepción desde
  PostgreSQL y ejecuta la decisión dentro de una transacción.
- El barrio visible (`NeighborhoodScene`) solo dibuja la geometría autoritativa
  de `@nemesis/domain` y la posición/actividad confirmada por la API.

## 2. Niveles de simulación

| Nivel | Estado | Comportamiento |
|---|---|---|
| Detallado visible | IMPLEMENTED + VERIFIED | Los seis NPC del barrio tienen nombre, rutina, posición, actividad y necesidades. Se simulan cada `NPC_SIMULATION_CYCLE_MS`. |
| Lote fuera de cámara | IMPLEMENTED + VERIFIED | `active = true`, `visible = false`; la cola los simula sin enviarlos al cliente. El benchmark de 24 y 50 NPC usa este camino. |
| Agregado nacional | IMPLEMENTED + VERIFIED | Población por provincia en `npc_region_population`; avance determinista por ciclo en `npc_aggregate_run`, sin crear NPC individuales ni posiciones. |

La cola programa todos los NPC activos. La API pública filtra `visible = true`
para no exponer población de relleno.

## 3. Modelo de datos

Migraciones aditivas `db/migrations/0020_npc_autonomy.sql`,
`db/migrations/0021_npc_lease_fencing.sql`,
`db/migrations/0022_npc_needs_economy_institutions.sql` y
`db/migrations/0023_npc_phase6.sql`:

| Tabla/columna | Función |
|---|---|
| `npc_agent.position_x/y` | Posición confirmada para dibujar; no se acepta del cliente. |
| `npc_agent.activity_kind/label/started/ends` | Actividad visible y ventana temporal. |
| `npc_agent.routine_id/version`, `simulation_level`, `visible` | Agenda y nivel de detalle. |
| `npc_agent.metadata` | Marca `testOnly`, barrio y datos operativos no sensibles. |
| `npc_routine` | Definición versionada de la agenda por mundo/NPC. |
| `npc_provision` | Alimento disponible para la decisión de hambre; incluye `unit_price_minor` para la compra económica. |
| `npc_simulation_run` | Cola durable, idempotente y auditable por `(world_id, npc_id, cycle_key)`. |
| `npc_simulation_run.lease_token` | Identidad única de cada reclamación; impide que un worker con lease vencido confirme o sobrescriba el trabajo de otro. |
| `npc_activity_event` | Evento de dominio durable con clave única por ciclo. No altera `runtime_events`. |
| `npc_decision_log` | Decisión y percepción resumida ya existente; se sigue usando. |
| `npc_agent.needs_updated_at_ms` | Reloj del último decaimiento aplicado; evita reiniciar desde epoch. |
| `npc_economy_profile` | Salario diario y último día pagado por NPC. |
| `npc_purchase` | Compra de provisión idempotente por NPC/ciclo, ligada a un diario. |
| `institution` / `institution_member` | Instituciones del barrio, lugar, rol y membresía NPC. |
| `npc_agent.base_simulation_level` | Nivel configurado; el nivel efectivo puede degradarse por presupuesto sin perder la configuración. |
| `npc_perception_snapshot` | Instantánea auditable de percepción y memoria por NPC/ciclo. |
| `npc_region_population` / `npc_aggregate_run` | Población agregada por provincia, avance determinista e idempotente. |
| `npc_enterprise` / `npc_inventory` / `npc_production_run` | Empresas NPC, inventario físico y producción auditada por ciclo. |
| `government_proposal` / `government_decision` | Propuestas, aprobación/rechazo y aplicación autorizada. |

### Por qué no se escribe en `runtime_events`

`runtime_events` pertenece al checkpoint event-sourced de `runtime_world`. Añadir
eventos NPC sin avanzar el checkpoint produce `el checkpoint no concuerda con el
log de eventos`. Por eso la actividad NPC usa su propia tabla y publica en
`runtime_outbox` con tópico `npc.activity`.

## 4. Agenda, percepción y decisión

- La agenda se interpreta siempre en `America/Havana`, a partir del reloj
  autoritativo del mundo. No usa la hora del proceso ni del navegador.
- Las ranuras pueden cruzar medianoche. Si se solapan, gana prioridad y luego
  el identificador estable.
- Las rutinas cubren 24 horas para que cualquier hora real tenga una decisión
  válida.
- `buildNpcPerception` solo ofrece acciones posibles:
  - moverse si el destino no es la ubicación actual;
  - comer si hay `npc_provision.units > 0`;
  - trabajar si está en el lugar de trabajo;
  - socializar si hay vecinos;
  - descansar siempre.
- La percepción incluye `moneyMinor` desde la cartera NPC real y
  `capabilities.money = true`. La compra de provisiones se hace antes de la
  decisión, con asiento de doble partida contra el mercado estatal.
- `observeNpcWorld` convierte personas cercanas, eventos recientes y el lugar
  actual en memoria persistente; `npc_perception_snapshot` guarda la traza.
- La carga selectiva usa `planNpcSimulation`: visibles y cercanos consumen el
  cupo detallado; el resto pasa a lote; el excedente se difiere. El nivel
  configurado (`base_simulation_level`) no se pierde al degradar un ciclo.
- Un asesor opcional (`NpcAdvisor`) solo puede señalar una acción ya presente
  en la percepción; `sanitizeAdvisorHint` descarta cualquier otra. El motor
  determinista sigue siendo la autoridad.
- La ruta se valida con `findPath` (cuadrícula ortogonal de 400 miliunidades).
  Si no hay ruta transitable, la ejecución falla, revierte y entra en reintento;
  no atraviesa edificios.

## 5. Cola durable, idempotencia y errores

Flujo real:

1. El worker programa `npc_simulation_run` para cada NPC activo y ciclo.
2. Dos workers reclaman con `FOR UPDATE SKIP LOCKED`.
3. Cada reclamación escribe `lease_owner` y un `lease_token` único. Ese par es
   la identidad verificable del intento.
4. La transacción de ejecución bloquea el run (`FOR UPDATE`) y exige que sigan
   siendo el dueño y el token actuales antes de bloquear o modificar el NPC. Si
   el lease venció y otro worker recuperó el ciclo, el worker viejo queda
   `fenced` y no aplica nada.
5. `#finishRun` y `#markFailure` incluyen `lease_owner` y `lease_token` en el
   `WHERE`; un worker antiguo no puede confirmar, fallar ni sobrescribir el
   trabajo del nuevo.
6. La transacción bloquea el NPC (`FOR UPDATE`), calcula percepción, decide,
   aplica, registra decisión, evento y outbox. Todo o nada.
7. `UNIQUE (world_id, npc_id, cycle_key)` y las claves de evento impiden
   duplicados ante reintentos.
8. Fallo transitorio → `failed` con backoff exponencial acotado.
9. Fallo tras `max_attempts` → `dead` con error y sin decisión de éxito. Un
   lease vencido en el último intento también pasa a `dead`, de modo que el
   ciclo no queda eternamente en `failed`.

Estados: `pending`, `processing`, `done`, `failed`, `dead`.

Presupuestos de carga por ciclo: `NPC_DETAILED_BUDGET` y `NPC_BATCH_BUDGET`
(0–500). El planner prioriza visibles y cercanos; lo que excede ambos cupos se
queda pendiente para el ciclo siguiente. La simulación regional tiene su propio
ciclo idempotente y no compite por los cupos individuales.

### Cercado de leases (migración 0021)

La cola usa un token por reclamación, no solo el nombre del worker. El nombre
puede repetirse entre procesos o tras un reinicio; el token no. La prueba
`un worker con lease vencido no confirma ni sobrescribe el trabajo de otro`
fuerza la expiración mientras el primer worker sigue ejecutando y comprueba que
su intento de finalizar devuelve `fenced`, que el NPC conserva el estado del
worker nuevo y que la cola no duplica el ciclo. `un lease vencido en el último
intento pasa a dead, no queda en failed eterno` cubre la recuperación final.

## 5.1. Necesidades y economía NPC (migración 0022)

- `packages/npc/src/needs.ts` aplica un decaimiento puro: `value` es
  satisfacción (100 = cubierta), por lo que el tiempo activo resta y nunca suma.
  Las tasas son 3 energía, 4 hambre, 2 social, 0.5 seguridad y 1.5 propósito por
  hora.
- `NpcAutonomyStore` calcula `elapsedMs = worldTime - needs_updated_at_ms`, aplica
  el decaimiento antes de la acción y guarda `needs_updated_at_ms = worldTime` en
  la misma transacción. Un reinicio no reinicia las necesidades desde epoch.
- `NpcEconomyStore` crea la cartera NPC en `BANK_CUP` con código
  `WALLET_NPC_<id>`, paga un estipendio inicial `TEST_ONLY` desde
  `TREASURY_MAIN` y registra el perfil de nómina.
- La nómina diaria usa `npc_economy_profile.last_wage_day` con `FOR UPDATE` y una
  clave de diario estable: dos workers o dos llamadas al mismo día pagan una vez.
- La compra de provisiones usa `npc_purchase` con clave única por NPC/ciclo y
  asiento `npc.provision_buy`; la cartera se bloquea antes de decidir para que
  dos workers no dupliquen la compra.
- La simulación no toca carteras de jugador ni inventario ajeno; el laboratorio
  compara ambos antes y después.

## 6. Integración con eventos y dominios

- **Mundo/worker:** `npc.activity.executed` se publica en `runtime_outbox` y se
  persiste en `npc_activity_event`.
- **Notificaciones:** el centro de notificaciones no consume aún actividad NPC.
  Los avisos que un NPC pudiera originar en el futuro deben pasar por el
  dispatcher de notificaciones y resolver destinatarios en servidor.
- **Economía:** integrada para estipendio, nómina diaria y compra de
  provisiones. Usa el ledger existente con `owner_kind = npc`; no crea un ledger
  paralelo. La producción física transforma insumos en `npc_inventory` y
  refleja alimentos en `npc_provision`; no toca carteras de jugador.
- **Producción/empresas:** `npc_enterprise`, `npc_inventory` y
  `npc_production_run` con idempotencia por empresa/ciclo. Dos workers no
  duplican la misma producción.
- **Gobierno:** `government_proposal` nace de reglas o de un asesor opcional.
  Solo un administrador puede aprobar/rechazar; solo una propuesta aprobada se
  aplica. La aplicación es idempotente y afecta únicamente la región.
- **Chat:** no se crean conversaciones para NPC. No hay mensajes artificiales.
- **Instituciones:** `institution` e `institution_member` existen con roles y
  API de lectura autenticada. No hay canales de institución ni notificaciones
  internas todavía.

## 7. API y frontend

### API

- `GET /worlds/:worldId/npcs` devuelve solo NPC visibles con:
  `npcId`, `displayName`, `locationId`, `positionX/Y`, `activityKind`,
  `activityLabel`, `activityStartedMs`, `activityEndsMs`, `routineId`,
  `routineVersion`, `simulationLevel`, `visible`, `updatedAtMs`.
- `GET /worlds/:worldId/institutions` y
  `GET /worlds/:worldId/institutions/:institutionId` listan instituciones y
  miembros con autenticación, aislamiento por mundo y `503` si el puerto no está
  configurado.
- `GET /worlds/:worldId/admin/npcs/simulation?limit=N` exige administración.
  Devuelve contadores de cola y ejecuciones recientes. Si no hay autonomía
  cableada responde `503 simulation_unavailable`.
- `GET /worlds/:worldId/admin/npcs/aggregate` y
  `GET /worlds/:worldId/admin/npcs/production` exponen agregado y empresas.
- `GET /worlds/:worldId/admin/government/proposals?status=...` lista propuestas.
- `POST /worlds/:worldId/admin/government/proposals/:id/decide` exige
  administración, `decision=approve|reject` y motivo.
- `POST /worlds/:worldId/admin/government/proposals/:id/apply` solo aplica una
  propuesta aprobada; repetir la llamada es idempotente.
- La semilla es idempotente en el arranque de API y worker.

### Teléfono

- HUD con nombre público, hora de La Habana, hora del mundo, lugar, energía,
  hambre, estado de conexión, métricas de versión/secuencia y acceso al
  teléfono.
- Escena Phaser con calles, aceras, parque, bodega, consultorio, escuela,
  mercado, casa, delegación, palmeras, faroles, carros, mesa de dominó, ropa
  tendida y tanques de agua.
- Los seis NPC tienen nombre, actividad, figura, halo de selección y etiqueta.
  Tocar un NPC o una fila de la lista abre su ficha.
- La lista de vecinos se refresca cada 5 s. No hay posiciones inventadas:
  `NeighborhoodScene` interpola visualmente la última posición confirmada.
- Controles táctiles de 44×44 CSS y teclado; funciona a 360×640, 768×1024 y
  1280×720.

## 8. Pruebas y evidencia

`npm run test:npc` (PostgreSQL 17 real):

- 6 NPC TEST_ONLY con rutinas y necesidades distintas.
- Programación idempotente por ciclo.
- Decisión, evento, outbox y traza.
- Dos workers concurrentes sin duplicados.
- Lease vencido recuperado.
- Reinicio con un store nuevo.
- Aislamiento entre dos mundos.
- Fallo entre decisión y aplicación → `dead`, nunca éxito.
- Decaimiento persistido y saciedad que no crece con el tiempo.
- Nómina diaria idempotente y compra de provisiones con asiento balanceado.
- Instituciones y membresías aisladas por mundo.
- Carteras de jugador e inventario ajeno sin cambios.
- Percepción y memoria persistidas, con instantánea auditable.
- Carga selectiva con cupos detallados/lote y excedente diferido.
- Agregado regional idempotente y aislado por mundo; dos workers concurrentes.
- Producción NPC con insumos, salida, idempotencia y carteras de jugador intactas.
- Gobierno: propuesta, rechazo de aplicación sin aprobación, aplicación única y
  aislamiento por mundo.
- Asesor externo: solo crea propuestas saneadas y pendientes; nunca aprueba.
- Asesor de acción: no puede saltarse la percepción ni el motor determinista.
- Benchmark 24 NPC × 3 ciclos y 50 NPC × 1 ciclo.

Resultado de referencia del 2026-12-09:

```json
{"event":"npc.bench","npcs":24,"cycles":3,"claimed":72,"elapsedMs":1184,"avgDecisionMs":16.44}
{"event":"npc.bench","npcs":50,"cycles":1,"claimed":50,"elapsedMs":904,"avgDecisionMs":18.08}
```

Reproducción aislada:

```bash
npm run build
NPC_BENCH_COUNT=50 NPC_BENCH_CYCLES=3 npm run bench:npc
```

Los tiempos son de un entorno de laboratorio, no una garantía de producción.
La medición incluye transacción, decisión, actualización y outbox.

E2E: `npc-autonomia` se ejecuta en los tres viewports y comprueba lista, API,
ficha seleccionada, HUD y píxeles de la escena. La suite de dos jugadores sigue
pasando. Artefactos: `test:all` en `artifacts/e2e/mxghb0r6_3ppn/` y E2E
final en `artifacts/e2e/mxghb0r6_3ppn/`.

La etiqueta visible coincide con la acción elegida (`Comiendo`, `Descansando`,
`Yendo a …`), no con el nombre de la ranura horaria. El laboratorio verifica esa
correspondencia.

## 9. Configuración

Variables del worker:

| Variable | Defecto | Rango |
|---|---|---|
| `NPC_SIMULATION_ENABLED` | `true` | `true`/`false` |
| `NPC_SIMULATION_CYCLE_MS` | `60000` | 1 s–24 h |
| `NPC_SIMULATION_BATCH` | `20` | 1–500 |
| `NPC_SIMULATION_LEASE_MS` | `30000` | 1 s–10 min |
| `NPC_DETAILED_BUDGET` | `20` | 0–500 |
| `NPC_BATCH_BUDGET` | `20` | 0–500 |
| `NPC_AGGREGATE_ENABLED` | `true` | `true`/`false` |
| `NPC_PRODUCTION_ENABLED` | `true` | `true`/`false` |
| `NPC_GOVERNMENT_ENABLED` | `true` | `true`/`false` |

Un ciclo mayor reduce CPU; uno menor hace el barrio más vivo. El E2E usa 5 s.

## 10. Límites y trabajo pendiente

- **PARTIAL:** los NPC cobran nómina, compran provisiones y producen bienes
  físicos, pero no venden, no fijan precios ni tienen contabilidad de empresa
  completa.
- **PARTIAL:** el pathfinding es de cuadrícula y recalcula por movimiento; no
  cachea rutas ni reserva puertas.
- **IMPLEMENTED + VERIFIED:** población agregada provincial, producción y
  propuestas de gobierno. El agregado no crea posiciones ni NPC visibles.
- **PLANNED:** clima, interiores, vehículos, precios dinámicos, ventas de
  empresa y canales institucionales.
- **PLANNED:** más barrios jugables; la Fase 6 cubre el núcleo de IA y el
  agregado provincial, no la producción de contenido de mapas.
- **BLOCKED:** multijugador masivo y bus distribuido; esta entrega mantiene un
  worker con PostgreSQL y no introduce Redis/Kafka.
- La escena usa geometría vectorial Phaser, no un atlas pixel-art definitivo.
  La dirección visual sigue siendo Costumbrismo Pixel Caribeño; esta iteración
  mejora legibilidad y vida sin fingir assets finales.
