# 71 — Contrato de API de movimiento autoritativo (P2)

**Estado:** contrato P2 cardinal heredado presente en `main` para la zona `TEST_ONLY`; no es la UX objetivo de producción. **NC-103 (CANÓNICO):** movimiento por destino mediante toque/clic, implementado y auditado en la rama `feat/movement-destination-camera-v2` (PR #110, Draft); no verificado en `main`. La autoridad sigue siendo el servidor: el cliente envía intención, nunca resultado.

Este documento conserva el contrato HTTP cardinal que acepta la implementación actual y es referencia de compatibilidad/migración. No debe usarse como especificación para una nueva interfaz de movimiento. Fuente objetivo: `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md`.

## 1. Identidad

- Todas las rutas exigen un principal autenticado (`Authorization: Bearer …`).
- `playerId` se obtiene del principal. **Nunca** de la URL, query o body.
- `PlayerPrincipal.worldIds`, si existe, limita los mundos permitidos; si el mundo no está incluido → 403.
- Sin `PlayerPrincipalResolver` real, el servidor usa `DenyAllPrincipalResolver` y responde 401. No hay modo de desarrollo ni bandera de entorno que lo desactive.

## 2. `GET /worlds/:worldId/players/me/position`

Crea la aparición si el jugador aún no tiene fila (punto de aparición de la zona TEST_ONLY).

**200**

```json
{
  "worldId": "test-zone-01",
  "playerId": "player-a",
  "x": 2000,
  "y": 2000,
  "facing": "south",
  "version": 1,
  "sequence": 0,
  "updatedAtMs": 1000000
}
```

Cabeceras: `ETag: "1"`, `Cache-Control: no-store`.

| Código | Cuándo |
|---|---|
| 401 | sin principal |
| 403 | mundo fuera de la autorización |
| 404 | `worldId` no cumple `^[a-z0-9][a-z0-9-]{0,63}$` |

## 3. `POST /worlds/:worldId/players/me/movement`

**Cabeceras obligatorias**

| Cabecera | Regla |
|---|---|
| `Authorization` | principal válido |
| `If-Match` | **ETag fuerte** con el formato exacto `"<versión>"`. Ausente → 428 `precondition_required`; ilegible o débil (`W/"1"`, `1`, `"1"junk`) → 400 `invalid_request` |
| `Idempotency-Key` | 8–128 caracteres `[A-Za-z0-9._:-]`; ausente/inválida → 400 |
| `Content-Type` | `application/json` |

`W/"12"` **no** es una coincidencia válida de versión: un ETag débil no garantiza que el
recurso sea idéntico byte a byte, que es lo que exige una precondición de movimiento.
RFC 9110 §13.1.1 y §8.8.2.2.

**Body** (solo estas dos claves; cualquier otra → 400)

```json
{ "direction": "east", "sequence": 1 }
```

- `direction`: `north | south | east | west`.
- `sequence`: entero seguro ≥ 1; debe ser exactamente `last_sequence + 1`.

**200** — movimiento confirmado

```json
{
  "worldId": "test-zone-01",
  "playerId": "player-a",
  "x": 3500,
  "y": 2000,
  "facing": "east",
  "version": 2,
  "sequence": 1,
  "updatedAtMs": 1000500
}
```

Cabeceras: `ETag: "2"`, `Cache-Control: no-store`, `Idempotency-Replayed: false|true`.

**Errores**

| Código | `error` | Significado |
|---|---|---|
| 400 | `invalid_request` | cabecera `If-Match`/`Idempotency-Key` o body inválido |
| 401 | `unauthenticated` | sin principal |
| 403 | `forbidden` | mundo no autorizado |
| 409 | `sequence_conflict` | secuencia repetida o fuera de orden; incluye `current` |
| 409 | `idempotency_conflict` | misma clave con intención distinta |
| 412 | `version_conflict` | `If-Match` no coincide con la versión vigente; incluye `current` y `ETag` |
| 422 | `invalid_move` | `out_of_bounds` o `blocked` |
| 428 | `precondition_required` | falta `If-Match` |

La versión obsoleta es **412 Precondition Failed** (RFC 9110 §15.5.13), no 409: la
precondición `If-Match` no se cumple. 409 queda para conflictos de secuencia e idempotencia.

Un rechazo 422 o 412 **no** modifica estado, versión ni eventos.

## 4. Idempotencia y concurrencia

- La huella de idempotencia cubre `{format, direction, sequence, expectedVersion}`. La versión
esperada forma parte de la solicitud: la misma clave con otro `If-Match` es 409, no una
repetición silenciosa. `format` (`movement-intent-v2`) permite evolucionar el contrato sin
reinterpretar claves guardadas con una huella anterior.
- Una repetición **idéntica** (misma clave, mismo cuerpo y mismo `If-Match`) devuelve la respuesta
guardada y `Idempotency-Replayed: true`; no vuelve a mover ni a insertar evento. Sigue siendo
segura aunque la posición ya se haya actualizado y la versión guardada sea antigua: el cliente
reintenta con el `If-Match` original.
- La misma clave con dirección, secuencia o `If-Match` diferentes devuelve 409.
- El aislamiento es por `(world_id, player_id)`; dos jugadores o dos mundos nunca comparten clave.
- La fila del jugador se bloquea con `FOR UPDATE`; dos peticiones con la misma versión se serializan y solo una gana.
- El estado, el evento y la clave de idempotencia se escriben en la misma transacción.
- La versión del estado y la secuencia vienen del servidor; el cliente no puede elegirlas.

## 5. Cliente (React/Phaser)

- La cola guarda `{direction, idempotencyKey}`. La **secuencia** y la **versión esperada** se
derivan al procesar el comando desde el último estado confirmado, nunca al encolarlo.
- La clave se genera al crear la intención y se conserva en los reintentos; un timeout después de
que el servidor confirmó se resuelve con la respuesta guardada.
- La secuencia 412 del servidor se reconoce como conflicto de versión y reconcilia con el estado
`current` devuelto; la intención se reintenta con la versión nueva (número acotado).
- Un fallo de transporte se reintenta con el mismo comando; si se agota, se sincroniza y solo se
da por aplicado si el servidor ya avanzó la secuencia.
- **Una sola cadena de mutaciones (AUD-07).** Las órdenes cardinales, los destinos y las
cancelaciones se ejecutan en serie, en el orden en que el jugador las pidió: ninguna petición se
solapa con otra ni compite por la misma versión. Una orden cardinal enviada antes de un destino o
de una cancelación queda sustituida por la intención más reciente y no se reencola después de ella.
Las lecturas (`refresh`) no entran en la cadena y se omiten mientras hay una mutación en curso.

## 5.1 Contrato versionado de destino (NC-103, rama de la PR #110)

La API cardinal anterior se conserva para compatibilidad y para WASD/flechas.
El movimiento principal usa un contrato aditivo, con migración
`0031_player_destination_route.sql`:

- `POST /worlds/:worldId/players/me/movement/destination`
  - Cabeceras: `Authorization`, `If-Match: "<versión>"` e `Idempotency-Key`.
  - Cuerpo: `{destination:{x,y}, sequence}`; solo enteros >= 0.
  - El servidor valida destino, calcula `findPath()` y persiste la ruta.
  - Respuesta `200`: estado confirmado + `route` (`routeId` estable, `status`,
    `destination`, `path`, `routeLength`, `travelled`, `remaining`,
    `startedAtMs`, `updatedAtMs`, `arrivedAtMs`).
  - `422 invalid_move` (`blocked`/`out_of_bounds`), `409` secuencia/idempotencia,
    `412` versión, `400`/`428` cabeceras.
- `POST /worlds/:worldId/players/me/movement/destination/cancel` con
  `{sequence}` y las mismas cabeceras; congela y marca `cancelled`.
- `GET /worlds/:worldId/players/me/position` es una **lectura derivada**: la
  posición, `travelled` y `remaining` se calculan con el reloj del servidor y la
  ruta persistida, sin escribir ni cambiar `version` ni `sequence`. Reintentos,
  cachés (`Cache-Control: no-store`) y varias instancias de la API obtienen el
  mismo resultado, porque no hay estado en memoria ni escritura por consulta.
  La única escritura de una lectura es el **cierre de la llegada**, una vez por
  ruta, con `UPDATE … WHERE status = 'active'` y los bloqueos en el orden
  jugador → ruta. Dos consultas simultáneas devuelven la misma versión.
- Un paso cardinal manual a mitad de una ruta parte de la posición **derivada**
  (no de la fila persistida), cancela la ruta y guarda su `travelled` real: el
  personaje nunca retrocede lo ya recorrido. Un destino nuevo hace lo mismo y
  marca la ruta anterior como `replaced` con su progreso.
- **Una ruta que ya llegó no se cancela (AUD-08).** Antes de cerrar la ruta
  activa, `move()`, `setDestination()` y `cancelDestination()` derivan el
  progreso en el reloj del servidor. Si alcanzó la longitud completa, la ruta
  queda `arrived` con su `arrived_at_ms` y el progreso completo, aunque ninguna
  lectura la haya cerrado todavía; solo una ruta que sigue avanzando se registra
  como `cancelled` o `replaced`. La operación continúa con normalidad: el paso
  cardinal no vuelve a mover, el destino nuevo parte del destino alcanzado y la
  cancelación devuelve la posición final.
- **Sin doble cómputo del tiempo (AUD-06).** Si había una ruta activa, el
  intervalo `started_at_ms → ahora` ya produjo el avance automático. El primer
  paso cardinal parte de la posición derivada y no recibe crédito retroactivo
  (no se reutiliza `last_move_at_ms`, que sigue siendo el inicio de la ruta).
  Ese paso actualiza `last_move_at_ms`, de modo que los pasos cardinales
  posteriores vuelven a usar su intervalo normal, una sola vez. La velocidad, los
  límites y las colisiones no cambian.
- `findPath()` devuelve solo tramos horizontales o verticales y cada tramo pasa
  `pathIsClear`, incluidos los que unen la posición real con la cuadrícula: el
  servidor interpola sobre la polilínea y una diagonal podía recortar la esquina
  de un edificio.
- Las mutaciones bloquean la fila del jugador (`FOR UPDATE`) y un índice único
  parcial garantiza una sola ruta `active`; un destino nuevo marca la anterior
  como `replaced` en la misma transacción.
- El cliente consulta el avance a un ritmo acotado (~2 veces/s), nunca por
  frame ni por píxel, y muestra la ruta como previsualización hasta que el
  servidor confirma la ruta canónica y la posición.

## 6. Flujo

1. Fastify resuelve el principal.
2. Valida cabeceras y body.
3. `PlayerStateStore` abre transacción y bloquea la fila (creándola en el spawn si falta).
4. Comprueba idempotencia, versión y secuencia.
5. `moveWithinZone` calcula el desplazamiento con el tiempo del servidor.
6. Actualiza estado, inserta el evento versionado e inserta la respuesta idempotente.
7. Confirma y responde con `ETag`.

## 7. Viaje entre municipios (geografía nacional)

`POST /worlds/:worldId/players/me/travel` es una mutación autoritativa distinta
del movimiento local. Cuerpo estricto:

```json
{ "destination": "3008", "mode": "car", "sequence": 5 }
```

Cabeceras obligatorias: `Authorization`, `If-Match: "<versión>"` e
`Idempotency-Key`. Respuestas:

- `200` con el estado nuevo (`x`, `y`, `version`, `sequence` y `zone`) y `ETag`;
- `412` versión obsoleta; `409` secuencia desordenada; `428` falta `If-Match`;
- `422` con `same_zone`, `unknown_municipality`, `unreachable`, `invalid_mode` o
  `resting`.

El servidor resuelve el municipio y el modo contra `planNationalRoute`, cierra
la ruta local activa, mueve al `spawn` del paquete y persiste
`municipality_code`/`scene_id` en la misma transacción que la versión. La
auditoría queda en `player_geography_travel`. La clave de idempotencia cubre
destino, modo, secuencia y versión esperada, nunca el municipio de origen, para
que un reintento tras la transición siga devolviendo el mismo resultado.
