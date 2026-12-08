# Catálogo de servicios

**Fecha:** 2026-12-07.
**Criterio:** solo se marca IMPLEMENTADO lo que tiene código, pruebas y persistencia
verificable. Un documento de diseño no convierte un servicio en implementado.

## 1. Servicios implementados

| Servicio | Paquete / ruta | Persistencia | Pruebas |
|---|---|---|---|
| Runtime (reloj, scheduler, outbox) | `packages/runtime` | `runtime_*` | 74 |
| Kernel (registro, buses, orquestación) | `packages/kernel` | memoria / store inyectable | 9 |
| Identidad y sesiones | `services/api/src/auth.ts` | `account`, `player_session`, `email_token` | 16 auth lab |
| Jugador y personaje | `services/api/src/player-store.ts`, `auth.ts` | `player_state`, `character` | P1/P2 labs |
| Movimiento autoritativo | `services/api/src/movement.ts` | `player_state` | 18 P2 lab |
| Economía (ledger, CADECA, mercados, vivienda) | `packages/economy`, `packages/economy-store` | `economy_*` | 46 economy lab + 17 ledger lab |
| API HTTP | `services/api` | PostgreSQL | 37 |
| Worker de simulación | `services/worker` | PostgreSQL | 11 |
| Web y admin (shell) | `apps/web`, `apps/admin` | API | 16 + 74 |

## 2. Servicios parciales

| Servicio | Qué existe | Qué falta |
|---|---|---|
| Mundo | zona de prueba, posición y reloj | mapa nacional, territorios, localizaciones completas |
| Reloj del mundo | tick entero persistido, epoch y recuperación | pausa persistida por siesta, calendario de presentación |
| Metabolismo | reglas puras de energía/hambre y siesta | tabla de estado, tick de metabolismo, endpoints |
| Gobierno | instituciones, tesorería, impuestos, administración | presupuesto ejecutado, normativas, políticas públicas |
| Motor de reglas | regla económica `economy-v0` versionada y política de activación | motor genérico de políticas y gobierno |
| Auditoría | auditoría administrativa y observabilidad económica | servicio general de acciones y detección de anomalías |
| Cloudflare | documentación y placeholders | `wrangler.toml`, Hyperdrive, preview y despliegue verificado |

## 3. Servicios no implementados

- NPC AI (identidad, memoria, percepción, decisiones, rutinas).
- IA de gobierno y decisiones auditadas.
- Misiones, eventos, encuestas, tutoriales y recompensas.
- Social (relaciones, visitas, reputación, juegos sociales).
- Producción, empresas, nómina y quiebras.
- Vivienda visual (la lógica de compra/venta e impuesto sí existe).
- Pasarela de pagos real (solo adaptadores desactivados por diseño).

## 4. Regla de crecimiento

No se crea una carpeta o proceso vacío para “completar” el catálogo. Un servicio
nuevo requiere:

1. responsabilidad y límites escritos;
2. contrato de entrada/salida;
3. migración propia;
4. pruebas unitarias e integración;
5. eventos publicados/consumidos;
6. health check si es un proceso;
7. revisión de seguridad y licencias.

## 5. Dependencias permitidas

```mermaid
graph TD
  API[services/api] --> ECON[packages/economy-store]
  API --> AUTH[identity]
  ECON --> RULES[packages/economy]
  ECON --> DB[(PostgreSQL)]
  WORKER[services/worker] --> ECON
  WORKER --> RT[packages/runtime]
  API --> RT
  RULES --> DOMAIN[packages/domain]
```

La dirección es siempre hacia reglas puras y contratos; ningún paquete puro
importa Fastify, `pg` ni el worker.
