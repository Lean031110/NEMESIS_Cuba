# Matriz de trazabilidad — inteligencias nativas AI-001

**Regla:** cero LLM, modelos generativos, embeddings, RAG o servicios externos de inferencia.
**Base:** rama `feat/ai-native-intelligences-2026-12-25`.
**Evidencia:** comandos ejecutados sobre PostgreSQL 17 real y el SHA de código `27203c517c8c2f2e3657bd9fd21d13de49070419`.

| # | Requisito | Código | Pruebas | Estado | Dependencia | Cambio |
|---|---|---|---|---|---|---|
| 1 | Prohibición total de inferencia externa | No hay SDK, clave, proveedor ni cliente de inferencia; `docs/architecture/AI_ARCHITECTURE.md` fija AI-001 | `npm run test:tools` (escaneo de secretos), revisión de dependencias | Cumplido | Ninguna | Documento corregido para eliminar el adaptador LLM opcional |
| 2 | Conversación escrita, intents, variantes, contexto y transiciones | `packages/dialogue`, `packages/game-store/src/npc-dialogue.ts`, `services/api/src/dialogue.ts`, `services/api/src/dialoguePresence.ts` | 66 pruebas de diálogo + 13 de API + `test:dialogue-lab` | Implementado y probado; UI de `/juego` pendiente | PostgreSQL, contenido versionado, presencia autoritativa | Ruta cableada en `server.ts`; existencias de mercado, vacantes y plaza real; PR #139 no aporta catálogo compatible |
| 3 | Comportamiento NPC, necesidades y metas | `packages/npc`, `packages/priority` | 43 + 11 | Implementado y probado | Dominio y runtime | Se añadió la acción contextual `npc.buy` al decisor existente |
| 4 | Percepción y conocimiento acotado | `packages/npc/src/knowledge.ts` | Incluido en 43 | Implementado y probado | Mundo autoritativo | Sin reconstrucción |
| 5 | Memoria episódica y privacidad | `packages/npc/src/episodic.ts` | Incluido en 43 | Implementado y probado | PostgreSQL | Sin reconstrucción |
| 6 | Relaciones sociales verificadas | `packages/npc/src/bonds.ts`, `packages/game-store/src/npc-social.ts` | 43 + laboratorio de mundo | Implementado y probado | Acciones NPC y eventos | Sin reconstrucción |
| 7 | Economía inteligente sin ledger paralelo | `packages/economic-intelligence`, `packages/game-store/src/npc-market.ts`, `packages/game-store/src/npc-economy.ts`, `packages/economy-world/src/merchant.ts` | 7 + 12 + 28 de economía nacional + laboratorio de mundo | Implementado y probado | `npc_provision`, `npc_purchase`, `economy_state_product`, `economy_employment`, `economy_payroll_*` | `FOR UPDATE` en la última plaza; compra y diario idempotentes; compra contextual y nómina sin doble pago |
| 8 | Estado virtual: servicios, cola, políticas y legitimidad | `packages/state-intelligence`, `packages/game-store/src/state-intelligence.ts` | 14 + laboratorio de mundo + API | Implementado y probado; autorización/rollback bloqueado | PostgreSQL; Tesorería solo como presupuesto declarado | `world-lab` compara asientos antes/después; no se simula gasto ni rollback |
| 9 | Narrativa dinámica por storylets escritos | `packages/narrative`, `packages/game-store/src/narrative-store.ts`, `services/worker/src/narrative.ts` | 9 + laboratorio de mundo | Implementado y probado | Estado narrativo durable | Sin reconstrucción |
| 10 | Seguridad y detección de anomalías | `packages/safety`, `packages/game-store/src/world-safety.ts` | 7 + laboratorio de mundo + API | Implementado y probado | Cola, reloj, narrativa y heartbeat | Migración `0036_world_safety_heartbeat.sql`; alertas explicables |
| 11 | Optimización por niveles y presupuesto | `packages/simulation-budget`, `packages/game-store/src/npc-autonomy.ts` | 8 + laboratorio de mundo | Implementado y probado | Cola durable y reloj | `scheduleDue` asigna detallado/lote/agregado y promociona urgencias |
| 12 | Mundo autónomo sin jugadores | `services/worker/src/main.ts`, `packages/game-store/src/npc-autonomy.ts`, `packages/game-store/src/npc-economy.ts`, `packages/game-store/src/npc-household.ts` | `npm run test:world-lab` | Implementado y probado | PostgreSQL 17, migraciones | Worker late, recotiza, ejecuta Estado, evalúa seguridad, emplea NPC, registra hogares y turnos y compra provisiones |
| 13 | Superficies autenticadas de lectura y diálogo | `services/api/src/npc.ts`, `services/api/src/dialogue.ts`, `services/api/src/dialoguePresence.ts`, `services/api/src/server.ts` | 171 pruebas API | Implementado y probado | Sesión de jugador o administración; presencia para diálogo | `GET /market/quotes`, `GET /admin/state`, `GET /admin/npcs/safety`, `GET /npcs/:npcId/household`, `GET /admin/world/overview`, rutas de diálogo |
| 14 | Migraciones aditivas y compatibilidad | `db/migrations/0033..0040`, `tools/migrations/run.mjs` | `npm run test:migrations` | Implementado en rama; orden bloqueado | Migraciones históricas intactas; conflicto con PR #139 | No se reescribió historial aplicado; `0039` y `0040` se difieren en la prueba; el orden `0033/0034` debe acordarse |
| 15 | Revisión de PR #139 sin fusionar | `docs/implementation/AI_NATIVE_IMPLEMENTATION_STATUS.md` §7 | Inspección de 138 archivos y del proveedor de diálogo | Revisado, no reutilizado | PR #139 Draft | Sin fusión; migraciones `0033/0034` de esa PR no se usan |
| 16 | Sociedad autónoma: empleo, hogares, turnos y compras | `packages/economy-world/src/catalog.ts`, `packages/game-store/src/npc-economy.ts`, `packages/game-store/src/npc-household.ts`, `packages/game-store/src/npc-autonomy.ts`, `packages/npc/src/routine.ts` | `npm run test:world-lab`, 28 de economía nacional, 43 de NPC, 171 de API | Implementado y probado | `economy_job`, `economy_employment`, `npc_household`, `npc_work_shift`, `npc_purchase` | Empleo y compra con carreras cubiertas; nómina sin doble pago, turnos y compra contextual |

## Límites

- El Estado virtual no debita el ledger: planifica y decide; la ejecución del gasto pertenece a los servicios dueños y a autorización humana. La autorización/rollback de políticas no se simula y queda bloqueada por decisión del propietario.
- La narrativa no concede recompensas; los storylets escriben beats y outbox. Las recompensas exigen autorización del servicio dueño.
- Los hogares no comparten saldo; un fondo familiar exige una regla económica/legal nueva.
- La ayuda tiene catálogo y motor probados, pero su superficie API/UI está pendiente de producto.
- La UI de diálogo en `/juego` no se anuncia hasta conectar y probar la superficie visual.
- Las cotizaciones ajustan precios de provisiones NPC, no la economía estatal.
- La seguridad alerta y pide revisión; no sanciona ni bloquea.
- Los documentos obligatorios de IA viven en PR #140; se leyeron desde su head y no se fusionaron.
- El orden de migraciones frente a PR #139 sigue bloqueado; no se fusiona ni se renumera a ciegas.
