# Coordenadas y geometrías

## Sistemas de coordenadas

| Ámbito | Unidad | Origen | Uso |
| --- | --- | --- | --- |
| Nacional | unidad de juego ≈ km estilizado | esquina noroeste de Cuba | Silueta, provincias, anclas, rutas. |
| Asentamiento | unidad de mundo | esquina superior izquierda del paquete | Calles, edificios, parques, interiores. |
| Escena | unidades × 2 px en la zona jugable (× 4 al exportar) | escena Phaser | Proyección visual. |
| Sector | unidades | rejilla del paquete | Streaming y caché. |

No se mezclan: una coordenada nacional nunca se usa como coordenada de escena.

## Tipos

- `Point {x, y}`: números finitos.
- `PolygonGeometry {points: Point[]}`: anillo exterior en orden; sin anillos
  interiores en esta versión.
- `Bounds {x, y, width, height}`: caja alineada a ejes.
- `RoadStrip`: franja horizontal o vertical con `at`, `width` y `sidewalk`.

## Reglas geométricas

1. Todo punto y dimensión debe ser finito.
2. Un polígono necesita al menos tres puntos y área positiva.
3. No se permiten autointersecciones en provincias, islas ni países.
4. Las cajas tienen ancho y alto positivos.
5. Un edificio no puede solaparse con otro.
6. Un edificio no puede invadir la calzada ni la acera.
7. Un nodo o calzada no puede salir del `bounds` del asentamiento.
8. Los interiores usan coordenadas absolutas del edificio, no locales.
9. Los sectores cubren todo el `bounds` sin huecos.
10. Las rutas nacionales usan los anclas de municipio, no coordenadas inventadas
    por el cliente.

## Utilidades

`geometry.ts` implementa sin dependencias externas:

- `pointInPolygon`, `pointInBounds`;
- `signedArea`, `area`, `centroid`;
- `polygonSelfIntersects`;
- `boundsOf`, `boundsOverlap`, `boundsIntersection`;
- `distance`, `distanceToSegment`, `distanceToPolygonEdge`;
- `convexHull`, `rectanglePolygon`.

Las pruebas cubren polígonos vacíos, degenerados, autointersectados, puntos en
el borde, cajas disjuntas y envolventes convexas.

## Proyección a Phaser

`exportSettlementScene(pkg)` multiplica por `SCENE_PIXELS_PER_UNIT = 4` solo al
dibujar la escena exportada. La zona jugable usa `MUNICIPAL_PIXELS_PER_UNIT = 2`
(2 px por unidad, 0,002 px por miliunidad) para que el encuadre inicial de la
cámara incluya manzana, avenidas y servicios sin alejar el zoom del jugador. Es
una escala de presentación: las colisiones y la geometría del paquete no cambian.
La cámara y el zoom existentes siguen funcionando porque la escena conserva el
contrato `TerritorySceneConfig`: tamaño, plantilla, suelo, calles, parques,
edificios, decoraciones, costa y puntos interactivos.

## Costa

`pkg.coast` guarda el lado (`north`/`south`), la altura del mar y la altura de la
playa. La escena las convierte en franjas. Un municipio costero puede tener
zonas interiores sin playa; el perfil se decide por asentamiento.
