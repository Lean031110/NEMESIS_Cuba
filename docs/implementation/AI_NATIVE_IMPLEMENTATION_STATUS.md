# Estado de implementación de inteligencias propias — AI-001

**Rama:** `feat/ai-native-intelligences-2026-12-25`
**Base de código:** `31798b3` (motor de diálogo), `886353b` (NPC), `83d6e04` (prioridades y comercio), `4e8cf74` (narrativa y Estado), `2d06340` (API de diálogo).
**Base de main actualizada:** `61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`, con los avances `bbbbcb440c40a44ce4df1d15738c19b1fdd64075` (lockfile), `1c651d49c7668750a96a8fda77b25a4ab53663f1` (auditoría de assets), `87a438b86c29334292cf30447e65d65a16ff8996` (sonda de rendimiento), `954195422377d3efcc448787976133aa32daec0b` (vehículos) y `61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba` (contratos, CSRF, Android y assets). Fusionados en `ac2f4d84ba64ac86a3690a78f8e91ac6641bb99d`, `5cc1c5fe4377ed8908c31253d0b95b0e8e2271c0`, `bd4f9e7011def67769c3f9fccdbe13ee46c1dafb`, `cfd032f612b5cac029ef40be51da700b9ba4c450`, `6590d0e6bb436763d059158abf5e75c104e9783c` y `e457ee059f518ea130ed6adb028b4b3340672939`. **No se añadieron migraciones** después de 0032.
**Último commit de integración:** `e457ee059f518ea130ed6adb028b4b3340672939` (merge normal de `main` `61009d3`; resolución de `package.json` y `package-lock.json` conservando contratos y paquetes de IA nativa). El HEAD anterior `6590d0e` tenía **18/18 checks en success**. La validación local de `e457ee0` repitió migraciones, laboratorios PG17/PG18, ledger, economía, NPC y E2E; el CI del HEAD documental final se registra en la PR.
**Regla:** cero LLM, modelos generativos, embeddings, RAG, servicios externos de inferencia y dependencias de inferencia. Todo el contenido es escrito, versionado y validado.

Requiere la PR #140 para las fuentes AI-001 que se citan (`docs/architecture/AI_ARCHITECTURE.md` y el prompt operativo); el código de esta rama no depende de esos archivos.

Este documento registra lo que **está implementado y probado** en esta rama. No asciende por sí solo el estado de `docs/architecture/AI_ARCHITECTURE.md`; la evidencia son los comandos y SHA citados.

## 1. Matriz de esta rama

| # | Inteligencia | Estado en esta rama | Módulos | Pruebas |
|---|---|---|---|---|
| 1 | Comportamiento NPC | Extendido sobre `@nemesis/npc` existente | `packages/npc` | 43 |
| 2 | Percepción y conocimiento | Implementado conocimiento acotado por lugar, rol, relación y caducidad | `packages/npc/src/knowledge.ts` | incluido en 43 |
| 3 | Memoria | Episódica con privacidad, consolidación, retención y recuerdo | `packages/npc/src/episodic.ts` | incluido en 43 |
| 4 | Conversación NPC | Catálogo escrito + selector determinista + API persistente + presencia autoritativa; contrato de UI cerrado y superficie pendiente | `packages/dialogue`, `services/api/src/dialogue.ts`, `services/api/src/dialoguePresence.ts`, `packages/game-store/src/npc-dialogue.ts` | 68 + 13 |
| 5 | Inteligencia social | Vínculos con eventos verificados, topes diarios e idempotencia; persistencia bidireccional al conversar | `packages/npc/src/bonds.ts`, `packages/game-store/src/npc-social.ts` | incluido en 43 + laboratorio de mundo |
| 6 | Inteligencia económica | Reposición, rebajas, venta, **cotización NPC determinista**, compra contextual y empleo con bloqueo de la última plaza; ledger intacto | `packages/economy-world/src/merchant.ts`, `packages/economic-intelligence`, `packages/game-store/src/npc-market.ts`, `packages/game-store/src/npc-economy.ts` | 12 + 7 + 28 de economía nacional + laboratorio de mundo |
| 7 | Prioridades y metas | Urgencia, plazos, compromiso, crisis y factibilidad | `packages/priority` | 11 |
| 8 | Estado virtual (NGE) | Servicios, cola, legitimidad y cartera de políticas persistidas; **no debita el ledger** y la autorización/rollback sigue bloqueada | `packages/state-intelligence`, `packages/game-store/src/state-intelligence.ts` | 14 + laboratorio de mundo + API |
| 9 | Narrativa | Director de storylets escritos con arcos, tensión y enfriamiento; estado y crónica durables en el worker | `packages/narrative`, `packages/game-store/src/narrative-store.ts`, `services/worker/src/narrative.ts` | 9 + laboratorio de mundo |
| 10 | Asistencia al jugador | Catálogo de ayuda escrito y motor de ayuda existente; superficie de producto pendiente | `packages/dialogue/src/packs/help-es.ts` | incluido en 68 |
| 11 | Ambiental y clima | Clima y ambiente local deterministas, conectados al diálogo | `packages/environment` | 8 |
| 12 | Mundo autónomo sin jugadores | Reloj continuo, cola NPC durable, reanudación tras reinicio, lazos sociales, latidos narrativos, mercado, Estado, seguridad, empleo, hogares, turnos y compras | `packages/game-store/src/npc-autonomy.ts`, `services/worker/src/main.ts` | laboratorio de mundo |
| 13 | Optimización adaptativa | Presupuesto de simulación por niveles (detallado, lote, agregado), promociones por urgencia y cadencia | `packages/simulation-budget` | 8 |
| 14 | Seguridad operativa | Latido del worker, detección de reloj futuro, cola atascada, NPC sin simular y narrativa detenida; alertas explicables | `packages/safety`, `packages/game-store/src/world-safety.ts` | 7 + laboratorio de mundo + API |
| 15 | Sociedad autónoma | Empleo formal, nómina sin doble pago, hogares persistidos, turnos ligados al empleo, compra contextual y carreras concurrentes cubiertas | `packages/economy-world/src/catalog.ts`, `packages/game-store/src/npc-economy.ts`, `packages/game-store/src/npc-household.ts`, `packages/game-store/src/npc-autonomy.ts` | `npm run test:world-lab`, 28 de economía nacional, 171 de API |

## 2. Conversación NPC

- **Contenido:** paquetes escritos por NPC (`npc-marta-bodega`, `npc-ernesto-escuela`, `npc-yolanda-consultorio`, `npc-nena-parque`, `npc-pablo-musico`, `npc-lucia-estudiante`) más un paquete común y ayuda. Cada nodo tiene intención, condiciones, variantes, opciones y transiciones.
- **Selección:** normalización de español cubano y jerga acotada, índice invertido, frases, palabras clave, erratas limitadas, desambiguación y fallback. Sin azar obligatorio: el RNG deriva de una semilla estable.
- **Contexto autoritativo:** lugar real del barrio, hora local de `America/Havana`, rutina y turno, relación persistida, precios y existencias del mercado, vacantes reales, memoria episódica del NPC y memoria conversacional. Dato ausente = desconocido.
- **Persistencia:** `npc_dialogue_session` guarda memoria estructurada y `npc_dialogue_turn` guarda solo IDs y versión de contenido. El texto del jugador no se almacena.
- **Concurrencia:** escritura con `turn_index` esperado. Un turno desactualizado devuelve `409 dialogue_conflict`; no pisa la sesión.
- **Presencia:** el diálogo exige un `DialoguePresencePort` autoritativo. `DialoguePresenceStore` comprueba `player_presence` vigente y la posición de `world_player_state` dentro del radio de la plaza; el cliente no decide si está cerca. La API ya cablea el store en `server.ts`. No se anuncia una UI de conversación en `/juego` hasta conectar y probar la superficie visual.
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
6. El mercado NPC recotiza precios con reglas deterministas y deja auditoría.
7. El Estado virtual atiende su cola, planifica cartera y mide legitimidad.
8. El presupuesto adaptativo decide el nivel de simulación y la seguridad
   operativa alerta si el worker deja de latir.
9. Los NPC con puesto escrito trabajan para `servicios_barrio`, cobran por la
   nómina nacional y dejan un turno ligado a su empleo. `payDailyWages` no paga
   dos veces a quien ya tiene empleo.
10. Los hogares del barrio son filas persistidas con miembros y jefe de hogar;
    no son una cohorte agregada ni un saldo compartido.
11. Cuando un NPC no tiene comida, tiene dinero y está en bodega o mercado,
    compra una provisión en la misma transacción de su acción. El pago va de su
    cartera al mercado estatal y queda `npc_purchase` como auditoría.

Superficies autenticadas de lectura y diálogo:

- `GET /worlds/:worldId/npcs/:npcId/dialogue` — temas y estado sin abrir turno.
- `POST /worlds/:worldId/npcs/:npcId/dialogue` — turno con `{text}` o `{optionId}`; exige presencia y aplica conflicto de versión. No existe una ruta separada `/dialogue/option`.
- `GET /worlds/:worldId/npcs/:npcId/bonds` — vínculos de ida y vuelta.
- `GET /worlds/:worldId/chronicle` — estado narrativo y últimos latidos.
- `GET /worlds/:worldId/npcs/:npcId/household` — hogar persistido del NPC.
- `GET /worlds/:worldId/admin/world/overview` — agentes, empleo, hogares,
  turnos, cola y actividad reciente; exige administración.

El laboratorio `tools/world-lab/run.mjs` levanta PostgreSQL 17, aplica las
migraciones y demuestra con `character = 0` que el reloj, seis NPC, la
reanudación de la cola, los vínculos y la narrativa avanzan solos.

## 4. Inteligencia económica determinista

- `@nemesis/economic-intelligence` cotiza precios con una fórmula versionada:
  escasez de existencias, elasticidad oferta/demanda, competencia y banda máxima
  de ajuste. No aprende ni predice; la misma observación produce el mismo precio.
- `NpcMarketIntelligenceStore` lee existencias y compras de las últimas 24 h,
  conserva el ancla del producto, escribe `npc_market_quote` y aplica el precio a
  `npc_provision`. No crea asientos ni saldos.
- El worker recotiza cada `MARKET_REPRICE_EVERY_TICKS` (10 por defecto) y el
  laboratorio demuestra que dos ejecuciones con la misma observación coinciden y
  que el número de asientos no cambia.
- `GET /worlds/:worldId/market/quotes` expone las cotizaciones autenticadas.
- `NpcEconomyStore.ensureEmployment` bloquea el puesto con `FOR UPDATE`, cuenta
  las posiciones activas y solo entonces inserta. La clave única por mundo,
  puesto y trabajador impide duplicados; dos workers concurrentes no superan
  `positions`. No crea puestos ni dinero.
- `payDailyWages` solo paga el estipendio a NPC sin empleo; la nómina nacional
  paga al empleado. Así se evita el doble pago.
- La compra contextual usa `buyProvisionsInTransaction`: cartera bloqueada,
  asiento validado, provisión y `npc_purchase` en la misma transacción. La
  inserción de la compra usa `ON CONFLICT` antes de sumar provisión, y el diario
  resuelve su idempotencia por `(world_id, actor_id, idempotency_key)`.

## 5. Estado virtual conectado

- `StateIntelligenceStore` ejecuta la cola de servicios con reglas escritas:
  documentos, residencia mínima, urgencia, vulnerabilidad y espera. Cada
  decisión queda en `state_service_request` con base legal y motivos.
- La cartera pública usa `STATE_POLICY_CATALOG_V1` y un presupuesto declarado
  (5 % de la Tesorería, con techo). La decisión se audita en
  `state_policy_cycle`; **no debita el ledger** porque ejecutar el gasto
  pertenece a los servicios dueños y a autorización humana. El laboratorio
  compara el número de asientos antes y después de planificar para demostrarlo.
- La legitimidad se calcula desde señales medidas (publicaciones, servicios
  atendidos, trabajos completados, encuentros sociales y trabajos agotados) y se
  guarda en `state_legitimacy_snapshot`.
- El worker ejecuta el ciclo cada `STATE_INTELLIGENCE_EVERY_TICKS` (60 por
  defecto). `GET /worlds/:worldId/admin/state` exige administración.

## 6. Seguridad y optimización adaptativa

- `@nemesis/simulation-budget` reparte CPU entre simulación detallada, por
  lotes y agregada. Un NPC visible, cercano, urgente o mucho tiempo sin simular
  se promociona; los demás avanzan con menor cadencia sin perder hechos.
- `@nemesis/safety` evalúa señales operativas y produce alertas con evidencia:
  reloj futuro, worker sin latido, worker detenido, cola vencida, fallos, NPC
  sin simular y narrativa detenida. No sanciona ni modifica estado.
- `world_safety_heartbeat` guarda el último ciclo completado del worker. El
  heartbeat es distinto del reloj: un reloj que avanza no demuestra que el worker
  esté vivo.
- `GET /worlds/:worldId/admin/npcs/safety` expone el informe a administración.

## 7. PR #139, #143 y #140

- **PR #139** (`integration/base-ready-v1`, head `97a7c318963e64b8e52a00b3e0149f32ef7ccde9`, Draft, base `main` `387e84aca6fff6a4f9b6764265e5f3fe072abcf5`): se inspeccionaron sus 138 archivos. Su `services/api/src/dialogue.ts` es un proveedor de cuatro frases por actividad (`working`, `resting`, `eating`, `greeting`) con caché, cola y timeouts; no tiene intents, condiciones, memoria ni catálogo. **No se reutilizó** porque no cumple AI-001. Sus migraciones `0033_player_zone.sql` y `0034_route_zone.sql` chocan con `0033_npc_dialogue.sql`–`0040` de esta rama. La secuencia propuesta y ensayada es **#139 primero** y renumerar en #142 solo las migraciones no aplicadas a 0035–0042; el detalle y la condición de historial están en `docs/implementation/MIGRATION_SEQUENCE_139_142.md`. No se renumeró ni se reescribió ningún historial aplicado.
- **PR #143** (`feat/national-geography-complete`, head `9ce85c3ad337cbbc6766361de63f7ff1b0a70ff8`, base `main` `474e615aafa717e6d79fb95231cf7f6de7886f2a`): añade `0033_player_geography_zone.sql`, con `municipality_code`, `scene_id`, su índice y `player_geography_travel`. Es DDL aditivo y no comparte columnas con #139 ni con #142; la única colisión es la versión 0033. La matriz de órdenes y versiones está en `docs/implementation/MIGRATION_SEQUENCE_139_142.md`. No se renumeró ni se ejecutó ninguna opción de orden.
- **PR #140** (`docs(ai)`, head `cab56a03281e4ea1a6c3c071f25d22a24d58a10f`): se leyeron desde su head los documentos obligatorios `AI_NATIVE_SYSTEMS_NO_LLM_IMPLEMENTATION_PROMPT.md` y `NPC_CONVERSATION_CONTENT_SYSTEM.md`, ausentes en esta rama. No se fusionó ni se copió contenido no compatible.
- No se modificó `main`, no se fusionó ninguna PR y no se cerraron ramas de terceros.

## 8. Evidencia reproducible

```bash
npm run build
npm run typecheck
npm run lint
npm test
npm run test:migrations
npm run test:migration-reconcile
npm run test:portal
npm run test:economy-world
npm test -w @nemesis/npc
npm test -w @nemesis/api
npm run test:world-lab      # mundo autónomo, empleo, hogares, compras, mercado, Estado y seguridad
npm run test:dialogue-lab   # hechos, presencia, memoria, auditoría y conflicto
npm run test:e2e            # 5 viewports, axe WCAG 2.2 AA, teclado y capturas
npm run test:admin-ui       # panel /admin, axe y teclado en 5 tamaños
npm run design:check        # no hay cambios de UI, pero el control es obligatorio
```

El laboratorio de diálogo usa PostgreSQL 17 real: aplica todas las migraciones, comprueba presencia autoritativa dentro y fuera del radio, hechos de mercado, vacantes reales, memoria, auditoría sin texto y conflicto de turno. El laboratorio de mundo comprueba que no hace falta ninguna fila de jugador para que el mundo viva, que el presupuesto adaptativo no pierde hechos, que el mercado es reproducible y no crea asientos, que la cola estatal decide con reglas escritas y que la seguridad distingue un mundo sano de un worker detenido. También comprueba cuatro empleos NPC, dos hogares, nómina sin doble pago, un turno ligado a `job-barrio-bodega`, una compra contextual que descuenta exactamente el precio de la cartera y cero derivas de ledger/inventario al final. `npm run test:migration-reconcile` levanta PostgreSQL real y prueba la secuencia #139 → #142 con datos sintéticos, checksums y rollback atómico.

### Evidencia local de `e457ee059f518ea130ed6adb028b4b3340672939`

| Comando | Resultado |
| --- | --- |
| `npm ci` / `npm audit` | 370 paquetes, 396 auditados, 0 vulnerabilidades |
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0 |
| `npm run format:check:all` | exit 0 |
| `npm test` | 7/7 pruebas |
| `npm run test:ci-workflows` | 11/11 |
| `npm run test:tools` | 8/8 |
| `npm run design:check` | OK |
| `npm run test:design-system` | 4/4 |
| `npm run build` | OK |
| `npm run test:migrations` PG17/PG18 | `0016 → 0040`, reconciliación legado OK |
| `npm run test:migration-reconcile` PG17/PG18 | 42 migraciones tras #139, checksums y rollback |
| Ledger PG17/PG18 | 17/17 en ambos |
| `npm run test:economy-core` PG17/PG18 | 48/48 en ambos |
| `npm run test:economy-world` PG17/PG18 | 28/28 en ambos |
| P1 / P2 / auth PG17/PG18 | 19/19, 36/36, 18/18 en ambos |
| `npm test -w @nemesis/npc` PG17/PG18 | 16/16 en ambos |
| `npm run test:world-lab` PG17/PG18 | OK, conciliación final 0/0 |
| `npm run test:dialogue-lab` PG17/PG18 | OK |
| `npm run test:e2e` | OK en 360×640, 390×844, 768×1024, 1280×720 y 1366×768; axe WCAG 2.2 AA sin hallazgos; artefacto `artifacts/e2e/mydq5qnm_9q58` |

## 9. Límites explícitos

- No hay LLM ni proveedor opcional, ni siquiera deshabilitado.
- Las reglas económicas `TEST_ONLY` siguen sin habilitarse en producción.
- Los vínculos NPC-NPC ya se persisten y alimentan la memoria del NPC; los vínculos jugador-NPC siguen usando la relación gruesa existente. La presencia física ya tiene puerto autoritativo para la API; falta la UI de conversación en `/juego`.
- El Estado virtual no ejecuta sanciones ni debita presupuestos: produce evaluaciones, colas y carteras que deben pasar por los servicios dueños y autorización humana cuando corresponda. La autorización/rollback de políticas no se simula: queda bloqueada hasta que el propietario defina autoridad, efecto contable y reversión.
- Las cotizaciones NPC ajustan precios de provisiones, no la economía estatal ni el ledger.
- El empleo individual cubre cuatro puestos escritos; los demás NPC conservan estipendio hasta ampliar el catálogo.
- Los hogares no comparten saldo automáticamente ni ejecutan transferencias internas; es una decisión económica/legal pendiente, no un ledger simulado.
- La compra contextual ocurre en bodega o mercado; no hay reparto a domicilio.
- La seguridad operativa alerta y pide revisión humana; no bloquea ni sanciona.
- La narrativa no concede dinero ni objetos: los storylets escriben beats y outbox. Las recompensas requieren autorización del servicio dueño y no se simulan.
- El motor y catálogo de ayuda existen y están probados; su superficie API/UI queda pendiente de decisión de producto. No se anuncia en `/juego`.
- Los documentos obligatorios de IA viven en la PR #140; esta rama los cita desde su head y no los duplica.

## 10. Cierre de alcance y decisiones bloqueadas

La PR #142 queda en **Draft**. El código de esta rama está probado, pero no se
marca lista para fusionar mientras existan decisiones que no corresponden al
agente:

| Tema | Estado | Motivo y siguiente paso |
|---|---|---|
| Orden de migraciones frente a #139 y #143 | Pendiente de decisión del propietario; análisis listo | #139 aporta `0033_player_zone.sql` y `0034_route_zone.sql`; #143 aporta `0033_player_geography_zone.sql`; esta rama ocupa `0033`–`0040`. Las tres reclaman 0033. La matriz de órdenes y versiones está en `docs/implementation/MIGRATION_SEQUENCE_139_142.md`. `npm run test:migration-reconcile` prueba #139 → #142 con checksums y rollback; #143 se revisó por SQL y no se ensayó su orden. No se renumeró nada. |
| Autorización y rollback de políticas NGE | Bloqueado por decisión del propietario | Requiere definir autoridad, efecto contable y reversión. No se simula un gasto ni un rollback ficticio. El worker solo planifica y el laboratorio demuestra que no hay asientos nuevos. |
| Recompensas de narrativa | Bloqueado por decisión del propietario | Los storylets escriben beats y outbox; no conceden dinero ni objetos. La recompensa debe autorizarla el servicio dueño, no el director narrativo. |
| Saldo o transferencias compartidas en hogares | Deliberadamente fuera de alcance | El ledger pertenece a cuentas individuales. Un fondo familiar exige una regla económica/legal nueva; no se implementa un ledger doméstico paralelo. |
| Superficie de ayuda y UI de diálogo en `/juego` | Contrato cerrado; ubicación pendiente | El catálogo/motor y la API existen. `docs/architecture/NPC_DIALOGUE_UI_CONTRACT.md` fija endpoints, estados, errores y accesibilidad; falta coordinar archivos/rutas y prueba E2E antes de anunciarlo. No se tocaron `apps/web/src/game/**` ni Phaser. |
| Ampliación de empleo a más NPC | Pendiente de contenido | Solo se ocupan cuatro puestos escritos. Crear puestos nuevos sin catálogo aprobado inventaría economía; no se hace. |
| Evidencia PostgreSQL 18, CodeQL, Sonar y escaneo de secretos | Local completo; CI del HEAD final en la PR | **18/18 checks en success** sobre `6590d0e6bb436763d059158abf5e75c104e9783c`. El merge `e457ee0` repitió localmente typecheck, lint, formato, pruebas, workflows, tools, diseño, build, migraciones, reconciliación, ledger, economía, P1/P2/auth, NPC, mundo, diálogo y E2E completo (artefacto `artifacts/e2e/mydq5qnm_9q58`). El CI del commit documental final se consulta en la PR #142; no se adelanta un resultado remoto que no se haya leído. |

No se modificó `main`, no se fusionó ninguna PR, no se cerraron ramas de
terceros y no se habilitó ningún proveedor de inferencia.
