# Primer barrio jugable — alcance y límites

**Estado:** implementado como prototipo backend y visual mínimo.
**Contenido:** `barrio-prototipo-01` («La Ceiba»), ocho puntos de interés.
**Bandera de contenido:** `testOnly: true`, `sourceStatus: PENDING_SOURCE_VALIDATION`.

## Qué resuelve

El barrio permite ejecutar el recorrido vertical sin depender del mapa nacional:

1. El servidor entrega geometría, spawn, obstáculos y ubicaciones.
2. El cliente mueve al personaje con intenciones; nunca envía coordenadas.
3. Al acercarse a un radio, el servidor reconoce `currentLocation`.
4. `POST /worlds/:worldId/barrio/visits` registra la interacción solo si el
   personaje está dentro del radio.
5. La visita usa `Idempotency-Key` y una restricción única
   `(world_id, player_id, idempotency_key)`.
6. La visita y la posición sobreviven al reinicio de API y PostgreSQL.

## Puntos actuales

| id | tipo | uso |
|---|---|---|
| `punto-de-llegada` | arrival | spawn y primera interacción |
| `plaza-del-barrio` | plaza | encuentro |
| `bodega-la-esquina` | shop | base para compra con libreta |
| `casa-de-ana` | home | visitas y vivienda |
| `parque-de-la-loma` | park | descanso |
| `cadeca-central` | cadeca | intercambio CUP/NEM |
| `mercado-agro` | market | oferta y demanda |
| `prefectura` | government | administración |

## Lo que NO es

- No es un mapa aprobado de La Habana.
- No valida nombres, coordenadas ni distancias contra fuentes externas.
- No sustituye `GEO-001` ni los datos que requieran revisión editorial.
- No implementa todavía interiores, NPC con rutinas, compras en la bodega ni
  transporte entre municipios.

## Pruebas

- `packages/domain/src/barrio.test.ts`: geometría, radio, solape y límites.
- `tools/barrio-lab/run.mjs`: PostgreSQL real, API HTTP, idempotencia,
  aislamiento por mundo, rechazo fuera de radio y persistencia.
- `tools/e2e/run.mjs`: el teléfono muestra el barrio, visita el punto de
  llegada y comprueba la fila en el servidor.

## Siguiente paso

Reemplazar el contenido `testOnly` por el barrio canónico cuando existan
fuentes validadas. La API y las pruebas no necesitan cambiar de forma: solo la
fuente de geometría y los ids de ubicación.
