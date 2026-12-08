# Arquitectura de IA y NPC

**Estado:** NO IMPLEMENTADO como servicio. Este documento fija el diseño y los
límites para la fase siguiente; no declara funcionalidad existente.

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

1. Migración de NPC (identidad, estado, memoria, relaciones).
2. Percepción y decisión determinista con pruebas de reproducibilidad.
3. Activación por necesidad y presupuesto de CPU.
4. Adaptador LLM opcional con timeout, coste y fallback.
5. Servicio de gobierno con propuestas y autorización.
6. Auditoría de decisiones y pruebas de abuso.

No se crea un servicio vacío ni se conecta un LLM obligatorio para arrancar el
juego.
