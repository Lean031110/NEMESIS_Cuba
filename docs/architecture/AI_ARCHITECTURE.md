# Arquitectura de IA y NPC

> **Estado del documento:** describe la implementación base de `main`. La propuesta AI-001 (cero LLM, 12 inteligencias) está en [AI_NATIVE_INTELLIGENCES_PROPOSAL](AI_NATIVE_INTELLIGENCES_PROPOSAL.md) y **no está aprobada ni implementada**. El diagrama con «Adaptador LLM opcional» refleja la implementación histórica, no la propuesta vigente.

**Estado:** núcleo determinista implementado en `@nemesis/npc` (decisión,
memoria, necesidades y validación de acciones) con 7 pruebas. El estado, las
decisiones y las acciones ya se persisten en `npc_agent`/`npc_decision_log` y se
exponen por API con administración deny-by-default. Faltan percepción automática
desde el mundo y simulación por lotes.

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
  DEC -. opcional .-> LLM[Adaptador LLM]
  LLM --> DEC
  GOV[IA de gobierno] --> PROP[Propuestas]
  PROP --> AUTH[Autorización humana]
  AUTH --> RULES[Motor de reglas]
```

- **Percepción:** solo datos del entorno relevante; no volcados completos.
- **Memoria:** eventos resumidos y relaciones; límites de tamaño y retención.
- **Necesidades:** reutiliza las reglas de metabolismo.
- **Decisor determinista:** puntuación de acciones con RNG por stream.
- **Adaptador LLM:** opcional, reemplazable y desactivado por defecto. Si se usa,
  su salida es una propuesta, nunca una orden.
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
2. Rutinas y simulación por lotes; presupuesto de CPU y memoria.
3. Adaptador LLM opcional con timeout, coste y fallback.
4. Servicio de gobierno con propuestas y autorización.
5. Detección de abuso y retención de decisiones.

El motor puro ya rechaza acciones privilegiadas (`admin.*`, `ledger.*`,
`policy.*`, `treasury.*`, `grant.*`) y no depende de ningún LLM. Un adaptador
externo solo podrá proponer; la validación sigue en el servidor.

No se crea un servicio vacío ni se conecta un LLM obligatorio para arrancar el
juego.
