# NÉMESIS Kernel

**Paquete:** `@nemesis/kernel`
**Estado:** implementado y probado (9 pruebas); integrado por los servicios.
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

La API y el worker usan el runtime durable (reloj, scheduler, outbox) y el
`EconomyStore`; el kernel aporta contratos y laboratorio. La migración completa
de cada dominio a comandos/eventos del kernel es incremental y no se declara
terminada.

## 5. Health checks

La API expone:

- `GET /health/live`: el proceso responde.
- `GET /health/ready`: base de datos y migraciones esperadas.

El `HealthManager` del kernel permite añadir salud por módulo sin acoplar la API
a la implementación interna de cada servicio.

## 6. Pruebas

`packages/kernel/src/kernel.test.ts` cubre registro, dependencias, buses,
orquestador reanudable, eventos y laboratorio causal. Comando:

```bash
npm test -w @nemesis/kernel
```
