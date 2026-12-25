# Matriz de trazabilidad — inteligencias nativas AI-001

**Regla:** cero LLM, modelos generativos, embeddings, RAG o servicios externos de inferencia.
**Base:** rama `feat/ai-native-intelligences-2026-12-25`.
**Evidencia:** comandos ejecutados sobre PostgreSQL 17 real y el SHA final de la rama.

| # | Requisito | Código | Pruebas | Estado | Dependencia | Cambio |
|---|---|---|---|---|---|---|
| 1 | Prohibición total de inferencia externa | No hay SDK, clave, proveedor ni cliente de inferencia; `docs/architecture/AI_ARCHITECTURE.md` fija AI-001 | `npm run test:tools` (escaneo de secretos), revisión de dependencias | Cumplido | Ninguna | Documento corregido para eliminar el adaptador LLM opcional |
| 2 | Conversación escrita, intents, variantes, contexto y transiciones | `packages/dialogue`, `packages/game-store/src/npc-dialogue.ts`, `services/api/src/dialogue.ts` | 62 pruebas de diálogo + 9 de API | Implementado y probado | PostgreSQL, contenido versionado | Sin cambio en esta fase; se verificó que PR #139 no aporta catálogo |
| 3 | Comportamiento NPC, necesidades y metas | `packages/npc`, `packages/priority` | 42 + 11 | Implementado y probado | Dominio y runtime | Sin reconstrucción |
| 4 | Percepción y conocimiento acotado | `packages/npc/src/knowledge.ts` | Incluido en 42 | Implementado y probado | Mundo autoritativo | Sin reconstrucción |
| 5 | Memoria episódica y privacidad | `packages/npc/src/episodic.ts` | Incluido en 42 | Implementado y probado | PostgreSQL | Sin reconstrucción |
| 6 | Relaciones sociales verificadas | `packages/npc/src/bonds.ts`, `packages/game-store/src/npc-social.ts` | 42 + laboratorio de mundo | Implementado y probado | Acciones NPC y eventos | Sin reconstrucción |
| 7 | Economía inteligente sin ledger paralelo | `packages/economic-intelligence`, `packages/game-store/src/npc-market.ts`, `packages/economy-world/src/merchant.ts` | 7 + 12 + laboratorio de mundo | Implementado y probado | `npc_provision`, `npc_purchase`, `economy_state_product` | Migración `0037_npc_market_quotes.sql`; recotización determinista y auditoría |
| 8 | Estado virtual: servicios, cola, políticas y legitimidad | `packages/state-intelligence`, `packages/game-store/src/state-intelligence.ts` | 14 + laboratorio de mundo + 2 de API | Implementado y probado | PostgreSQL; Tesorería solo como presupuesto declarado | Migración `0038_state_intelligence.sql`; worker ejecuta cola y cartera |
| 9 | Narrativa dinámica por storylets escritos | `packages/narrative`, `packages/game-store/src/narrative-store.ts`, `services/worker/src/narrative.ts` | 9 + laboratorio de mundo | Implementado y probado | Estado narrativo durable | Sin reconstrucción |
| 10 | Seguridad y detección de anomalías | `packages/safety`, `packages/game-store/src/world-safety.ts` | 7 + laboratorio de mundo + API | Implementado y probado | Cola, reloj, narrativa y heartbeat | Migración `0036_world_safety_heartbeat.sql`; alertas explicables |
| 11 | Optimización por niveles y presupuesto | `packages/simulation-budget`, `packages/game-store/src/npc-autonomy.ts` | 8 + laboratorio de mundo | Implementado y probado | Cola durable y reloj | `scheduleDue` asigna detallado/lote/agregado y promociona urgencias |
| 12 | Mundo autónomo sin jugadores | `services/worker/src/main.ts`, `packages/game-store/src/npc-autonomy.ts` | `npm run test:world-lab` | Implementado y probado | PostgreSQL 17, migraciones | Worker late, recotiza, ejecuta Estado y evalúa seguridad |
| 13 | Superficies de lectura autenticadas | `services/api/src/npc.ts`, `services/api/src/server.ts` | 14 pruebas API | Implementado y probado | Sesión de jugador o administración | `GET /market/quotes`, `GET /admin/state`, `GET /admin/npcs/safety` |
| 14 | Migraciones aditivas y compatibilidad | `db/migrations/0036..0038`, `tools/migrations/run.mjs` | `npm run test:migrations` | Implementado y probado | Migraciones históricas intactas | No se reescribió ninguna migración aplicada |
| 15 | Revisión de PR #139 sin fusionar | `docs/implementation/AI_NATIVE_IMPLEMENTATION_STATUS.md` §7 | Inspección de 138 archivos y del proveedor de diálogo | Revisado, no reutilizado | PR #139 Draft | Sin fusión; migraciones `0033/0034` de esa PR no se usan |

## Límites

- El Estado virtual no debita el ledger: planifica y decide; la ejecución del gasto pertenece a los servicios dueños y a autorización humana.
- Las cotizaciones ajustan precios de provisiones NPC, no la economía estatal.
- La seguridad alerta y pide revisión; no sanciona ni bloquea.
- Los documentos obligatorios de IA viven en PR #140; se leyeron desde su head y no se fusionaron.
