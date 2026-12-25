# Estado de implementación de inteligencias propias — AI-001

**Rama:** `feat/ai-native-intelligences-2026-12-25`
**Base de código:** `31798b3` (motor de diálogo), `886353b` (NPC), `83d6e04` (prioridades y comercio), `4e8cf74` (narrativa y Estado), `2d06340` (API de diálogo).
**Regla:** cero LLM, modelos generativos, embeddings, RAG, servicios externos de inferencia y dependencias de inferencia. Todo el contenido es escrito, versionado y validado.

Requiere la PR #140 para las fuentes AI-001 que se citan (`docs/architecture/AI_ARCHITECTURE.md` y el prompt operativo); el código de esta rama no depende de esos archivos.

Este documento registra lo que **está implementado y probado** en esta rama. No asciende por sí solo el estado de `docs/architecture/AI_ARCHITECTURE.md`; la evidencia son los comandos y SHA citados.

## 1. Matriz de esta rama

| # | Inteligencia | Estado en esta rama | Módulos | Pruebas |
|---|---|---|---|---|
| 1 | Comportamiento NPC | Extendido sobre `@nemesis/npc` existente | `packages/npc` | 42 |
| 2 | Percepción y conocimiento | Implementado conocimiento acotado por lugar, rol, relación y caducidad | `packages/npc/src/knowledge.ts` | incluido en 42 |
| 3 | Memoria | Episódica con privacidad, consolidación, retención y recuerdo | `packages/npc/src/episodic.ts` | incluido en 42 |
| 4 | Conversación NPC | Catálogo escrito + selector determinista + API persistente | `packages/dialogue`, `services/api/src/dialogue.ts`, `packages/game-store/src/npc-dialogue.ts` | 62 + 9 |
| 5 | Inteligencia social | Vínculos con eventos verificados, topes diarios e idempotencia | `packages/npc/src/bonds.ts` | incluido en 42 |
| 6 | Inteligencia económica | Reposición, rebajas y venta deterministas; motores existentes intactos | `packages/economy-world/src/merchant.ts` | 12 |
| 7 | Prioridades y metas | Urgencia, plazos, compromiso, crisis y factibilidad | `packages/priority` | 11 |
| 8 | Estado virtual (NGE) | Servicios, cola, legitimidad y cartera de políticas | `packages/state-intelligence` | 14 |
| 9 | Narrativa | Director de storylets escritos con arcos, tensión y enfriamiento | `packages/narrative` | 9 |
| 10 | Asistencia al jugador | Catálogo de ayuda escrito y motor de ayuda existente | `packages/dialogue/src/packs/help-es.ts` | incluido en 62 |
| 11 | Ambiental y clima | Clima y ambiente local deterministas, conectados al diálogo | `packages/environment` | 8 |
| — | Seguridad y optimización adaptativa | **No implementado en esta rama** | — | — |

## 2. Conversación NPC

- **Contenido:** paquetes escritos por NPC (`npc-marta-bodega`, `npc-ernesto-escuela`, `npc-yolanda-consultorio`, `npc-nena-parque`, `npc-pablo-musico`, `npc-lucia-estudiante`) más un paquete común y ayuda. Cada nodo tiene intención, condiciones, variantes, opciones y transiciones.
- **Selección:** normalización de español cubano y jerga acotada, índice invertido, frases, palabras clave, erratas limitadas, desambiguación y fallback. Sin azar obligatorio: el RNG deriva de una semilla estable.
- **Contexto autoritativo:** lugar, hora local de `America/Havana`, rutina y turno, relación persistida, precios y existencias, memoria episódica del NPC y memoria conversacional. Dato ausente = desconocido.
- **Persistencia:** `npc_dialogue_session` guarda memoria estructurada y `npc_dialogue_turn` guarda solo IDs y versión de contenido. El texto del jugador no se almacena.
- **Concurrencia:** escritura con `turn_index` esperado. Un turno desactualizado devuelve `409 dialogue_conflict`; no pisa la sesión.
- **Presencia:** el diálogo exige un `DialoguePresencePort` autoritativo. Si el despliegue no lo aporta, la ruta responde `503 dialogue_presence_unavailable` en lugar de permitir conversar a distancia. El movimiento actual no persiste `place_id`; conectar ese puerto es el trabajo pendiente para habilitarlo en el mundo jugable.
- **Privacidad:** no se guarda transcripción, no se envían conversaciones a terceros y las respuestas salen saneadas.

## 3. Evidencia reproducible

```bash
npm run build
npm run typecheck
npm run lint
npm test
npm run test:migrations
npm run test:dialogue-lab   # requiere LD_LIBRARY_PATH si falta libpq
```

El laboratorio de diálogo usa PostgreSQL 17 real: aplica todas las migraciones, comprueba hechos, memoria, auditoría sin texto y conflicto de turno.

## 4. PR #139

Se revisó `Lean031110/NEMESIS_Cuba#139` (`integration/base-ready-v1`). Su `services/api/src/dialogue.ts` es un proveedor de cuatro frases con colas, caché y timeouts; no contiene catálogo, intents, condiciones ni memoria contextual. **No se reutilizó** porque contradice el contrato de conversación escrita y selección determinista. Tampoco se reutilizan sus migraciones `0033_player_zone.sql` ni `0034_route_zone.sql`; esta rama usa `0033_npc_dialogue.sql`, por lo que el orden de fusión debe resolverse renumerando la PR que llegue después.

## 5. Límites explícitos

- No hay LLM ni proveedor opcional, ni siquiera deshabilitado.
- Las reglas económicas `TEST_ONLY` siguen sin habilitarse en producción.
- Los vínculos NPC-NPC existen como dominio puro; su persistencia y consecuencias sociales requieren una migración y un servicio dueños.
- La presencia física del jugador necesita un puerto autoritativo antes de exponer el diálogo en `/juego`.
- El Estado virtual no ejecuta sanciones ni presupuestos: produce evaluaciones y carteras que deben pasar por los servicios dueños y autorización humana cuando corresponda.
