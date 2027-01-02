# Servidor y Phaser

## Autoridad

El servidor es la autoridad. En esta entrega controla y sirve:

- qué territorios y municipios existen;
- qué escena canónica tiene cada municipio;
- qué sectores existen y su hash;
- qué rutas nacionales son válidas;
- qué edificios son interactivos y qué interiores existen;
- los accesos, las salidas y los muros interiores;
- la transición autoritativa entre municipio e interior.

El cliente **no** decide rutas, accesos, permisos ni estado de publicación. La
API rechaza cuerpos con claves extra, modos desconocidos y municipios
inexistentes.

## Endpoints públicos

| Método | Ruta | Respuesta |
| --- | --- | --- |
| GET | `/public/geography/summary` | Versiones, hashes y totales. |
| GET | `/public/geography/provinces` | 16 provincias con polígono y ancla. |
| GET | `/public/geography/provinces/:code` | Provincia y sus municipios. |
| GET | `/public/geography/municipalities` | Directorio de los 168 municipios para el buscador de viaje. |
| GET | `/public/geography/municipalities/:code` | Manifiesto, portales y servicios. |
| GET | `/public/geography/municipalities/:code/scene` | Escena + interiores. |
| GET | `/public/geography/municipalities/:code/zone` | Zona jugable, obstáculos, edificios interactivos, escena y partición. |
| GET | `/public/geography/municipalities/:code/interiors/:interiorId` | Plano interior, habitaciones, puertas y muros. |
| GET | `/public/geography/municipalities/:code/sectors/:column/:row` | Sector. |
| POST | `/public/geography/route` | Plan de ruta. |
| POST | `/worlds/:worldId/players/me/travel` | Viaje autoritativo entre municipios. |
| POST | `/worlds/:worldId/players/me/interiors/enter` | Entrada autoritativa a un interior. |
| POST | `/worlds/:worldId/players/me/interiors/exit` | Salida autoritativa al acceso exterior. |

Los endpoints públicos son de solo lectura. El viaje exige sesión de jugador,
`If-Match`, `Idempotency-Key` y cuerpo estricto `{destination, mode, sequence}`.
La entrada exige `{buildingId, sequence}` y la salida `{sequence}`, siempre con
`If-Match` e `Idempotency-Key`. La migración
`0033_player_geography_zone.sql` añade `municipality_code` y `scene_id` a
`world_player_state` y la tabla `player_geography_travel`.

## Integración con Phaser

El puente está en `apps/web/src/game/geography/`:

- `httpSectorLoader.ts` carga sectores con cancelación y verificación;
- `phaserGeography.ts` añade/retira sectores en un renderer estrecho.

Pruebas con renderer falso demuestran:

- se añaden los sectores del anillo;
- no se duplican;
- al desplazarse se retiran los lejanos;
- el canvas y la posición se conservan;
- `dispose` retira todo.

## Estado de integración

`GameView` monta `NeighborhoodScene` en tres modos:

1. **Barrio piloto:** cuando la zona confirmada es
   `barrio-primer-encuentro`, conserva la geometría y los lugares `TEST_ONLY`.
2. **Municipio generado:** cuando `state.zone.sceneId` es `geo-<código>`, carga
   `/zone`, construye la partición y usa `PhaserGeographyStream` para añadir y
   retirar sectores sobre el mismo canvas. `zoneClient.ts` traduce la respuesta
   a un `Neighborhood` de colisión y al cargador HTTP de sectores.
3. **Interior:** cuando `state.zone.sceneId` es `interior-<interiorId>`, carga
   `/interiors/:interiorId`, normaliza el plano a miliunidades locales y dibuja
   habitaciones, puertas y salida. No monta streaming municipal: el interior es
   una escena pequeña y completa. La colisión y la posición siguen viniendo del
   servidor.

`GameView` muestra un selector con los edificios interactivos del municipio,
un botón para caminar hasta el acceso y otro para entrar cuando el servidor
confirma cercanía. Dentro del interior, la barra de viaje se sustituye por
**Salir del interior**, habilitado solo junto a la puerta.

El formulario de viaje acepta código o nombre de municipio y se alimenta de
`municipalityDirectory.ts` (`GET /public/geography/municipalities`). La zona se
puede reintentar sin recargar la página; el servidor sigue siendo la autoridad
del destino y de la ruta.

La cámara, el reloj mundial y el movimiento se conservan. Al cambiar de zona se
reconstruye la escena Phaser porque cambian límites y escala; el cliente de
movimiento y la posición autorizada no se recrean. La posición del jugador se
toma siempre de `state.x/state.y` confirmados por el servidor.

La cámara y el zoom se conservan al entrar y salir. El reloj mundial no se
pausa. El canvas se reconstruye al cambiar de escena porque cambian límites y
escala, pero el cliente de movimiento y la posición autorizada no se recrean.
La UI traduce los rechazos del servidor (`too-far`, `closed`, `unauthorized`,
`too_far`) a mensajes accionables.

## Movimiento autoritativo

El movimiento actual usa zonas (`worldId`) y posiciones persistidas. La
geografía aporta:

- el grafo y las rutas verificables;
- la validación de accesos;
- los puntos de aparición y salida;
- los sectores.

El viaje entre municipios y los interiores ya están implementados:

1. `world_player_state` guarda `municipality_code` y `scene_id`.
2. `POST /travel` valida municipio y modo con `planNationalRoute`, cierra la ruta
   local activa y mueve al punto de aparición del paquete de destino.
3. `POST /interiors/enter` valida edificio, distancia, estado, horario e
   interior; cierra la ruta activa y coloca al jugador en el `spawn` local.
4. `POST /interiors/exit` exige cercanía a la puerta y devuelve al acceso del
   edificio en el municipio.
5. Todas las transiciones y el incremento de versión ocurren en una
   transacción; el evento y la auditoría se registran en la misma operación.
6. Viaje e interiores son idempotentes por clave y rechazan versión obsoleta,
   secuencia desordenada, destino inexistente y cuerpos con claves extra.

La velocidad de las rutas locales se toma de la zona autoritativa
(`movementZoneFor(current).speedPerSecond`), no de una constante global. Esto
hace que una ruta municipal o interior llegue a tiempo y permite probar la
transición después de caminar hasta el acceso.

Pruebas PostgreSQL reales en `tools/p2-movement/run.mjs` cubren transición,
persistencia, idempotencia, rechazo, movimiento cardinal posterior, entrada
tras caminar al acceso, salida, salida lejana y repetición idempotente.

## Reloj mundial

El reloj mundial es continuo y no depende de la carga de escenas. El streaming
solo añade o retira geometría; no pausa el reloj ni reinicia el movimiento.

## Seguridad

- Sin credenciales en paquetes ni en respuestas.
- Sin datos personales.
- Sin escritura en base de datos.
- Sin geometría aceptada del cliente.
- `Cache-Control` público solo para artefactos inmutables con hash.
- Los errores no filtran rutas internas ni configuración.
