# Integración de la geografía con el juego

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:15aca425ad705936fbaff6bc5d816a7a58388b9e921271146e415b63db4f3523 -->

El núcleo se valida con datos sintéticos TEST_ONLY. Los puntos de [GeoNames](SETTLEMENTS.md) (CC BY 4.0) y la línea de [Natural Earth](CORRIDOR.md) (dominio público) son referencias, no mapas urbanos ni rutas jugables. No hay polígonos administrativos certificados ni escenas reales de Camagüey habilitadas. GEO-001 sigue en `PENDING_SOURCE_VALIDATION`.

<!-- /coderabbit-ai-generated:v1 -->

## 1. Lo que ya existe y no se sustituye

| Sistema | Dónde vive | Qué se conserva |
|---|---|---|
| Movimiento autoritativo | `packages/domain/src/movement.ts`, `services/api/src/movement.ts` | autoridad del servidor, ventana de tiempo, idempotencia, rechazo de saltos |
| Escenas territoriales | `packages/domain/src/scene.ts`, `apps/web/src/game/territory/` | modelo de escena, plantillas, validación, publicación |
| Lugares interactivos | PR #70 (`placeInteraction.ts`) | selección táctil y proximidad autoritativa |
| Metabolismo y reloj | PR #65 | consumo de tiempo y energía; no se sobrescribe |
| Catálogo administrativo | `apps/web/src/territory/data/cuba-territories.json` | 184 registros, códigos y jerarquía |

La geografía **añade** una capa de datos y navegación. No reemplaza el contrato
de movimiento ni el sistema de lugares.

## 2. Brecha actual

`MovementZone` es una zona rectangular con obstáculos rectangulares y pasos
cardinales (`north`, `south`, `east`, `west`). `TEST_ZONE` es sintética y está
marcada `testOnly`. No puede representar calles curvas, aceras, polígonos de
edificios ni rutas por destino.

La integración debe evolucionar el contrato sin romperlo:

1. **Mantener** `MovementZone`, `moveWithinZone` y `TEST_ZONE` para pruebas y
   compatibilidad.
2. **Añadir** un modo de movimiento por destino sobre la red geográfica.
3. **Adaptar** la zona rectangular a una escena geográfica cuando el mundo sea
   real.

## 3. Unidades y coordenadas

| Capa | Unidad | Conversión |
|---|---|---|
| Fuente | grados EPSG:4326 | solo en importación y depuración |
| Paquete normalizado | metros locales | — |
| Dominio / API | miliunidades | `metros × 1000` |
| Phaser | píxeles | `metros × pixelsPerUnit` de la escena |
| Pantalla | píxeles | cámara de Phaser |

Regla: **Phaser nunca recibe grados**. El servidor nunca recibe píxeles. La
conversión de metros a miliunidades es exacta (`×1000`), y la de metros a píxeles
depende del LOD de la escena.

## 4. Contrato de movimiento por destino

Propuesta aditiva, compatible con el endpoint actual
`POST /worlds/:worldId/players/me/movement`:

```http
POST /worlds/:worldId/players/me/travel
Content-Type: application/json
If-Match: "<revision>"
Idempotency-Key: "<uuid>"

{
  "destination": { "x": 123450, "y": 67890 },
  "mode": "pedestrian",
  "elapsedMs": 1000,
  "sceneId": "cuba-camaguey-centro--3-4"
}
```

Respuesta confirmada:

```json
{
  "kind": "travelled",
  "state": {
    "position": { "x": 123450, "y": 67890 },
    "sceneId": "cuba-camaguey-centro--3-4",
    "nodeId": "osm:1529590749",
    "revision": 42
  },
  "route": {
    "distance": 812.4,
    "nodeIds": ["osm:1529590749", "…"],
    "geometry": [[0, 0], [12.5, 4.2]]
  }
}
```

Reglas del servidor:

1. Comprueba la posición actual y la revisión (`If-Match`).
2. Verifica que el destino esté sobre la red publicada.
3. Calcula la ruta con el grafo del paquete activo.
4. Comprueba que la distancia sea compatible con `elapsedMs` y la velocidad
   autorizada (con margen).
5. Confirma la posición en el nodo o punto de la arista.
6. Actualiza `sceneId` si cruzó un portal.
7. Publica el evento a los demás jugadores.

Rechazos: `destination_not_on_network`, `no_route`, `too_far`, `invalid_elapsed`,
`scene_mismatch`, `stale_revision`.

## 5. Predicción en el cliente

El cliente puede animar el desplazamiento por la polilínea devuelta para que se
vea fluido. La posición **confirmada** sigue siendo la del servidor. Si la
predicción se desvía más de un umbral (por ejemplo, 0,5 m), el cliente se
corrige con la posición confirmada.

El cliente no puede:

- cambiar el destino después de enviarlo sin una nueva petición,
- atravesar una pared porque su predicción lo permita,
- confirmar una posición,
- cambiar de escena sin que el servidor lo valide.

## 6. Escenas y transiciones

- El servidor mantiene `sceneId` y `nodeId` por jugador.
- El cliente carga la escena con `createSceneStore` y precarga vecinas.
- Al cruzar un portal, el servidor actualiza `sceneId` y conserva la posición.
- Si la escena destino no está publicada, el servidor limita el movimiento al
  borde y devuelve `scene_not_published`.
- La transición exterior → interior la valida el servidor: edificio existente,
  entrada publicada, distancia máxima y plantilla de interior disponible.
- La transición interior → exterior devuelve al jugador a la entrada.

## 7. Edificios y accesos

Un edificio no es transitable por tener una entrada dibujada. El contrato exige:

- `buildingId` publicado,
- `entrance` con coordenada y nodo de red,
- `interiorSceneId` publicado,
- validación de distancia y de que el jugador está en el exterior.

En las pruebas sintéticas, las entradas se derivan geométricamente. En
producción deben venir de un nodo `entrance` de la fuente o de una tabla de
accesos revisada. La heurística no se publica como dato.

## 8. Convivencia con PR #65 (metabolismo y reloj)

- El tiempo de viaje se descuenta del reloj autoritativo, no del reloj del
  cliente.
- El coste energético se calcula con el sistema de parámetros existente. La
  geografía solo aporta distancia, modo y pendiente si está disponible.
- No se añaden tarifas ni velocidades nuevas. Se usan las que ya existan.
- Los cambios de movimiento de PR #65 deben integrarse sobre el adaptador
  geográfico, no en paralelo.

## 9. Convivencia con PR #70 (lugares interactivos)

- La selección táctil sigue siendo la misma.
- La proximidad se valida en el servidor contra la posición confirmada.
- La geografía añade la comprobación de que el lugar es alcanzable por la red.
- No se crea un segundo sistema de interacción.

## 10. Migración desde `TEST_ZONE`

1. Mantener `TEST_ZONE` para pruebas unitarias del dominio.
2. Añadir `GeoMovementSurface` que implemente la misma interfaz de validación
   de tiempo y distancia, pero con grafo.
3. Cambiar el mundo de producción a `GeoMovementSurface` cuando el paquete del
   municipio esté `navigation-ready`.
4. Eliminar `TEST_ZONE` del camino de producción, no de las pruebas.
5. Marcar `testOnly: true` en cualquier zona sintética que quede.

## 11. API geográfica de solo lectura

Para el cliente y las herramientas:

| Ruta | Uso |
|---|---|
| `GET /geo/packages` | paquetes publicados, versión y hash |
| `GET /geo/packages/:bundleId` | metadatos, fuentes, extensión y estados |
| `GET /geo/scenes/:sceneId` | escena con hash verificable |
| `GET /geo/scenes?bundleId=&lod=&bbox=` | lista de escenas |
| `GET /geo/route?from=&to=&mode=` | ruta de solo lectura para depuración |
| `GET /geo/coverage` | matriz nacional de cobertura |

Ninguna ruta de escritura es pública. La publicación pasa por el flujo de
contenido y validación.

## 12. Pruebas de integración

El simulador de servidor con geometría real del piloto (`geo-pilot.test.mjs`) **no
está incluido** en esta entrega: dependía de artefactos reales no validados. Las
pruebas actuales (`geo-road-graph.test.mjs`, `geo-partition.test.mjs`,
`geo-consolidacion.test.mjs`) cubren con datos sintéticos `TEST_ONLY`:

- conectividad derivada de `sourceNodeIds` y cruces sin nodo,
- movimiento por destino con límite de distancia/tiempo,
- rechazo de destino fuera de la red,
- portales recíprocos y continuidad entre escenas,
- `contentHash` verificable y rechazo de escena manipulada.

Cuando exista un adaptador de producción y un paquete validado, estas pruebas
deben ejecutarse contra el servicio real, no contra un simulador.

## 13. Riesgos

| Riesgo | Mitigación |
|---|---|
| Divergencia entre cliente y servidor | el servidor confirma; el cliente corrige |
| Escenas de versión distinta | hash y versión por escena; rechazo si no coincide |
| Paquete grande en móvil | teselas, LOD, caché y presupuesto de bytes |
| Cambio de partición borra posiciones | guardar por nodo/coordenada, no por índice |
| PR #65 cambia el reloj | integrar el adaptador sobre el reloj autoritativo |
| PR #70 duplica interacción | reutilizar `placeInteraction` |
