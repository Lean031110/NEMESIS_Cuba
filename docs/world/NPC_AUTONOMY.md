# Autonomía NPC y barrio jugable

**Estado:** IMPLEMENTED + VERIFIED (2026-12-09)
**Rama:** `feature/notification-system-completion`
**Base:** `main` @ `38f53d2`
**Evidencia:** `tools/npc-lab/run.mjs` (13 pruebas PostgreSQL, incluidas
fencing y dead-letter), `tools/e2e/run.mjs` y
`artifacts/e2e/mxg8ge9n_e22t/` de la ejecución final.

Este documento describe la simulación autónoma del primer barrio. No promete
población nacional ni economía NPC: esas capas siguen PLANNED. El cliente
dibuja y transmite intenciones; el servidor decide y persiste.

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
| Agregado nacional | PLANNED | Población por ciudad/sector; no se inventa en esta entrega. |

La cola programa todos los NPC activos. La API pública filtra `visible = true`
para no exponer población de relleno.

## 3. Modelo de datos

Migraciones aditivas `db/migrations/0020_npc_autonomy.sql` y
`db/migrations/0021_npc_lease_fencing.sql`:

| Tabla/columna | Función |
|---|---|
| `npc_agent.position_x/y` | Posición confirmada para dibujar; no se acepta del cliente. |
| `npc_agent.activity_kind/label/started/ends` | Actividad visible y ventana temporal. |
| `npc_agent.routine_id/version`, `simulation_level`, `visible` | Agenda y nivel de detalle. |
| `npc_agent.metadata` | Marca `testOnly`, barrio y datos operativos no sensibles. |
| `npc_routine` | Definición versionada de la agenda por mundo/NPC. |
| `npc_provision` | Alimento disponible para la decisión de hambre. No es ledger económico. |
| `npc_simulation_run` | Cola durable, idempotente y auditable por `(world_id, npc_id, cycle_key)`. |
| `npc_simulation_run.lease_token` | Identidad única de cada reclamación; impide que un worker con lease vencido confirme o sobrescriba el trabajo de otro. |
| `npc_activity_event` | Evento de dominio durable con clave única por ciclo. No altera `runtime_events`. |
| `npc_decision_log` | Decisión y percepción resumida ya existente; se sigue usando. |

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
- La capacidad económica se declara explícitamente. Hoy `moneyMinor: null` y
  `capabilities.money: false`: los NPC **no compran**. No se inventan saldos ni
  se toca el ledger. Una compra NPC futura exige una cuenta económica real.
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

### Cercado de leases (migración 0021)

La cola usa un token por reclamación, no solo el nombre del worker. El nombre
puede repetirse entre procesos o tras un reinicio; el token no. La prueba
`un worker con lease vencido no confirma ni sobrescribe el trabajo de otro`
fuerza la expiración mientras el primer worker sigue ejecutando y comprueba que
su intento de finalizar devuelve `fenced`, que el NPC conserva el estado del
worker nuevo y que la cola no duplica el ciclo. `un lease vencido en el último
intento pasa a dead, no queda en failed eterno` cubre la recuperación final.

## 6. Integración con eventos y dominios

- **Mundo/worker:** `npc.activity.executed` se publica en `runtime_outbox` y se
  persiste en `npc_activity_event`.
- **Notificaciones:** el centro de notificaciones no consume aún actividad NPC.
  Los avisos que un NPC pudiera originar en el futuro deben pasar por el
  dispatcher de notificaciones y resolver destinatarios en servidor.
- **Economía:** no integrada. `npc_provision` es ficción de consumo, no un
  asiento contable. Compras, ventas y salarios NPC quedan PLANNED y requieren
  ledger propio.
- **Chat:** no se crean conversaciones para NPC. No hay mensajes artificiales.
- **Instituciones:** no existe todavía una entidad de institución en el dominio
  actual; no se inventan canales.

## 7. API y frontend

### API

- `GET /worlds/:worldId/npcs` devuelve solo NPC visibles con:
  `npcId`, `displayName`, `locationId`, `positionX/Y`, `activityKind`,
  `activityLabel`, `activityStartedMs`, `activityEndsMs`, `routineId`,
  `routineVersion`, `simulationLevel`, `visible`, `updatedAtMs`.
- `GET /worlds/:worldId/admin/npcs/simulation?limit=N` exige administración.
  Devuelve contadores de cola y ejecuciones recientes. Si no hay autonomía
  cableada responde `503 simulation_unavailable`.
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
- Ledger/economía sin cambios.
- Benchmark 24 NPC × 3 ciclos y 50 NPC × 1 ciclo.

Resultado de referencia del 2026-12-09:

```json
{"event":"npc.bench","npcs":24,"cycles":3,"claimed":72,"elapsedMs":219,"avgDecisionMs":3.05}
{"event":"npc.bench","npcs":50,"cycles":1,"claimed":50,"elapsedMs":131,"avgDecisionMs":2.61}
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
pasando. Artefacto final: `artifacts/e2e/mxflfloe_d12v/`.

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

Un ciclo mayor reduce CPU; uno menor hace el barrio más vivo. El E2E usa 5 s.

## 10. Límites y trabajo pendiente

- **PARTIAL:** los NPC no pagan, no compran, no trabajan en economía real y no
  tienen inventario económico. Solo consumen `npc_provision` ficticio.
- **PARTIAL:** el pathfinding es de cuadrícula y recalcula por movimiento; no
  cachea rutas ni reserva puertas.
- **PLANNED:** población agregada nacional, clima, interiores, vehículos y
  economía NPC.
- **PLANNED:** canales institucionales y notificaciones originadas por NPC.
- **BLOCKED:** multijugador masivo y bus distribuido; esta entrega mantiene un
  worker con PostgreSQL y no introduce Redis/Kafka.
- La escena usa geometría vectorial Phaser, no un atlas pixel-art definitivo.
  La dirección visual sigue siendo Costumbrismo Pixel Caribeño; esta iteración
  mejora legibilidad y vida sin fingir assets finales.
