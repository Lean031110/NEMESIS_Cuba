# World Content Registry — documentación

Esta carpeta documenta la misión **World Content Registry** de NÉMESIS CUBA: la
capa de datos y herramientas que describe el mundo antes de conectarlo al motor.

El código vive en `tools/world-content/` y es autocontenido. Esta misión **no**
modifica `packages/*`, `services/*`, `apps/*`, `db/migrations`, workflows,
Dockerfiles ni el `package.json` raíz, y **no** integra recursos artísticos ni
marca ningún recurso como aprobado.

## Documentos

| Documento | Contenido |
| --- | --- |
| [`DATA_MODEL.md`](DATA_MODEL.md) | Tipos, campos, jerarquía, coordenadas, escenas, rutas, versionado y determinismo. |
| [`VALIDATION_RULES.md`](VALIDATION_RULES.md) | Catálogo completo de códigos de error, advertencia y pendiente, con su causa. |
| [`CONTRACTS.md`](CONTRACTS.md) | Contratos de integración (API de consulta), independientes del motor y del framework. |
| [`FUTURE_INTEGRATION.md`](FUTURE_INTEGRATION.md) | Cómo se conectará a Phaser y al backend en una fase posterior, sin hacerlo ahora. |
| [`CUBAN_GEOGRAPHY_SOURCES.md`](CUBAN_GEOGRAPHY_SOURCES.md) | Fuentes cubanas reales consultadas, qué es oficial, qué no, y por qué el catálogo jugable es sintético. |

## Estado

- Catálogo demo `camaguey-demo`: **válido** (0 errores, 0 advertencias, 7 pendientes).
- Pruebas: **98/98** con `node:test`, sin dependencias.
- Benchmark real con 10 000 localizaciones: ver
  `tools/world-content/reports/benchmark.md`.
- SHA-256 del catálogo:
  `22ea9c047b0538c9ff369aa9073ad4b0d2c49d08a2e1c1b1ac88b13203d1ae43`.

## Regla de oro para otros agentes

Consulta el catálogo con `createWorldService(bundle)` de
`tools/world-content/src/contracts.mjs`. No leas los JSON a mano, no dupliques sus
reglas en el backend y no edites este paquete para adaptarlo a un motor: si falta
un dato, se añade al catálogo o se amplía el contrato con una versión nueva.
