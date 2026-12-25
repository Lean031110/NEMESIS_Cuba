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
| Eventos | `EventBus` con entregas persistentes y consumidores idempotentes |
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

## 3. Lo que el kernel no hace

- No calcula saldos, impuestos ni precios.
- No abre transacciones contables.
- No valida permisos de negocio por sí solo.
- No sustituye la autorización de la API.
- No ejecuta acciones privilegiadas de NPC, diálogo ni módulos automáticos.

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
