# Estado de implementación de inteligencias propias — AI-001

**Rama:** `feat/ai-native-intelligences-2026-12-25`
**Base de código:** `31798b3` (motor de diálogo), `886353b` (NPC), `83d6e04` (prioridades y comercio), `4e8cf74` (narrativa y Estado), `2d06340` (API de diálogo).
**Último commit verificado:** `4ae671351a47f2af3f5b94f3609b55bf7908f88e` (mundo autónomo, vínculos y narrativa durable).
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
| 5 | Inteligencia social | Vínculos con eventos verificados, topes diarios e idempotencia; persistencia bidireccional al conversar | `packages/npc/src/bonds.ts`, `packages/game-store/src/npc-social.ts` | incluido en 42 + laboratorio de mundo |
| 6 | Inteligencia económica | Reposición, rebajas y venta deterministas; motores existentes intactos | `packages/economy-world/src/merchant.ts` | 12 |
| 7 | Prioridades y metas | Urgencia, plazos, compromiso, crisis y factibilidad | `packages/priority` | 11 |
| 8 | Estado virtual (NGE) | Servicios, cola, legitimidad y cartera de políticas | `packages/state-intelligence` | 14 |
| 9 | Narrativa | Director de storylets escritos con arcos, tensión y enfriamiento; estado y crónica durables en el worker | `packages/narrative`, `packages/game-store/src/narrative-store.ts`, `services/worker/src/narrative.ts` | 9 + laboratorio de mundo |
| 10 | Asistencia al jugador | Catálogo de ayuda escrito y motor de ayuda existente | `packages/dialogue/src/packs/help-es.ts` | incluido en 62 |
| 11 | Ambiental y clima | Clima y ambiente local deterministas, conectados al diálogo | `packages/environment` | 8 |
| 12 | Mundo autónomo sin jugadores | Reloj continuo, cola NPC durable, reanudación tras reinicio, lazos sociales y latidos narrativos | `packages/game-store/src/npc-autonomy.ts`, `services/worker/src/main.ts` | laboratorio de mundo |
| — | Seguridad y optimización adaptativa | **No implementado en esta rama** | — | — |

## 2. Conversación NPC

- **Contenido:** paquetes escritos por NPC (`npc-marta-bodega`, `npc-ernesto-escuela`, `npc-yolanda-consultorio`, `npc-nena-parque`, `npc-pablo-musico`, `npc-lucia-estudiante`) más un paquete común y ayuda. Cada nodo tiene intención, condiciones, variantes, opciones y transiciones.
- **Selección:** normalización de español cubano y jerga acotada, índice invertido, frases, palabras clave, erratas limitadas, desambiguación y fallback. Sin azar obligatorio: el RNG deriva de una semilla estable.
- **Contexto autoritativo:** lugar, hora local de `America/Havana`, rutina y turno, relación persistida, precios y existencias, memoria episódica del NPC y memoria conversacional. Dato ausente = desconocido.
- **Persistencia:** `npc_dialogue_session` guarda memoria estructurada y `npc_dialogue_turn` guarda solo IDs y versión de contenido. El texto del jugador no se almacena.
- **Concurrencia:** escritura con `turn_index` esperado. Un turno desactualizado devuelve `409 dialogue_conflict`; no pisa la sesión.
- **Presencia:** el diálogo exige un `DialoguePresencePort` autoritativo. Si el despliegue no lo aporta, la ruta responde `503 dialogue_presence_unavailable` en lugar de permitir conversar a distancia. El movimiento actual no persiste `place_id`; conectar ese puerto es el trabajo pendiente para habilitarlo en el mundo jugable.
- **Privacidad:** no se guarda transcripción, no se envían conversaciones a terceros y las respuestas salen saneadas.

## 3. Mundo autónomo sin jugadores

El worker no espera a que haya jugadores conectados. En cada vuelta del bucle
durable:

1. `advanceWorldToNow` mueve el reloj persistido y los ciclos económicos.
2. `NpcAutonomyStore.scheduleDue` encola un ciclo por NPC activo y
   `processDue` lo ejecuta por lotes con lease. La cola vive en PostgreSQL: si
   el worker cae, otro worker o el reinicio retoma los pendientes.
3. Las conversaciones entre NPC co-locados actualizan `npc_social_bond` en
   ambos sentidos y dejan auditoría en `npc_social_encounter`. La escritura
   ocurre en la misma transacción que la acción: no hay lazos a medias.
4. Cada `NARRATIVE_CYCLE_TICKS` (360 ticks = 6 h de juego) el director elige un
   storylet escrito, guarda `world_narrative_state` y `world_storylet_log`, y
   publica `narrative.storylet` por el outbox existente. Repetir la ventana es
   idempotente.
5. El clima determinista aporta etiquetas al contexto narrativo; no se llama a
   ningún servicio externo.

Superficies de lectura autenticadas:

- `GET /worlds/:worldId/npcs/:npcId/bonds` — vínculos de ida y vuelta.
- `GET /worlds/:worldId/chronicle` — estado narrativo y últimos latidos.

El laboratorio `tools/world-lab/run.mjs` levanta PostgreSQL 17, aplica las
migraciones y demuestra con `character = 0` que el reloj, seis NPC, la
reanudación de la cola, los vínculos y la narrativa avanzan solos.

## 4. Evidencia reproducible

```bash
npm run build
npm run typecheck
npm run lint
npm test
npm run test:migrations
npm run test:dialogue-lab   # requiere LD_LIBRARY_PATH si falta libpq
npm run test:world-lab      # mundo autónomo sin jugadores
```

El laboratorio de diálogo usa PostgreSQL 17 real: aplica todas las migraciones, comprueba hechos, memoria, auditoría sin texto y conflicto de turno. El laboratorio de mundo comprueba que no hace falta ninguna fila de jugador para que el mundo viva.

## 5. PR #139

Se revisó `Lean031110/NEMESIS_Cuba#139` (`integration/base-ready-v1`). Su `services/api/src/dialogue.ts` es un proveedor de cuatro frases con colas, caché y timeouts; no contiene catálogo, intents, condiciones ni memoria contextual. **No se reutilizó** porque contradice el contrato de conversación escrita y selección determinista. Tampoco se reutilizan sus migraciones `0033_player_zone.sql` ni `0034_route_zone.sql`; esta rama usa `0033_npc_dialogue.sql`, `0034_npc_social_bonds.sql` y `0035_world_narrative.sql`, por lo que el orden de fusión debe resolverse renumerando la PR que llegue después.

## 6. Límites explícitos

- No hay LLM ni proveedor opcional, ni siquiera deshabilitado.
- Las reglas económicas `TEST_ONLY` siguen sin habilitarse en producción.
- Los vínculos NPC-NPC ya se persisten y alimentan la memoria del NPC; los vínculos jugador-NPC siguen usando la relación gruesa existente hasta que el movimiento persista presencia.
- La presencia física del jugador necesita un puerto autoritativo antes de exponer el diálogo en `/juego`.
- El Estado virtual no ejecuta sanciones ni presupuestos: produce evaluaciones y carteras que deben pasar por los servicios dueños y autorización humana cuando corresponda.
