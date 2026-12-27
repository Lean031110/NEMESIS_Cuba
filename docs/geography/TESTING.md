# Pruebas y validación

## Suites

| Suite | Comando | Pruebas |
| --- | --- | ---: |
| Paquete de geografía | `npm test -w @nemesis/geography` | 72 |
| Atlas web y escenas | `npx vitest run --root apps/web src/geography src/game/geography` | 20 |
| API pública | `npx vitest run --root services/api src/geography.test.ts` | 9 |
| Gate completo | `npm run test:geography` | Build + 72 + artefactos |

Total de pruebas geográficas nuevas: **101**.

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

Resumen, provincias, municipio, escena con ETag/304, sector con ETag/304,
rutas válidas, ferri a la Isla, cuerpos inválidos, modos desconocidos,
municipios inexistentes, sectores inválidos y rutas imposibles.

## CI

`.github/workflows/ci.yml` ejecuta:

```
npm run test:geography
```

después de las comprobaciones territoriales y antes de `npm test`. El gate:

1. construye `@nemesis/geography`;
2. ejecuta las 72 pruebas del paquete;
3. compara los 16 paquetes, el atlas, el manifiesto y el informe de cobertura
   byte a byte con `data/`.

El job de navegador (`e2e-browser.yml`/`tools/e2e/run.mjs`) incluye un paso
`atlas-geografia` que abre `/mundo`, entra en Camagüey, abre el municipio 3008,
espera la trama y ejecuta axe. Requiere PostgreSQL y build, como el resto del
E2E.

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

La ejecución E2E completa no se pudo lanzar en el contenedor de desarrollo
porque falta el binario `initdb` de PostgreSQL embebido. CI sí la ejecutó sobre
el SHA final de la PR #143:

- workflow `Chromium headless · 5 viewports`: **pass**, incluido el paso
  `atlas-geografia` y axe en `/mundo` nacional y urbano;
- workflow `Node 22 — formato, diseño, lint, tipos, pruebas y build`: **pass**; en la rama de viaje municipal: 460 pruebas web, 72 de geografía, 164 de API y 41 de P2 PostgreSQL;
- migraciones PostgreSQL 17 y 18, laboratorios P1/P2, economía, secretos,
  contenedor y CodeQL: **pass**.

Los tiempos y el SHA exacto se consultan en los checks de la PR #143; no se
copian aquí para que el documento no quede obsoleto tras cada commit.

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
| `npm test -w @nemesis/web` | 460/460 |
| `npm test -w @nemesis/api` | 164/164 |
| `npm run test:geography` | 72/72 |
| `npm run test:pg-p2` (PostgreSQL 17) | 41/41 |
| `npm run test:geography:browser` | atlas nacional y urbano, 0 violaciones axe |
| `E2E_VIEWPORTS=1366x768 node tools/e2e/run.mjs` | E2E OK; incluye `viaje-municipal` y recarga persistente |

El paso `viaje-municipal` escribe `Camagüey` en el buscador (no un código),
espera el HUD confirmado y una respuesta 200 de `/sectors/:column/:row`,
comprueba `/zone` y recarga la página para verificar que el municipio sigue
siendo Camagüey.

## Pruebas de regresión

Los cambios de geografía no tocan el reloj mundial, la cámara ni la economía.
El movimiento cardinal y por destino se conserva; P2 y E2E cubren ambos. La
zona piloto mantiene sus siete lugares y el HUD usa el nombre del lugar dentro
del barrio piloto, no el nombre del municipio de referencia.

Las suites generales del repositorio siguen siendo la referencia para regresión;
deben ejecutarse en CI sobre el HEAD del PR.
