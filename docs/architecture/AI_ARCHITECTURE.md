# Arquitectura de IA y NPC

**Estado:** AI-001 canónico. NÉMESIS CUBA no usa LLM, modelos generativos,
embeddings, RAG ni servicios externos de inferencia en ninguna función del
juego. El núcleo determinista vive en `@nemesis/npc`, `@nemesis/dialogue`,
`@nemesis/priority`, `@nemesis/narrative`, `@nemesis/state-intelligence`,
`@nemesis/simulation-budget`, `@nemesis/safety` y `@nemesis/economic-intelligence`.
El estado, las decisiones y las acciones se persisten en PostgreSQL y se
exponen por API con administración deny-by-default.

## 1. Principio de autoridad

El servidor es la única autoridad. Un NPC o un agente de IA puede:

- percibir un subconjunto del estado;
- proponer una acción;
- explicar el motivo y la regla aplicada.

No puede:

- validar saldos, permisos, transacciones o reglas críticas;
- ejecutar una operación privilegiada sin autorización;
- modificar la economía o el gobierno por sí mismo;
- enviar valores que el cliente pueda alterar.

Toda propuesta pasa por las mismas validaciones que una acción humana.

## 2. Componentes previstos

```mermaid
graph TD
  NPC[NPC Service] --> PERC[Percepción]
  NPC --> MEM[Memoria]
  NPC --> NEED[Necesidades]
  NPC --> DEC[Decisor determinista]
  DEC --> VAL[Validación de servidor]
  VAL --> ECON[Economía / Mundo]
  GOV[IA de gobierno] --> PROP[Propuestas]
  PROP --> AUTH[Autorización humana]
  AUTH --> RULES[Motor de reglas]
```

- **Percepción:** solo datos del entorno relevante; no volcados completos.
- **Memoria:** eventos resumidos y relaciones; límites de tamaño y retención.
- **Necesidades:** reutiliza las reglas de metabolismo.
- **Decisor determinista:** puntuación de acciones con RNG por stream.
- **Carga selectiva:** un NPC solo activa los módulos que necesita; no todos los
  NPC están simulados a la vez.

## 3. Gobierno e IA

La IA de gobierno puede analizar escenarios y proponer políticas. El registro
debe incluir:

- información utilizada;
- regla o política aplicada;
- decisión propuesta;
- resultado;
- motivo verificable;
- versión del modelo o sistema;
- actor que autorizó la ejecución.

Sin autorización, la propuesta no se ejecuta. Las decisiones críticas deben ser
explicables y reproducibles cuando sea técnicamente posible.

## 4. Base existente reutilizable

- `packages/runtime`: RNG por streams, reloj, scheduler, outbox.
- `packages/kernel`: registro de módulos, buses, eventos y laboratorio causal.
- `packages/domain`: reglas puras de vida y siesta.
- `packages/economy`: ledger y reglas que un NPC no puede saltarse.

## 5. Fases pendientes

1. Percepción desde el mundo persistido y activación por necesidad.
2. Rutinas, cohortes y presupuesto adaptativo de CPU/memoria.
3. Estado virtual con propuestas, autorización humana y rollback.
4. Detección de abuso, alertas operativas y retención de decisiones.
5. Benchmarks de hardware modesto y pruebas de recuperación tras reinicio.

El motor puro rechaza acciones privilegiadas (`admin.*`, `ledger.*`,
`policy.*`, `treasury.*`, `grant.*`). La selección de conversación, precios,
políticas y alertas es determinista y explicable. No existe proveedor LLM
opcional ni dependencia de inferencia: el contenido se escribe, versiona y
prueba.
