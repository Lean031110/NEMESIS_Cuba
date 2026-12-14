# Grafo de dependencias y comunicación

## 1. Dependencias de paquetes

```mermaid
graph TD
  domain["@nemesis/domain<br/>reglas puras"]
  economy["@nemesis/economy<br/>ledger, CADECA, mercados"]
  store["@nemesis/economy-store<br/>PostgreSQL"]
  world["@nemesis/economy-world<br/>producción, empresas, hogares"]
  game["@nemesis/game-store<br/>reloj, vida, auditoría"]
  runtime["@nemesis/runtime<br/>reloj, scheduler, outbox"]
  kernel["@nemesis/kernel<br/>registro y buses"]
  api["@nemesis/api<br/>Fastify"]
  worker["@nemesis/worker<br/>bucle de simulación"]

  economy --> domain
  store --> economy
  world --> store
  world --> economy
  world --> runtime
  store --> runtime
  game --> domain
  api --> store
  api --> world
  api --> game
  api --> runtime
  api --> kernel
  worker --> store
  worker --> world
  worker --> runtime
  worker --> kernel
  kernel --> runtime
```

No hay dependencias circulares. `domain` y `economy` no conocen `pg`, Fastify ni
el worker.

## 2. Dependencias de datos

```mermaid
erDiagram
  ACCOUNT ||--o{ PLAYER_SESSION : owns
  ACCOUNT ||--|| CHARACTER : has
  CHARACTER ||--|| PLAYER_STATE : state
  WORLD ||--o{ ECONOMY_ACCOUNT : contains
  ECONOMY_LEDGER_BOOK ||--o{ ECONOMY_ACCOUNT : groups
  ECONOMY_JOURNAL ||--o{ ECONOMY_POSTING : lines
  ECONOMY_ACCOUNT ||--o{ ECONOMY_POSTING : receives
  ECONOMY_JOURNAL ||--|| ECONOMY_OPERATION : idempotency
  WORLD ||--|| ECONOMY_WORLD_BOOTSTRAP : marker
  WORLD ||--|| GAME_WORLD_CLOCK : clock
  CHARACTER ||--|| GAME_CHARACTER_LIFE : life
  WORLD ||--o{ GAME_AUDIT_LOG : audit
  WORLD ||--o{ RUNTIME_EVENTS : emits
  WORLD ||--o{ GAME_RELATIONSHIP : hosts
  WORLD ||--o{ GAME_POLICY : governs
```

Las claves foráneas y los triggers mantienen la coherencia. El saldo es una
proyección; la fuente de verdad son los asientos.

## 3. Orden de una operación económica

1. La API autentica y deriva `player_id` de la sesión.
2. El servicio valida la regla pura (`packages/economy`).
   La economía nacional viva (`packages/economy-world`) usa el ledger de
   `economy-store` como única autoridad de saldos y añade inventario,
   producción, empresas, hogares, logística e indicadores.
3. `EconomyStore` abre transacción y bloquea cuentas en orden estable.
4. Inserta diario y asientos; valida cuadre por moneda.
5. Actualiza saldos con guarda de no-negativo.
6. Guarda la operación con clave de idempotencia del actor.
7. `COMMIT`; los triggers diferidos comprueban cuadre, inmutabilidad y
   reconciliación.
8. La respuesta se devuelve; un reintento con la misma clave devuelve la
   respuesta guardada sin reejecutar.

## 4. Eventos

| Evento | Productor | Consumidor | Garantía |
|---|---|---|---|
| `economy.state_market.restock_decided` | worker | outbox / auditoría | clave de evento única |
| `economy.cadeca.rate_reviewed` | worker | outbox / auditoría | versión de regla |
| `economy.treasury.period` | worker | ledger | período del mundo |
| `economy.world.daily` | worker | economía viva | ciclo y fecha programados; reintento idempotente |

Los eventos llevan `correlationId`, tipo, versión, origen y clave de
deduplicación. Un consumidor debe ser idempotente; el outbox se reclama con
lease y se reintenta con backoff.

## 5. Dónde no se usa el bus

Las operaciones que mueven dinero o existencias usan **una transacción directa**.
No se sustituye atomicidad por eventualidad. Los eventos describen hechos ya
confirmados, no autorizan el movimiento.

## Grafo de arranque del kernel (2026-12-08)

```mermaid
flowchart TD
  DB[database] --> ID[identity]
  DB --> EC[economy]
  DB --> POL[policies]
  ID --> SOC[social]
  EC --> GAME[game]
  GAME --> NPC[npc]
  GAME --> MIS[missions]
  GAME --> EVT[events]
```

`Kernel.start()` recorre este grafo en orden topológico y detiene los módulos
en orden inverso. Un fallo de arranque revierte los módulos ya iniciados y deja
el diagnóstico en `/health/kernel`. La API no importa los stores de cada
dominio para arrancarlos: solo inyecta los servicios ya construidos.

## Chat

```mermaid
graph TD
  API[services/api] --> CHAT[services/api/src/chat.ts]
  CHAT --> GS[packages/game-store/src/chat.ts]
  GS --> DB[(PostgreSQL)]
  GS --> AUDIT[game_audit_log]
  CHAT --> WS[WebSocket en memoria]
```

El chat no depende de economía, NPC ni LLM. La pertenencia y el bloqueo se
validan contra `chat_*` y `game_relationship`. El hub WebSocket es una capa de
notificación; la fuente de verdad es PostgreSQL.
