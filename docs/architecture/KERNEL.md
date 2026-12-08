# NÉMESIS Kernel

**Paquete:** `@nemesis/kernel`
**Estado:** implementado y probado (13 pruebas); el servidor lo usa para el ciclo
de vida y publica `/health/kernel`.
**Regla:** el kernel coordina, no contiene lógica de negocio.

## 1. Responsabilidades

| Responsabilidad | Implementación |
|---|---|
| Registro de módulos | `ModuleRegistry` con manifiesto, versión, propietario y permisos |
| Dependencias | validación de dependencias obligatorias y detección de ciclos |
| Ciclo de vida | estados de módulo y transiciones controladas |
| Comandos y consultas | `CommandBus`, `QueryBus` con contexto de correlación |
| Eventos | `EventBus` con entregas persistentes y consumidores idempotentes |
| Orquestación | `WorldOrchestrator` con pasos reanudables y `WorkflowStore` |
| Ciclo de vida | `Kernel` arranca por dependencias, detiene en orden inverso y agrega salud |
| Tiempo | `TimeCoordinator` con prioridad y dependencias por tick |
| Salud | `HealthManager` con estado por módulo |
| Laboratorio causal | `CausalLab` y `TestOnlyConsumerQueue` para pruebas deterministas |

## 2. Contratos principales

```ts
interface ModuleManifest {
  id: string;
  name: string;
  version: string;
  owner: string;
  dependencies?: readonly ModuleDependency[];
  permissions?: readonly string[];
  commands?: readonly string[];
  queries?: readonly string[];
  publishes?: readonly string[];
  consumes?: readonly string[];
}
```

Un módulo declara lo que publica y consume. El registro rechaza duplicados y
dependencias no satisfechas. Los buses reciben un `RequestContext` con
`correlationId`, actor y mundo; no aceptan contexto inventado por el cliente.

## 3. Lo que el kernel no hace

- No calcula saldos, impuestos ni precios.
- No abre transacciones contables.
- No valida permisos de negocio por sí solo.
- No sustituye la autorización de la API.
- No ejecuta acciones privilegiadas de un LLM.

## 4. Integración actual

`services/api/src/server.ts` construye un `Kernel` y registra los módulos
`database`, `identity`, `economy`, `game`, `policies`, `social`, `npc`,
`missions` y `events`. El arranque:

1. valida el grafo de dependencias;
2. conecta y comprueba PostgreSQL;
3. ejecuta el bootstrap de la economía;
4. marca cada módulo `READY`;
5. expone `GET /health/kernel` con estado, versión y salud por módulo.

Si un módulo falla, el kernel detiene los ya arrancados y conserva el
diagnóstico. La API sigue escuchando para que `/health/live` responda y
`/health/ready` devuelva `503` con un motivo enumerado. El apagado ordenado
detiene los módulos en orden inverso antes de cerrar el pool.

La migración completa de cada dominio a comandos/eventos del kernel es
incremental; el kernel no contiene reglas de negocio ni sustituye al ledger.

## 5. Health checks

La API expone:

- `GET /health/live`: el proceso responde.
- `GET /health/ready`: base de datos, migraciones esperadas y estado del kernel.
- `GET /health/kernel`: snapshot del kernel y de cada módulo.

El `HealthManager` del kernel permite añadir salud por módulo sin acoplar la API
a la implementación interna de cada servicio.

## 6. Pruebas

`packages/kernel/src/kernel.test.ts` cubre registro, dependencias, buses,
orquestador reanudable, eventos y laboratorio causal.
`packages/kernel/src/lifecycle.test.ts` cubre arranque ordenado, parada inversa,
fallo con rollback y salud agregada. Comando:

```bash
npm test -w @nemesis/kernel
```
