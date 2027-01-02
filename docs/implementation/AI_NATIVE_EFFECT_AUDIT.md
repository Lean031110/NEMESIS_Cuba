# Auditoría de efectos económicos de las inteligencias nativas

**Objetivo:** comprobar que ninguna inteligencia simulada crea dinero, saldos,
precios o inventario fuera del ledger autoritativo. Las excepciones son los
servicios que ejecutan una operación económica real y quedan marcadas abajo.

## 1. Matriz de autoridad

| Superficie | Escribe | ¿Ledger? | Límite explícito | Evidencia |
| --- | --- | --- | --- | --- |
| Diálogo NPC (`packages/game-store/src/npc-dialogue.ts`) | sesión y turno con IDs, no texto | No | No decide precio, saldo ni permisos. | `tools/dialogue-lab/run.mjs`; pruebas de API |
| Vínculos NPC (`npc-social.ts`, `@nemesis/npc`) | `npc_social_bond`, `npc_social_encounter` | No | Solo relaciones; no paga favores. | `tools/dialogue-lab/run.mjs`, pruebas de paquete |
| Narrativa (`@nemesis/narrative`, 0035) | `world_narrative_state`, `world_storylet_log`, outbox | No | Publica una historia; no concede bienes. | `tools/world-lab/run.mjs` |
| Seguridad (`world-safety.ts`, 0036) | `world_safety_heartbeat` | No | Observa el worker; no sanciona ni paga. | `tools/world-lab/run.mjs` |
| Mercado NPC (`npc-market.ts`, 0037) | `npc_market_quote`, `npc_provision.unit_price_minor` | No | Cotiza y aplica precio de provision; no crea asientos. | `tools/world-lab/run.mjs` |
| Estado virtual (`state-intelligence.ts`, 0038) | solicitudes, ciclos, legitimidad | No | Planifica y decide cola; no debita la Tesorería. | `tools/world-lab/run.mjs` |
| Hogares (`npc-household.ts`, 0039) | `npc_household`, `npc_household_member` | No | Agrupa NPC; no paga salarios. | `tools/world-lab/run.mjs` |
| Empleo (`npc-economy.ts`, 0039) | `economy_employment`, turnos | No por sí mismo | La nómina real la ejecuta `EconomyWorldStore`/`EconomyStore`. | `tools/world-lab/run.mjs` |
| Compras y salarios NPC (`npc-economy.ts`) | `economy_journal`, `economy_posting`, carteras, provisión | **Sí, real** | Solo por los servicios económicos; claves idempotentes y `FOR UPDATE`. | `tools/world-lab/run.mjs`, `tools/economy-core`, `tools/economy-world` |

## 2. Comprobaciones ejecutables

- `tools/world-lab/run.mjs` compara asientos antes/después de mercado y Estado;
  ahora también antes/después de narrativa y seguridad, y al final exige cero
  divergencias en `economy_ledger_reconciliation` y
  `economy_inventory_lot_reconciliation`.
- `tools/economy-core/run.mjs` prueba idempotencia de transferencias, misma
  clave con distinto contenido, concurrencia, y que **dos actores distintos**
  pueden usar la misma clave sin colisión.
- `tools/economy-world/run.mjs` cubre nómina, compras, reservas y concurrencia
  con conciliación de ledger e inventario.
- `tools/migration-reconcile/run.mjs` comprueba que la actualización desde la
  base viva no altera posición, ruta, presencia ni datos NPC.

## 3. Corrección de ledger

`EconomyStore#postBootstrapJournal` comprobaba la idempotencia solo por
`world_id + idempotency_key`. La unicidad real es por
`world_id + actor_id + idempotency_key` desde 0006. La consulta ahora incluye
`actor_id = 'system-bootstrap'`, de modo que un diario de otro actor con la
misma clave no puede hacer que el bootstrap omita su asiento inicial.

## 4. Límites

- El Estado virtual **no ejecuta** sanciones, subsidios ni pagos; solo produce
  decisiones y presupuestos observables.
- El mercado NPC **no** sustituye al ledger; cambia el precio de una provisión
  existente dentro de la transacción del servicio.
- Las compras contextuales sí mueven dinero real; por eso están cubiertas por
  el ledger, claves idempotentes y pruebas de concurrencia.
- La UI de diálogo no está anunciada en `/juego`; su contrato está en
  `docs/architecture/NPC_DIALOGUE_UI_CONTRACT.md`.
