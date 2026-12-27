# Servidor y Phaser

## Autoridad

El servidor es la autoridad. En esta entrega controla y sirve:

- qué territorios y municipios existen;
- qué escena canónica tiene cada municipio;
- qué sectores existen y su hash;
- qué rutas nacionales son válidas;
- qué edificios son interactivos y qué interiores existen;
- los accesos y salidas válidos (funciones del paquete, listas para el servicio
  de movimiento).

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
| GET | `/public/geography/municipalities/:code/zone` | Zona jugable, obstáculos, escena y partición. |
| GET | `/public/geography/municipalities/:code/sectors/:column/:row` | Sector. |
| POST | `/public/geography/route` | Plan de ruta. |
| POST | `/worlds/:worldId/players/me/travel` | Viaje autoritativo entre municipios. |

Los endpoints públicos son de solo lectura. El viaje exige sesión de jugador,
`If-Match`, `Idempotency-Key` y cuerpo estricto `{destination, mode, sequence}`.
La migración `0033_player_geography_zone.sql` añade `municipality_code` y
`scene_id` a `world_player_state` y la tabla `player_geography_travel`.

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

`GameView` monta `NeighborhoodScene` en dos modos:

1. **Barrio piloto:** cuando la zona confirmada es
   `barrio-primer-encuentro`, conserva la geometría y los lugares `TEST_ONLY`.
2. **Municipio generado:** cuando `state.zone.sceneId` es `geo-<código>`, carga
   `/zone`, construye la partición y usa `PhaserGeographyStream` para añadir y
   retirar sectores sobre el mismo canvas. `zoneClient.ts` traduce la respuesta
   a un `Neighborhood` de colisión y al cargador HTTP de sectores.

El formulario de viaje acepta código o nombre de municipio y se alimenta de
`municipalityDirectory.ts` (`GET /public/geography/municipalities`). La zona se
puede reintentar sin recargar la página; el servidor sigue siendo la autoridad
del destino y de la ruta.

La cámara, el reloj mundial y el movimiento se conservan. Al cambiar de zona se
reconstruye la escena Phaser porque cambian límites y escala; el cliente de
movimiento y la posición autorizada no se recrean. La posición del jugador se
toma siempre de `state.x/state.y` confirmados por el servidor.

Límites conocidos: no hay interiores navegables en el canvas municipal; el
paquete y sus validadores de acceso/salida existen, pero la transición a un
plano interior es una tarea posterior. El barrio piloto sí conserva sus lugares
interactivos.

## Movimiento autoritativo

El movimiento actual usa zonas (`worldId`) y posiciones persistidas. La
geografía aporta:

- el grafo y las rutas verificables;
- la validación de accesos;
- los puntos de aparición y salida;
- los sectores.

El viaje entre municipios ya está implementado:

1. `world_player_state` guarda `municipality_code` y `scene_id`.
2. `POST /travel` valida municipio y modo con `planNationalRoute`, cierra la ruta
   local activa y mueve al punto de aparición del paquete de destino.
3. La transición y el incremento de versión ocurren en una transacción; el
   evento y `player_geography_travel` se registran en la misma operación.
4. El viaje es idempotente por clave y rechaza municipio propio, destino
   inexistente, modo no permitido, versión obsoleta y secuencia desordenada.

Pruebas PostgreSQL reales en `tools/p2-movement/run.mjs` cubren transición,
persistencia, idempotencia, rechazo y movimiento cardinal posterior.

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
