# @nemesis/geography

Geografía nacional de NÉMESIS CUBA. Un solo paquete determinista produce los 16
territorios de primer nivel, los 168 municipios, una localidad jugable por
municipio, sus barrios, calles, edificios, interiores, la red nacional de
transporte, los sectores de streaming y el atlas que consume el portal.

La silueta y las tramas urbanas son **GAME_GENERATED**: no son cartografía
oficial. Los datos administrativos son **ADMINISTRATIVE_REFERENCE**. No hay
geometría real de OSM ni de Natural Earth en este paquete.

## Módulos

| Módulo | Responsabilidad |
| --- | --- |
| `administrative.ts` | Catálogo ONEI de 16 territorios y 168 municipios. |
| `national/catalog.ts` | Silueta, provincias, islas, relieves, ríos y ubicación de municipios. |
| `rng.ts` / `canonical.ts` | Semillas deterministas y hashes SHA-256. |
| `geometry.ts` | Puntos en polígono, áreas, cajas, autointersecciones y distancias. |
| `settlement/generator.ts` | Proyección determinista de un asentamiento completo. |
| `settlement/templates.ts` | Plantillas de ciudad, pueblo, comunidad y zona industrial. |
| `settlement/buildings.ts` | Catálogo de edificios, servicios e interiores. |
| `settlement/validate.ts` | Validador del paquete municipal. |
| `settlement/access.ts` | Acceso autoritativo a edificios e interiores. |
| `settlement/sceneExport.ts` | Proyección a la escena que dibuja Phaser. |
| `navigation/graph.ts` | Grafo, A*, Dijkstra y costes por medio de transporte. |
| `navigation/nationalNetwork.ts` | Carretera, tren, ferri y avión entre municipios. |
| `streaming/partition.ts` | Sectores espaciales y anillos de vecinos. |
| `streaming/stream.ts` | Caché, precarga, cancelación y reintentos. |
| `streaming/sectors.ts` | Contenido y hash de un sector. |
| `coverage.ts` | Manifiesto, atlas y validación de los 168 municipios. |
| `nationalValidation.ts` | Auditoría nacional de cobertura, rutas y aislamiento marítimo. |

## Comandos

```bash
npm run build -w @nemesis/geography
npm test -w @nemesis/geography
npm run test:geography     # build + pruebas + artefactos sin deriva
npm run geography:generate # reescribe packages/geography/data
npm run bench:geography    # mediciones reproducibles en artifacts/
```

`npm run test:geography` es el gate de CI. Falla si el manifiesto, el atlas o
los paquetes provinciales de escena no coinciden con el código.

## Uso

```ts
import {
  ADMINISTRATIVE_CATALOG,
  coverageReport,
  generateSettlement,
  planNationalRoute,
  partitionSettlement,
  exportSettlementScene,
} from '@nemesis/geography';

const pkg = generateSettlement('cu-camaguey-camaguey');
const scene = exportSettlementScene(pkg);
const route = planNationalRoute('cu-la-habana-plaza-de-la-revolucion', pkg.manifest.municipalityId, 'car');
const sectors = partitionSettlement(pkg);
const coverage = coverageReport();
```

## Garantías

- Misma semilla y configuración: mismo hash de paquete.
- Semilla distinta: variante distinta del mismo municipio.
- Los 168 municipios generan y validan sin errores.
- Toda ruta terrestre que cruza agua exige un tramo de ferri declarado.
- Los artefactos publicados llevan hash y versión de generador.
- El paquete no contiene secretos, credenciales ni datos personales.

## Estado

La generación, cobertura, validación, atlas y API pública están completos y
probados. El adaptador de streaming para Phaser está implementado y probado con
un renderer de prueba, pero la escena jugable existente todavía no lo monta en
el canvas: ver `docs/geography/SERVER_PHASER.md`.
