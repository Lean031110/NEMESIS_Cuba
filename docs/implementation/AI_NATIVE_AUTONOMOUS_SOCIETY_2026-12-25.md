# Sociedad autónoma NPC — empleo, hogares y compras

**Fecha:** 2026-12-25
**Rama:** `feat/ai-native-intelligences-2026-12-25`
**SHA de código verificado:** `fec075fefaa89e540b7ccc87ad6c8d734f18c390`
**Regla:** cero LLM, modelos generativos, embeddings, RAG o servicios externos de inferencia.

## 1. Alcance entregado

Esta fase conecta a los habitantes del primer barrio con la economía nacional
sin crear un ledger paralelo. El NPC sigue siendo la unidad autónoma, pero su
trabajo, su salario y su compra de alimentos pasan por las tablas y asientos
que ya existen.

| Requisito | Implementación | Evidencia |
|---|---|---|
| Empleo formal de NPC | `servicios_barrio` y cuatro puestos `job-barrio-*` en `packages/economy-world/src/catalog.ts`; vinculación idempotente y bloqueo de la última plaza en `NpcEconomyStore.ensureEmployment` | `tools/world-lab/run.mjs`: 4 empleos activos y dos workers concurrentes cubren una sola plaza |
| Nómina real | `EconomyWorldStore.runPayrollCycle` paga a los empleados; `NpcEconomyStore.payDailyWages` excluye a quien ya tiene empleo para no duplicar | `world-lab`: 4 líneas de nómina NPC y cartera de Marta > 5 000 |
| Hogares persistidos | `npc_household` y `npc_household_member`; `NpcHouseholdStore` y semilla de dos hogares | `world-lab`: 2 hogares y 3 miembros en el hogar de Marta |
| Turnos de trabajo | `npc_work_shift` ligado a `economy_employment`, `job_id` y `company_id` | `world-lab`: turno de Marta con `job-barrio-bodega` |
| Compra contextual | Acción `npc.buy:<producto>` cuando hay hambre, no hay comida, hay dinero y el NPC está en bodega o mercado; clave de compra única | `world-lab`: compra, descuento exacto de cartera, stock en inventario y dos compradores concurrentes dejan una sola compra |
| Observabilidad | `NpcAutonomyStore.worldOverview` y `GET /worlds/:worldId/admin/world/overview` | `services/api/src/npc.test.ts` y `world-lab` |
| Consulta de hogar | `GET /worlds/:worldId/npcs/:npcId/household` con sesión y aislamiento de mundo | `services/api/src/npc.test.ts` |

## 2. Algoritmos deterministas

### 2.1 Asignación de empleo

`NPC_JOB_ASSIGNMENTS` es un mapa escrito y versionado de NPC a puesto. La
inserción bloquea la fila de `economy_job` con `FOR UPDATE`, vuelve a contar las
posiciones activas y solo inserta si quedan plazas. Dos workers concurrentes no
pueden superar `job.positions`. La clave única
`(world_id, job_id, worker_kind, worker_id)` impide duplicados. Después se
recalcula `filled` y el estado del puesto desde las filas reales.

No hay azar, subasta ni recomendación generativa. Si el catálogo nacional no
está sembrado, no se crea nada y el NPC conserva el estipendio existente.

### 2.2 Nómina sin doble pago

`payDailyWages` consulta primero los empleos NPC activos. Solo paga el
estipendio diario a quien no tiene empleo. La nómina nacional se liquida por
`economy_payroll_run` y `economy_payroll_line`; el laboratorio comprueba que
una segunda llamada no vuelve a pagar.

### 2.3 Turno de trabajo

Cuando el decisor elige `work`, la misma transacción de la acción inserta un
turno con:

- `cycle_key` idempotente por NPC y ciclo;
- `place_id` del lugar real;
- `employment_id`, `job_id` y `company_id` si existe vínculo laboral;
- minutos de la acción y `occurred_at_ms` del reloj del mundo.

La tabla tiene `UNIQUE (world_id, npc_id, cycle_key)`, de modo que un reintento
no duplica el turno.

### 2.4 Compra contextual

La percepción solo ofrece `npc.buy:<producto>` cuando se cumplen todas las
condiciones:

1. stock total de provisiones igual a cero;
2. cartera con saldo suficiente para el precio unitario;
3. lugar actual de tipo `bodega` o `mercado`.

La ejecución llama a `buyProvisionsInTransaction` dentro de la transacción del
NPC. Esa función bloquea la cartera, comprueba idempotencia, valida el asiento
con `validateJournal`, descuenta el saldo, acredita el mercado estatal, inserta
`npc_purchase` con `ON CONFLICT` y solo entonces suma la provisión. Un fallo en
cualquier paso revierte todo; dos compradores del mismo ciclo no duplican
provisión ni asiento.

## 3. Migraciones

- `0039_npc_employment_households.sql`: hogares, miembros y turnos. Es aditiva
  sobre `0030_economy_production.sql` y `0022`.
- `0040_npc_activity_buying.sql`: amplía `activity_kind` con `buying` para que
  la actividad visible no mienta durante una compra.

Las migraciones históricas no se reescribieron. `tools/migrations/run.mjs`
deferió `0039` y `0040` para que la prueba de actualización desde datos
anteriores conserve el orden correcto.

La secuencia frente a PR #139 está ensayada, no aplicada: #139 primero
(0033/0034) y esta rama renumeraría en una PR posterior solo las migraciones
no aplicadas a 0035–0042. `npm run test:migration-reconcile` prueba esa
secuencia con datos sintéticos, checksums y rollback, y no toca `main`. Detalle
completo en `docs/implementation/MIGRATION_SEQUENCE_139_142.md`.

## 4. Pruebas ejecutadas

```bash
npm run typecheck
npm run lint
npm run format:check:all
npm test
npm test -w @nemesis/npc
npm test -w @nemesis/api
npm run test:economy-world
npm run test:migrations
npm run test:migration-reconcile
npm run test:portal
npm run test:world-lab
npm run test:dialogue-lab
npm run test:e2e
npm run test:admin-ui
npm run design:check
```

Resultados relevantes:

- `@nemesis/npc`: 43 pruebas correctas, incluida la nueva prueba de compra
  contextual con y sin dinero.
- `@nemesis/api`: 171 pruebas correctas, incluidas las rutas de hogar,
  resumen autónomo, diálogo y presencia.
- `economía nacional viva`: 28/28.
- Migraciones: `0016 → 0040`, reconciliación legado y secuencia #139 → #142
  correctas.
- Mundo autónomo: reloj, 6 NPC, presupuesto adaptativo, reanudación durable,
  vínculos, narrativa, mercado, Estado y seguridad sin jugadores; el Estado no
  añade asientos, la conciliación final de ledger e inventario queda en cero y
  las carreras de empleo/compra quedan cubiertas.
- Economía: `48/48` pruebas, incluida la colisión de clave entre actores y un
  diario intruso con la clave de bootstrap que no suprime la emisión inicial.
- Diálogo: 13 pruebas de API y laboratorio real con presencia dentro/fuera del
  radio, existencias de mercado y vacantes reales.
- Portal: 18/18.
- Diseño: tokens y entrypoints compartidos verificados.

## 5. Límites de esta fase

- El empleo individual cubre a los cuatro NPC con puesto escrito. Los otros dos
  conservan estipendio hasta que exista un catálogo de empleo más amplio.
- Los hogares son unidades domésticas persistidas; todavía no hay transferencias
  automáticas de dinero entre miembros ni presupuesto familiar compartido.
- La compra contextual ocurre en bodega o mercado. Un NPC que nunca visita esos
  lugares no compra en esta fase.
- El resumen autónomo es de lectura administrativa; no ejecuta sanciones ni
  cambia reglas.
- La autorización/rollback de políticas NGE, las recompensas narrativas y un
  fondo familiar compartido requieren decisión del propietario y no se simulan.
- No se añadió ninguna dependencia de inferencia.
