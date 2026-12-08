# Arquitectura del sistema — NÉMESIS CUBA

**Estado:** backend modular verificable en la rama `integration/verified-backend-foundation`.
**Fecha:** 2026-12-07.
**Alcance:** infraestructura lógica y operativa; no incluye el mundo visual final.

## 1. Decisión de arquitectura

El backend es un **monolito modular** desplegable como una unidad (API + worker), con
dominios separados por paquetes, contratos explícitos y persistencia delimitada. No se
introducen microservicios de red mientras no exista una necesidad demostrada: la
transacción contable y la coherencia del mundo exigen atomicidad local.

Cada dominio puede independizarse después porque:

- no importa tablas de otro dominio, solo sus contratos o el ledger;
- publica y consume eventos versionados;
- tiene pruebas propias;
- su persistencia está en migraciones identificables.

## 2. Estructura real del repositorio

```
NEMESIS_Cuba/
├── apps/
│   ├── web/                 # shell React/Vite (no es el juego visual final)
│   └── admin/               # panel administrativo mínimo
├── packages/
│   ├── runtime/             # reloj, scheduler durable, outbox/inbox, migrador, RNG
│   ├── kernel/              # registro, buses, orquestador, health, ciclo de vida
│   ├── domain/              # reglas puras (vida, siesta, movimiento, identidad)
│   ├── contracts/           # contratos compartidos
│   ├── config/              # validación de configuración
│   ├── economy/             # reglas económicas puras (ledger, CADECA, mercados)
│   ├── economy-store/       # implementación PostgreSQL del servicio económico
│   ├── game-store/          # reloj, vida/siesta, inventario y auditoría
│   └── npc/                 # motor determinista de decisiones
├── services/
│   ├── api/                 # Fastify: auth, movimiento, economía, vida, admin, salud
│   └── worker/              # bucle de simulación, outbox, ciclos económicos
├── db/migrations/           # 0001..0011
├── tools/                   # laboratorios PostgreSQL, E2E, seguridad, CI
├── docs/                    # arquitectura, auditoría, operaciones, pruebas
├── .github/workflows/       # CI y laboratorios
└── docker-compose.yml
```

## 3. Flujo de una operación

```mermaid
sequenceDiagram
  participant C as Cliente
  participant A as API Fastify
  participant K as Kernel/dominio
  participant DB as PostgreSQL
  participant W as Worker
  C->>A: POST /worlds/:w/economy/...
  A->>A: autentica sesión y deriva player_id
  A->>K: valida reglas puras (sin confiar en el cliente)
  K->>DB: BEGIN; bloquea cuentas; inserta diario y asientos
  DB-->>K: triggers diferidos validan cuadre e inmutabilidad
  K->>DB: actualiza saldos y guarda operación idempotente
  K->>DB: COMMIT
  DB-->>A: vista de respuesta
  A-->>C: 200/4xx con código estable
  W->>DB: reclama trabajos, publica outbox, aplica ciclos
```

## 4. Capas

| Capa | Responsabilidad | No debe hacer |
|---|---|---|
| `packages/domain` | reglas puras de vida, siesta, movimiento | SQL, HTTP, reloj de pared |
| `packages/economy` | doble partida, CADECA, mercados, impuestos, dinero exacto | persistencia, red |
| `packages/economy-store` | transacciones, bloqueos, idempotencia, reconciliación | decidir reglas de producto |
| `packages/runtime` | reloj persistente, scheduler, outbox/inbox, migraciones | lógica de juego |
| `packages/kernel` | registro, dependencias, buses, ciclo de vida, health | lógica de negocio |
| `services/api` | contratos HTTP, auth, autorización, errores | cálculos económicos propios |
| `services/worker` | ticks, ciclos, outbox, recuperación | exponer HTTP |

## 5. Persistencia

PostgreSQL es la fuente de verdad. Neon es una opción de despliegue, no un requisito:
la cadena `DATABASE_URL` es portable y el entorno local usa PostgreSQL 17/18 real.

Migraciones actuales:

| Versión | Contenido |
|---|---|
| 0001 | runtime: reloj, scheduler, outbox/inbox, checkpoints |
| 0002 | lease durable del outbox |
| 0003 | estado de jugador y movimiento |
| 0004 | identidad, cuentas, sesiones, tokens |
| 0005 | núcleo económico: instituciones, libros, cuentas, diarios, asientos, mercados, CADECA, tesorería |
| 0006 | endurecimiento contable: inmutabilidad, cuadre, reconciliación, marca de bootstrap, idempotencia por actor |
| 0007 | núcleo lúdico: reloj del mundo, vida/siesta por personaje y auditoría general |
| 0008 | NPC: estado persistente y registro inmutable de decisiones |
| 0009 | misiones: definiciones y reclamos idempotentes con recompensa contabilizada |
| 0010 | social: relaciones unidireccionales y auditadas |
| 0011 | políticas: versiones, prioridad, condiciones y traza |
| 0012 | reloj del personaje: offset de siesta acumulado |
| 0013 | política aplicada: `effective_to` y traza durable |
| 0014 | red social: perfiles, solicitudes bilaterales y visitas |

## 6. Comunicación

- **Llamadas directas** dentro de una transacción para dinero y existencias.
- **Eventos internos** para hechos del mundo (por ejemplo, decisión de reposición).
- **Outbox durable** en PostgreSQL para efectos que deben sobrevivir a caídas.
- **Scheduler durable** por tick; los trabajos se reclaman con lease.
- No hay broker externo. Añadirlo exige una necesidad medida y un diseño de
  consistencia explícito.

## 7. Despliegue

- Local: Docker Compose con PostgreSQL + API + worker.
- Producción objetivo: PostgreSQL gestionado (Neon u otro compatible), backend
  Fastify en contenedor/VM y Worker de borde para assets y proxy `/api`. Hyperdrive
  solo se evaluará si el backend se migra a Workers. Ver
  `docs/operations/CLOUDFLARE_DEPLOYMENT.md`.
- La API no se despliega en un runtime que no soporte TCP a PostgreSQL sin un
  adaptador oficial verificado.

## 8. Límites conocidos

- No existe mapa nacional completo ni producción empresarial completa.
- La siesta de 30 s está persistida por personaje y no detiene el reloj global;
  el offset se recupera tras reiniciar.
- NPC, misiones, eventos, políticas y red social tienen backend funcional; feed,
  grupos, chat, fiestas y dominó siguen pendientes.
- El kernel arranca y detiene módulos reales, pero los dominios todavía usan
  llamadas directas al store; la migración a eventos es incremental.

## Aplicación de políticas y cierre de integridad (2026-12-08)

`PolicyGate` (`@nemesis/game-store`) implementa el puerto `PolicyGate` de
`@nemesis/economy-store`. La economía evalúa las políticas activas **dentro de
la misma transacción** que el diario para `economy.transfer`,
`economy.state_market.buy`, `economy.cadeca.convert` y
`economy.revolico.buy`. Una decisión `deny` revierte la operación con
`policy_denied`; la traza se escribe en `game_policy_decision` para que
sobreviva al rollback.

El grafo de dependencias no tiene ciclos:

`economy-store` → `@nemesis/economy` (reglas y errores)
`game-store` → `economy-store` (solo el tipo del puerto) y `@nemesis/policy`
`services/api` → `game-store`, `economy-store`, `@nemesis/economy`

La API y el worker comparten la misma regla económica y el mismo checksum de
bootstrap. El worker sigue siendo el único proceso que avanza el reloj.
