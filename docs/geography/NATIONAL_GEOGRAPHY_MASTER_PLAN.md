# Plan maestro de la geografía nacional

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:cea030d2ee65557d12ec519af8cb019953d14f19d59dcbef23c920abbfe23def -->

El núcleo se valida con datos sintéticos TEST_ONLY. Los puntos de [GeoNames](SETTLEMENTS.md) (CC BY 4.0) y la línea de [Natural Earth](CORRIDOR.md) (dominio público) son referencias, no mapas urbanos ni rutas jugables. No hay polígonos administrativos certificados ni escenas reales de Camagüey habilitadas. GEO-001 sigue en `PENDING_SOURCE_VALIDATION`.

<!-- /coderabbit-ai-generated:v1 -->

## 1. Objetivo

NÉMESIS CUBA necesita una geografía nacional capaz de representar el
archipiélago completo y de crecer municipio a municipio sin reconstruir el
motor. El jugador debe poder pasar de una vista general del país a una calle
concreta, entrar en un edificio y encontrarse con otro jugador, con el servidor
como autoridad de la posición.

El objetivo no es dibujar un mapa decorativo. Es construir una base cartográfica
con:

- una jerarquía territorial verificable,
- geometrías reales con procedencia,
- una red de navegación derivada de esas geometrías,
- escenas cargables por teselas y niveles de detalle,
- y un contrato de movimiento autoritativo compartido con el juego.

## 2. Principios

1. **Una sola representación canónica por elemento.** El `geo-bundle` es la
   fuente de verdad de la geometría normalizada. Phaser no define calles ni
   colisiones. El cliente no decide la posición confirmada.
2. **La procedencia no se hereda.** Cada elemento declara su fuente. Un paquete
   mezcla fuentes solo si cada registro conserva la suya.
3. **El registro administrativo no inventa geometría.** Los 184 registros del
   catálogo ONEI siguen siendo nombres, códigos y jerarquía. La geometría llega
   por paquetes separados y versionados.
4. **Un dato ausente se declara ausente.** `reference-only` y
   `not-investigated` son estados válidos. No se rellenan huecos con formas
   sintéticas.
5. **Los defectos de la fuente se conservan y se aíslan.** Un polígono inválido
   no se repara en silencio: se marca `renderable: false` y queda fuera de
   dibujo y navegación.
6. **La escala manda.** No se carga la geometría nacional detallada en el
   navegador. Se cargan teselas con LOD, se precargan vecinos y se desaloja por
   LRU.

## 3. Jerarquía territorial

La jerarquía es extensible y no obliga a que todos los territorios tengan todos
los niveles:

```
País (Cuba)
├── Provincia (15)
│   └── Municipio (167)
│       └── Asentamiento (ciudad, pueblo, poblado, caserío)
│           └── Distrito / consejo popular
│               └── Barrio / reparto
│                   └── Localidad
│                       └── Manzana
│                           └── Parcela
│                               └── Edificio
│                                   └── Interior
└── Municipio especial (Isla de la Juventud, 1)
    └── (misma estructura opcional)
```

Reglas:

- El municipio especial es un territorio de primer nivel y, a la vez, cuenta
  como uno de los 168 municipios.
- Una zona rural puede no tener manzanas, parcelas ni barrios. La ausencia de
  un nivel no es un error.
- Un elemento puede pertenecer a más de un distrito o consejo popular cuando la
  fuente lo declare; la relación se guarda como lista, no como padre único.
- Los identificadores son estables y no dependen del nombre ni del código
  administrativo. El código ONEI se conserva como atributo, no como clave.
- No se permiten ciclos administrativos. La prueba
  `geo-coverage.test.mjs` recorre la cadena de padres de los 184 registros.

## 4. Capas geográficas

Las capas se almacenan y se consumen por separado. Un paquete puede traer unas y
no otras.

| Capa | Contenido | Estado del modelo |
|---|---|---|
| 1. Geografía física | terreno, relieve, elevación, pendientes, hidrografía, costa, vegetación, playas, zonas inundables | definida; importador para hidrografía implementado; sin datos reales |
| 2. División territorial | país, provincias, municipio especial, municipios, distritos, consejos, barrios, repartos | administrativa completa; geometría pendiente |
| 3. Asentamientos y urbanismo | ciudades, pueblos, poblados, manzanas, parcelas, áreas residenciales/comerciales/industriales/institucionales | definida; importador para asentamientos y parques; sin datos reales |
| 4. Red vial | autopistas, carreteras, avenidas, calles, pasajes, senderos, caminos, puentes, túneles, cruces | implementada y probada con geometría sintética |
| 5. Elementos urbanos | aceras, pasos peatonales, plazas, parques, jardines, zonas deportivas, estacionamientos | parcial (aceras y plazas como vías peatonales) |
| 6. Edificaciones | viviendas, comercios, instituciones, bancos, hospitales, escuelas, restaurantes, industrias, almacenes, terminales | implementada y probada con geometría sintética |
| 7. Transporte | ferrocarriles, estaciones, terminales, paradas, puertos, aeropuertos, rutas colectivas, conexiones marítimas | definida; paradas importadas |

Cada capa tiene su propio `kind` en el paquete y su propia capa de render en la
escena (`ground`, `water`, `parks`, `roads`, `railways`, `buildings`, `barriers`,
`pois`, `transport`).

## 5. Flujo de datos

```
Fuentes originales (OSM, ONEI, cartografía oficial)
        │
        ▼
Importadores (tools/world-content/src/geo/osm-import.mjs)
        │
        ▼
Normalización geográfica (EPSG:4326 → UTM 18N → marco local ENU)
        │
        ▼
Base cartográfica nacional (geo-bundle versionado con hash)
        │
        ▼
Validación espacial y de procedencia (validate.mjs)
        │
        ▼
Red de navegación (road-graph.mjs)
        │
        ▼
Generador de escenas (partition.mjs)
        │
        ▼
Paquetes optimizados (scenes-*.json)
        │
        ▼
Servidor del juego (autoridad de posición)
        │
        ▼
Phaser (solo dibuja y solicita movimiento)
```

## 6. Fuente de verdad por tipo de información

| Información | Fuente de verdad |
|---|---|
| Nombres, códigos y jerarquía administrativa | `apps/web/src/territory/data/cuba-territories.json` (generado desde el registro ONEI validado) |
| Geometría de fuente | `geo.json` → campo `geometry` (EPSG:4326), y el extracto original en `raw/` |
| Geometría normalizada | `geo.json` → campo `normalized` (metros locales) |
| Topología y conectividad | `road-graph.mjs`, derivado de `normalized` y `sourceNodeIds` |
| Navegabilidad | `accessibility` del elemento + reglas del grafo |
| Partición y LOD | `scenes-*.json`, derivado del paquete y del grafo |
| Posición del jugador | servidor; nunca el cliente |
| Colisiones definitivas | servidor y grafo; el cliente solo predice |
| Cobertura y estados | `data/geo-registry.json` y `docs/geography/CUBA_GEOGRAPHIC_COVERAGE.md` |

## 7. Escala y rendimiento

- El país se divide en teselas de 2 048 m (ciudad), 512 m (barrio) y 256 m
  (calle). Los niveles `country`, `province` y `municipality` son vistas
  administrativas sin edificios.
- El presupuesto del almacén del cliente es de 12 escenas y 24 MB por defecto.
  No se publican tamaños del piloto porque sus artefactos están excluidos y
  pendientes de validación de fuente.
- El almacén del cliente limita entradas y bytes (12 escenas y 24 MB por
  defecto), precarga vecinos y reintenta con espera creciente.
- La geometría lineal se recorta a la tesela. Las áreas se incluyen completas
  cuando la tocan; el recorte visual lo hace el lienzo. Es una limitación
  conocida y aceptable para polígonos pequeños.

## 8. Seguridad e integridad

- Los jugadores no pueden modificar geometría, conexiones, escenas ni límites.
  La cartografía se publica como artefactos versionados con `contentHash`.
- El servidor valida que el destino esté sobre la red, que la ruta exista y que
  la distancia recorrida sea compatible con el tiempo transcurrido.
- Una actualización de contenido no borra posiciones persistidas: las
  posiciones se guardan por nodo o por coordenada local, no por índice de
  escena. Si una escena cambia de versión, el jugador se reubica en el nodo más
  cercano de la nueva red.
- Los paquetes publicados llevan `contentVersion`, `contentHash`, `sources` y
  `attribution`. El cliente puede verificar el hash antes de dibujar.

## 9. Alcance actual y límites

Diseñado:

- jerarquía nacional completa,
- modelo geométrico y de coordenadas,
- capas, procedencia, validación, grafo, escenas, streaming y contrato de
  movimiento.

Implementado:

- registro geográfico (`src/geo/`),
- importador OSM (parser y clasificación),
- red peatonal y vehicular,
- partición en teselas, LOD y portales,
- almacén de escenas con verificación de `contentHash`,
- matriz de cobertura de los 168 municipios (registro vacío),
- pruebas unitarias con geometría sintética `TEST_ONLY`.

No incluido o no validado todavía:

- geometrías reales del piloto de Camagüey (`PENDING_SOURCE_VALIDATION`),
- límites administrativos con polígonos,
- resto de los 167 municipios,
- ferrocarriles, puertos y aeropuertos,
- interiores reales (solo plantilla y contrato),
- integración con el servidor de producción y Phaser,
- aprobación de licencia ODbL para producción.

## 10. Documentos relacionados

- [Fuentes y licencias](DATA_SOURCES_AND_LICENSES.md)
- [Modelo geoespacial](GEOSPATIAL_DATA_MODEL.md)
- [Cobertura nacional](CUBA_GEOGRAPHIC_COVERAGE.md)
- [Red vial y rutas](ROAD_NETWORK_AND_ROUTING.md)
- [Escenas y streaming](SCENE_PARTITIONING_AND_STREAMING.md)
- [Integración con el juego](GAME_GEOGRAPHY_INTEGRATION.md)
- [Hoja de ruta](NATIONAL_GEOGRAPHY_ROADMAP.md)
- [Matriz de trazabilidad](TRACEABILITY_MATRIX.md)
