# NÉMESIS Kernel

**Paquete:** `@nemesis/kernel`
**Estado:** implementado y probado (23 pruebas de kernel); el servidor lo usa
para el ciclo de vida, la recuperación y `/health/kernel`.
**Regla:** el kernel coordina, no contiene lógica de negocio.

## 1. Responsabilidades

| Responsabilidad | Implementación |
|---|---|
| Registro de módulos | `ModuleRegistry` con manifiesto, versión, propietario, tipo y dependencias |
| Dependencias | validación de dependencias obligatorias, versiones mayores y ciclos |
| Ciclo de vida | `Kernel` arranca por dependencias y detiene en orden inverso |
| Tipos de módulo | `critical`, `optional`, `declarative` |
| Reintentos | política por manifiesto o por defecto, con backoff exponencial |
| Recuperación | `recover()` reintenta módulos críticos FAILED/STOPPED sin reiniciar el proceso |
| Concurrencia | `start()` y `stop()` comparten promesas; no duplican arranques ni paradas |
| Salud | `HealthManager` y snapshot agregado con `lastError` y `attempts` |
| Comandos y consultas | `CommandBus`, `QueryBus` con contexto de correlación |
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:45da2f409acb12b3c328973f55bc4153ee45eab77e445088504f276fc8a88a26 -->

| Eventos | `EventBus` local en memoria; adaptador de entregas durables en laboratorio |

<!-- /coderabbit-ai-generated:v1 -->
| Orquestación | `WorldOrchestrator` con pasos reanudables y `WorkflowStore` |
| Tiempo | `TimeCoordinator` con prioridad y dependencias por tick |
| Laboratorio causal | `CausalLab` y `TestOnlyConsumerQueue` para pruebas deterministas |

## 2. Contratos principales

```ts
interface ModuleManifest {
  id: string;
  name: string;
  version: string;
  owner: string;
  kind?: 'critical' | 'optional' | 'declarative';
  retry?: { attempts?: number; delayMs?: number; maxDelayMs?: number; backoff?: number };
  dependencies?: readonly ModuleDependency[];
  permissions?: readonly string[];
  commands?: readonly string[];
  queries?: readonly string[];
  publishes?: readonly string[];
  consumes?: readonly string[];
}
```

Semántica:

- **critical**: debe quedar `READY` para que el kernel agregado sea `READY`.
- **optional**: si falla, el kernel queda `DEGRADED` y los críticos siguen operando.
- **declarative**: no tiene `start`/`health`; queda `REGISTERED` y nunca se
  publica como `READY`.

Un módulo solo se activa cuando sus dependencias obligatorias ya están
`READY`/`DEGRADED`; las dependencias declarativas no cuentan como operativas.
Los buses reciben un `RequestContext` con `correlationId`, actor y mundo; no
aceptan contexto inventado por el cliente.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3f277880010da5d92f4d12d738a4f01d8c5fbfe205eded5d3f7388957b0bc8ea -->

### Entrega durable experimental (referencia #19)

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4b92a255e6f1b010a5e4ba2895e4598ad6d72b242513d397f291d8bfadcc7189 -->

El único registro autoritativo es `runtime_events`. En el laboratorio `RoutedRuntimeStore` se inyecta como almacén del `DurableWorker`, con conexión dedicada y exclusiva para este proceso y rutas por tipo, versión y consumidor. La transacción existente del worker incorpora entregas, evento, estado, trabajo y outbox; no se abre otra transacción durante el alta. No usar una conexión de migración ni compartir el cliente con otras tareas. Un tipo sin suscripciones mantiene el comportamiento anterior. Un tipo suscrito con versión desconocida o sin causalidad revierte el lote completo y consume un intento del trabajo. El productor debe incluir `correlationId` no vacío y `causationId` no vacío o nulo para la raíz. No reescribir el histórico ni importar la migración 0003 de #19 o #26.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5ad1e7848d7462853d51a4d7ed0cc2ba0ab668fffa45ef55346827d9c2191b8f -->

El ensayo provoca dos reversiones en el segundo evento y, tras el reintento, comprueba que cada versión llega únicamente a su consumidor y que hay un solo mensaje. Esto verifica el worker real en laboratorio; el servicio normal aún no configura rutas. Antes de activar: aprobar las rutas para cada servicio, comprobar causalidad semántica, fijar el ordinal desde la base integrada y ensayar recuperación operativa.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3bf5470063f3a5a843e1234d3cc81f656f1589ec9cd38fa923fd74be9e499a56 -->

Catálogo habilitado exclusivamente por inyección en el worker de ensayo: `supply@1 → region`, `supply@2 → national`; ningún servicio operativo suscrito. Para incorporar un consumidor, validar versión y causalidad, probar con un único worker aislado, comprobar recibos por mundo y detenerlo ante divergencia. No importar eventos pasados automáticamente. `createProjectionConsumer` procesa como máximo una entrega por llamada en una conexión dedicada por instancia. La búsqueda por mundo, consumidor, tipo y versión no otorga derechos: se exige lease y fence vigentes al confirmar. Un resultado falso significa que no se confirmó una entrega, no que la cola esté vacía. El laboratorio ejecuta dos instancias por ruta y comprueba que una reconexión no repite el efecto SQL. No usar para efectos de red ni compartir conexión entre llamadas concurrentes.

<!-- /coderabbit-ai-generated:v1 -->

Recuperación manual en copia: detener al consumidor, comprobar que el efecto no se confirmó, corregir la causa y pasar la generación actual de `DEAD_LETTER` y un motivo a `recoverDeadLetter` desde una conexión de mantenimiento individual. La nueva generación y el recibo con usuario SQL se confirman juntos. Conservar el recibo; nunca reducir el fence. El ensayo interrumpe el backend entre efecto y acuse, espera el vencimiento real, reconecta y comprueba un único efecto. No exponer el método como endpoint ni conceder escritura de recuperaciones a consumidores ordinarios.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Una fila por mundo, evento y consumidor. Reclamar en conexión dedicada, fuera de otra transacción. La concesión usa hora de PostgreSQL y una generación creciente. `settle` bloquea la entrega, ejecuta solo efectos SQL de esa conexión y comprueba de nuevo la generación y vigencia antes del acuse. Si falla, revierte el efecto y se puede registrar el error con `fail`. Los efectos externos necesitan un outbox transaccional propio. Espera cuadrática en segundos y cinco intentos; tras la quinta caducidad la siguiente reclamación mueve la entrega a `DEAD_LETTER`. No hay redespacho automático de esa cola.

Laboratorio desde la raíz: compilar runtime y kernel y ejecutar `node tools/kernel-delivery/run.mjs` con `NEMESIS_TEST_PG_URL` apuntando a la base administrativa local de prueba. El migrador prueba el DDL aditivo en una base desechable con el siguiente ordinal local. No ocupa una versión del historial. Antes de activar, sincronizar con main, acordar el número contiguo, enlazar consumidores y comprobar conciliación y reintento. Reversión del ensayo: retirar el adaptador y descartar solo la base de prueba. No hay consumidores activos ni mutaciones en instalaciones reales.

## 3. Lo que el kernel no hace

<!-- /coderabbit-ai-generated:v1 -->

- No calcula saldos, impuestos ni precios.
- No abre transacciones contables.
- No valida permisos de negocio por sí solo.
- No sustituye la autorización de la API.
- No ejecuta acciones privilegiadas de un LLM.

## 4. Integración actual

`services/api/src/server.ts` construye un `Kernel` con reintentos
configurables (`KERNEL_START_ATTEMPTS`, `KERNEL_RETRY_DELAY_MS`,
`KERNEL_RETRY_MAX_DELAY_MS`) y registra los módulos `database`, `identity`,
`economy`, `game`, `policies`, `social`, `npc`, `missions` y `events`. Todos son
críticos y tienen `start` y `health` reales contra PostgreSQL. El arranque:

1. valida el grafo de dependencias;
2. conecta y comprueba PostgreSQL con reintentos;
3. ejecuta el bootstrap de la economía;
4. marca cada módulo `READY`;
5. expone `GET /health/kernel` con estado, tipo, versión, intentos y salud.

Si un módulo falla, el kernel detiene los ya arrancados y conserva el
diagnóstico. La API sigue escuchando para que `/health/live` responda y
`/health/ready` devuelva `503` con un motivo enumerado. Cada
`KERNEL_RECOVERY_INTERVAL_MS` el servidor ejecuta `recover()`: refresca la salud
y reintenta los módulos caídos. El apagado ordenado detiene los módulos en
orden inverso antes de cerrar el pool.

La migración completa de cada dominio a comandos/eventos del kernel es
incremental; el kernel no contiene reglas de negocio ni sustituye al ledger.

## 5. Health checks

La API expone:

- `GET /health/live`: el proceso responde.
- `GET /health/ready`: base de datos, migraciones esperadas y estado del kernel.
  `READY` y `DEGRADED` son 200; `STARTING`, `STOPPED` y `FAILED` son 503.
- `GET /health/kernel`: snapshot del kernel y de cada módulo.

El `HealthManager` del kernel permite añadir salud por módulo sin acoplar la API
a la implementación interna de cada servicio.

## 6. Pruebas

`packages/kernel/src/kernel.test.ts` cubre registro, dependencias, buses,
orquestador reanudable, eventos y laboratorio causal.
`packages/kernel/src/lifecycle.test.ts` cubre arranque ordenado, parada inversa,
fallo con rollback, reintentos, recuperación tras fallo de salud, módulos
opcionales/declarativos, concurrencia de `start`/`stop` y dependencias no listas.
Comando:

```bash
npm test -w @nemesis/kernel
```
