# Pruebas y validación

## Suites

| Suite | Comando | Pruebas |
| --- | --- | ---: |
| Paquete de geografía | `npm test -w @nemesis/geography` | 73 |
| Web (incluye atlas, escenas y cliente de movimiento) | `npm test -w @nemesis/web` | 462 |
| API (incluye geografía pública y zona interior) | `npm test -w @nemesis/api` | 168 |
| P2 PostgreSQL (movimiento, viaje e interiores) | `npm run test:pg-p2` | 44 |
| Gate geográfico | `npm run test:geography` | Build + 73 + artefactos |

## Cobertura por área

### Catálogo administrativo

16 territorios, 15 provincias, 1 municipio especial, 168 municipios, ids y
códigos únicos, jerarquía, capitales, ubicación nacional y auditoría.

### Geometría

Puntos en polígono, borde, áreas, centroides, autointersecciones, cajas,
solapamientos, distancias, envolvente convexa y polígonos degenerados.

### Generación

Determinismo con la misma semilla, variación con otra semilla, variedad entre
municipios, validación de los 168, servicios esenciales, ausencia de solapes,
accesos y procedencia.

### Interiores y accesos

Interior por edificio interactivo, puerta exterior única, habitaciones dentro de
la huella, acceso correcto, lejano, cerrado, no autorizado, inexistente y salida
exterior.

### Navegación

Rutas locales, accesos peatonales, calles cerradas, A* vs Dijkstra, rutas
provinciales, ferri, tren, avión, aislamiento marítimo, alternativas, enlace
bloqueado y grafo de 168 nodos.

### Streaming

Partición completa, anillo, caché, no duplicación, cancelación, hash y versión
incorrectos, reintento, límite de caché, respuestas tardías y `dispose`.

### Atlas

16 provincias, municipios por provincia, búsqueda, teclado, zoom, miga de pan,
apertura de trama urbana, detalle y aviso `GAME_GENERATED`.

### Escenas compartidas

Los 168 paquetes se parsean con `parseSceneConfig` y pasan
`blockingFindings(validateSceneConfig(...))` sin errores. Cada `territoryId`
existe en el catálogo administrativo.

### API

Resumen, provincias, municipio, escena con ETag/304, zona con edificios
interactivos, interior con ETag/304, sector con ETag/304, rutas válidas, ferri a
la Isla, cuerpos inválidos, modos desconocidos, municipios inexistentes,
sectores inválidos y rutas imposibles.

## CI

`.github/workflows/ci.yml` ejecuta:

```
npm run test:geography
```

después de las comprobaciones territoriales y antes de `npm test`. El gate:

1. construye `@nemesis/geography`;
2. ejecuta las 73 pruebas del paquete;
3. compara los 16 paquetes, el atlas, el manifiesto y el informe de cobertura
   byte a byte con `data/`.

El job de navegador (`e2e-browser.yml`/`tools/e2e/run.mjs`) incluye un paso
`atlas-geografia` que abre `/mundo`, entra en Camagüey, abre el municipio 3008,
espera la trama y ejecuta axe. Requiere PostgreSQL y build, como el resto del
E2E. Los pasos `viaje-municipal` e `interior-municipal` verifican la transición
2301 → 3008, la entrada a la cafetería, el dibujo del canvas interior, la salida
al acceso y la posición autorizada resultante.

## E2E y tamaños

El E2E recorre 360×640, 390×844, 768×1024, 1280×720 y 1366×768. El nuevo paso
se ejecuta en los cinco tamaños y comprueba desbordamiento horizontal y axe.

Además, `npm run test:geography:browser` sirve `apps/web/dist` sin base de datos
y recorre seis tamaños, incluido 640×360 horizontal:

- espera el atlas y comprueba el aviso `GAME_GENERATED`;
- busca «Camagüey»;
- acerca y aleja;
- abre la provincia 30 y el municipio 3008;
- comprueba que el detalle muestra Camagüey y 3008;
- mide desbordamiento horizontal;
- ejecuta axe WCAG 2.2 AA sobre la trama urbana y el mapa nacional.

Resultado local del 2026-12-25: **6/6 tamaños sin desbordamiento, sin
violaciones graves o críticas y sin errores de página**. Capturas en
`artifacts/geography-browser/2026-12-25T22-59-43-044Z/` (ignorado por git).
El workflow `.github/workflows/e2e-browser.yml` ejecuta este mismo comando sobre
cada PR.

La ejecución E2E completa se lanzó en el contenedor con PostgreSQL 17 embebido
y `LD_LIBRARY_PATH` apuntando a `libpq`:

- `E2E_VIEWPORTS=360x640 npm run test:e2e`: **E2E OK**, incluido
  `interior-municipal` y axe;
- `npm run test:e2e` con los cinco tamaños (360×640, 390×844, 768×1024,
  1280×720, 1366×768): **E2E OK**;
- capturas en `artifacts/e2e/my6k85jw_1uar/` (ignorado por git).

Los checks de CI se consultan sobre el SHA final de la PR; no se copian aquí
para que el documento no quede obsoleto tras cada commit.

## Rendimiento

`npm run bench:geography` escribe `artifacts/geography-bench.json` (ignorado por
git). Medición local del entorno:

| Operación | Tiempo |
| --- | ---: |
| Generar 168 paquetes | ~437 ms |
| Validar 168 paquetes | ~354 ms |
| Exportar 16 bundles | ~66 ms |
| Cargar 9 sectores en memoria | ~1 ms |
| Segunda carga desde caché | ~0,07 ms |
| Heap tras generar y validar | ~35 MB |

No es una certificación en hardware físico. Falta medir FPS, memoria de GPU y
latencia de red en un móvil modesto.

## Viaje municipal y zona autoritativa

La entrega de integración añade:

- migración `0033_player_geography_zone.sql` (zona persistida y auditoría de viajes);
- `POST /worlds/:worldId/players/me/travel`, con `If-Match`, idempotencia y
  cuerpo estricto;
- `GET /public/geography/municipalities/:code/zone`, que sirve zona, obstáculos,
  escena y partición;
- `zoneClient.ts` y el montaje de sectores en `NeighborhoodScene`.

Pruebas ejecutadas localmente:

| Suite | Resultado |
| --- | --- |
| `npm test -w @nemesis/web` | 462/462 |
| `npm test -w @nemesis/api` | 168/168 |
| `npm run test:geography` | 73/73 |
| `npm run test:pg-p2` (PostgreSQL 17) | 44/44 |
| `npm run lint` / `npm run design:check` | sin errores |
| `npm run test:e2e` (5 tamaños) | E2E OK; incluye `viaje-municipal`, `interior-municipal` y recarga persistente |

El paso `viaje-municipal` escribe `Camagüey` en el buscador (no un código),
espera el HUD confirmado y una respuesta 200 de `/sectors/:column/:row`,
comprueba `/zone` y recarga la página para verificar que el municipio sigue
siendo Camagüey. `interior-municipal` selecciona la cafetería, camina al acceso,
espera la respuesta del plano, entra, comprueba `zone.kind = interior` y las
dimensiones locales, captura el canvas, sale y verifica el regreso a `geo-3008`
con la posición del acceso.

## Pruebas de regresión

Los cambios de geografía no tocan el reloj mundial, la cámara ni la economía.
El movimiento cardinal y por destino se conserva; P2 y E2E cubren ambos. La
zona piloto mantiene sus siete lugares y el HUD usa el nombre del lugar dentro
del barrio piloto, no el nombre del municipio de referencia.

Las suites generales del repositorio siguen siendo la referencia para regresión;
deben ejecutarse en CI sobre el HEAD del PR.
