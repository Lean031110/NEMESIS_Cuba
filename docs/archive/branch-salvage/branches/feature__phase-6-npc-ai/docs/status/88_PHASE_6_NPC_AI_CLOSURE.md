# Fase 6 — Cierre de IA NPC, agregado, producción y gobierno

**Fecha:** 2026-12-10.
**Rama:** `feature/phase-6-npc-ai`, basada en
`feature/notification-system-completion` @ `c7597c2`.
**Base de integración:** `main` @ `cf2d85c`.
**Regla:** una función no se declara VERIFIED por compilar. Cada fila tiene
prueba reproducible y, cuando aplica, PostgreSQL real.

## 1. Alcance cerrado

| Área | Entrega | Evidencia |
|---|---|---|
| Percepción | Observación autoritativa de personas cercanas, eventos y lugar; snapshot por NPC/ciclo | `packages/npc/src/perception.ts`, `npc_perception_snapshot`, laboratorio NPC |
| Memoria | Memoria persistente, decaimiento y límite; se actualiza al observar, no solo al socializar | `observeNpcWorld`, `npc_agent.state.memory`, prueba unitaria y PostgreSQL |
| Decisión determinista | Utilidad, metas, memoria, cooldown, riesgo y desempate estable | `packages/npc/src/engine.ts`, pruebas unitarias |
| Carga selectiva | Cupos detallados/lote por ciclo; prioridad visible/cercano; excedente diferido | `planNpcSimulation`, `NPC_DETAILED_BUDGET`, `NPC_BATCH_BUDGET` |
| Agregado regional | Población provincial, alimento, necesidades promedio, descontento e infraestructura | `npc_region_population`, `npc_aggregate_run`, `advanceAggregateRegion` |
| Producción/empresas | Empresas NPC, inventario físico, transformación de insumos y salida | `npc_enterprise`, `npc_inventory`, `npc_production_run` |
| Gobierno | Propuestas regladas, aprobación/rechazo administrativo y aplicación idempotente | `government_proposal`, `government_decision`, `NpcGovernmentStore` |
| Asesor opcional | Un LLM/asesor solo sugiere; no aprueba, no aplica y no sustituye al motor | `sanitizeAdvisorHint`, `sanitizeAdvisorProposal`, pruebas de asesor malicioso |

## 2. Migración

`db/migrations/0023_npc_phase6.sql` es aditiva sobre 0020–0022:

- `npc_agent.base_simulation_level`.
- `npc_perception_snapshot`.
- `npc_region_population` y `npc_aggregate_run`.
- `npc_enterprise`, `npc_inventory` y `npc_production_run`.
- `government_proposal` y `government_decision`.

No se editó ninguna migración histórica. `npm run test:migrations` valida
`0016 → 0023`, actualización desde 0022 y preservación de NPC/provisión.

## 3. API administrativa

- `GET /worlds/:worldId/admin/npcs/aggregate`
- `GET /worlds/:worldId/admin/npcs/production`
- `GET /worlds/:worldId/admin/government/proposals?status=...`
- `POST /worlds/:worldId/admin/government/proposals/:id/decide`
- `POST /worlds/:worldId/admin/government/proposals/:id/apply`

Todas exigen `ADMIN_TOKEN`; sin él responden 403. El cliente no puede crear
propuestas ni fijar efectos: las propuestas nacen en servidor desde el estado
autoritativo o desde un asesor saneado. Aplicar sin aprobación devuelve 409.

## 4. Configuración del worker

| Variable | Defecto | Rango |
|---|---|---|
| `NPC_DETAILED_BUDGET` | 20 | 0–500 |
| `NPC_BATCH_BUDGET` | 20 | 0–500 |
| `NPC_AGGREGATE_ENABLED` | true | true/false |
| `NPC_PRODUCTION_ENABLED` | true | true/false |
| `NPC_GOVERNMENT_ENABLED` | true | true/false |

Los cupos limitan cuántos NPC individuales se simulan por ciclo. El agregado
regional y la producción tienen ciclos idempotentes propios.

## 5. Verificación

| Prueba | Resultado |
|---|---|
| `packages/npc/tests/phase6.test.ts` | 12/12 PASS |
| `npm run test:npc` | 23/23 PASS (PostgreSQL 17 real) |
| `npm test` | 457 pruebas de workspace PASS |
| `npm run test:migrations` | `0016 → 0023` PASS |
| `npm run test:e2e` | PASS en 360×640, 768×1024 y 1280×720 |
| `npm run demo` | PASS, 23 migraciones |
| `npm ci` | PASS (401 paquetes) |
| `npm run build` | PASS |
| `npm run lint` | PASS |
| `npm run typecheck` | PASS |
| `npm run test:all` | PASS (`TEST_ALL_EXIT=0`) |
| CI GitHub `d37e095` | 12/12 checks PASS |

Cobertura específica del laboratorio NPC:

- Percepción/memoria persistidas y snapshot.
- Carga selectiva con presupuesto y excedente diferido.
- Agregado regional idempotente, concurrente y aislado por mundo.
- Producción NPC idempotente, concurrente y sin tocar carteras de jugador.
- Gobierno: propuesta, rechazo de aplicación sin aprobación, aplicación única,
  aislamiento por mundo.
- Asesor externo: propuestas saneadas y pendientes; nunca aprobadas.
- Asesor de acción: no puede saltarse la percepción ni el motor.
- Fencing de leases y dead-letter siguen pasando.

## 6. Límites que permanecen

- Los NPC producen bienes físicos, pero no venden, no fijan precios ni llevan
  contabilidad de empresa completa.
- El agregado es provincial; no crea posiciones ni NPC visibles.
- No se añadieron barrios jugables nuevos; eso pertenece a contenido de mundo.
- El pathfinding sigue siendo de cuadrícula y sin caché de rutas.
- El asesor LLM es un puerto opcional; no se configuró un proveedor externo en
  esta entrega y nunca tiene autoridad.
- El WebSocket y el worker siguen siendo de una instancia; no hay bus
  distribuido.
