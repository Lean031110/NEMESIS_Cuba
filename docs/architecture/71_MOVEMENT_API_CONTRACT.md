# 71 — Contrato de API de movimiento autoritativo (P2)

**Estado:** IMPLEMENTED en `feat/p2-authoritative-player-movement`.
**Autoridad:** servidor. El cliente envía intención, nunca resultado.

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
| `If-Match` | `"<versión>"` o `W/"<versión>"`; ausente → 428 `precondition_required` |
| `Idempotency-Key` | 8–128 caracteres `[A-Za-z0-9._:-]`; ausente/inválida → 400 |
| `Content-Type` | `application/json` |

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
| 400 | `invalid_request` | cabecera o body inválido |
| 401 | `unauthenticated` | sin principal |
| 403 | `forbidden` | mundo no autorizado |
| 409 | `version_conflict` | `If-Match` no coincide; incluye `current` |
| 409 | `sequence_conflict` | secuencia repetida o fuera de orden; incluye `current` |
| 409 | `idempotency_conflict` | misma clave con intención distinta |
| 422 | `invalid_move` | `out_of_bounds` o `blocked` |
| 428 | `precondition_required` | falta `If-Match` |

Un rechazo 422 **no** modifica estado, versión ni eventos.

## 4. Idempotencia y concurrencia

- El hash de idempotencia cubre `{direction, sequence}`. Una repetición idéntica devuelve la respuesta guardada y `Idempotency-Replayed: true`; no vuelve a mover ni a insertar evento.
- La misma clave con otro cuerpo devuelve 409.
- La fila del jugador se bloquea con `FOR UPDATE`; dos peticiones con la misma versión se serializan y solo una gana.
- El estado, el evento y la clave de idempotencia se escriben en la misma transacción.
- La versión del estado y la secuencia vienen del servidor; el cliente no puede elegirlas.

## 5. Flujo

1. Fastify resuelve el principal.
2. Valida cabeceras y body.
3. `PlayerStateStore` abre transacción y bloquea la fila (creándola en el spawn si falta).
4. Comprueba idempotencia, versión y secuencia.
5. `moveWithinZone` calcula el desplazamiento con el tiempo del servidor.
6. Actualiza estado, inserta el evento versionado e inserta la respuesta idempotente.
7. Confirma y responde con `ETag`.
