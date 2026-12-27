# Partición de escenas y streaming

## Sectores

`partitionSettlement(pkg, sectorSize = 420)` divide la escena en una rejilla de
sectores. Cada sector conoce:

- columnas y filas;
- `bounds`;
- ids de edificios, calles, calzadas, parques, portales, nodos y tramos;
- su anillo de vecinos.

Los sectores cubren todo el `bounds`; ningún edificio queda fuera. Un edificio
pertenece a un solo sector (el de su centro).

## Identidad

Formato: `geo-3008#3-2` = escena del municipio `3008`, columna 3, fila 2.

El hash del sector es:

```
sha256( hashDelPaquete + "|" + idDelSector )
```

Cualquier cambio en la ciudad invalida todos sus sectores.

## SceneStreamManager

Opciones: `loader`, `partition`, `cacheSize` (por defecto 12), `concurrency`
(3), `loadRing` (1), `maxRetries` (1), `expectedVersion`.

Comportamiento:

1. `focusSector(point)` calcula el sector actual y el anillo de precarga.
2. `refresh()` carga el sector actual y los vecinos que falten.
3. Si un sector ya está cargado, cuenta un acierto de caché.
4. Si ya está cargando, no duplica la solicitud.
5. Al cambiar de foco, aborta solicitudes del foco anterior.
6. Una respuesta tardía de un foco anterior se descarta como `stale`.
7. Verifica id, escena, versión y hash de 64 caracteres.
8. Si la caché supera el límite, desaloja el sector más antiguo que no sea el
   actual.
9. `retryFailed()` reintenta solo los sectores en error.
10. `dispose()` aborta todo y vacía la caché.

Nunca se carga Cuba entera: solo el sector actual, su anillo y lo que quede en
caché.

## Endpoints

- `GET /public/geography/municipalities/:code/scene` — escena completa + interiores.
- `GET /public/geography/municipalities/:code/zone` — zona, obstáculos, escena y partición.
- `GET /public/geography/municipalities/:code/sectors/:column/:row` — un sector.
- Ambos devuelven `ETag` y `Cache-Control: public, max-age=31536000, immutable`.
- `If-None-Match` devuelve `304`.

## Cargador HTTP del cliente

`apps/web/src/game/geography/httpSectorLoader.ts`:

- traduce `#col-row` a la URL del endpoint;
- pasa la señal de cancelación a `fetch`;
- rechaza respuestas con hash incorrecto o error HTTP;
- comprueba que el hash coincide con el esperado para la escena.

## Carga en el juego

`apps/web/src/game/geography/zoneClient.ts`:

- pide `/zone` cuando cambia `state.zone.sceneId`;
- convierte la partición plana en `byId`;
- construye un `Neighborhood` con obstáculos, spawn y velocidad de juego;
- crea el cargador de sectores con el hash de escena confirmado.

`GameView` reconstruye `NeighborhoodScene` solo al cambiar de zona. Dentro de
una zona, `NeighborhoodScene` crea `PhaserGeographyStream` y refresca el foco
con la posición autorizada cada ~450 ms; el canvas no se destruye entre
sectores. `PhaserSectorRenderer` dibuja calzadas, parques, edificios y portales.

## Puente Phaser

`PhaserGeographyStream` envuelve el manager y un `SectorViewRenderer`:

```ts
interface SectorViewRenderer {
  addSector(payload): void;
  removeSector(sectorId): void;
  setActiveSector(sectorId): void;
}
```

En cada `update()`:

- añade sectores nuevos al renderer;
- retira los que salieron de la caché;
- marca el activo.

No destruye el canvas, no reinicia la cámara y no toca la posición del jugador.
La posición solo cambia cuando el servidor la confirma; el puente se limita a
enfocar el sector correspondiente.

## Recuperación

- Fallo transitorio: queda en error y `retryFailed()` lo reintenta.
- Respuesta incompleta: se rechaza por falta de campos o hash inválido.
- Pérdida de conexión: el `fetch` rechaza; el manager conserva el resto de
  sectores cargados.
- Solicitud cancelada: no se cachea ni se presenta.
- Descarga fallida: no se elimina el sector actual ya cargado.

## Presupuestos

Medición en Node del entorno (no certificación física):

| Operación | Tiempo |
| --- | ---: |
| Generar 168 paquetes | ~437 ms |
| Validar 168 paquetes | ~354 ms |
| Exportar 16 paquetes de escena | ~66 ms |
| Cargar 9 sectores en memoria | ~1 ms |
| Segunda carga desde caché | ~0,07 ms |

El presupuesto de red depende del tamaño del sector y del servidor; el endpoint
sirve solo la geometría del sector, no la ciudad completa.

## Pruebas

- cobertura de todos los edificios por sector;
- anillo de vecinos;
- carga inicial, caché y no duplicación;
- cancelación al cambiar de foco;
- hash y versión incorrectos;
- reintento tras fallo;
- límite de caché y conservación del sector actual;
- respuesta tardía descartada;
- `dispose` sin solicitudes vivas.
