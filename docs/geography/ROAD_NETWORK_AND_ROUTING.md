# Red vial y navegación

Estado: **implementado** y validado con pruebas sintéticas `TEST_ONLY`. No hay
geometrías reales incluidas; cualquier red real queda
`PENDING_SOURCE_VALIDATION`. La red de larga distancia está diseñada pero no
implementada.

## 1. Principio

Una vía dibujada no es automáticamente transitable. El grafo se deriva de la
geometría normalizada y de la topología de la fuente. Si dos vías se cruzan
visualmente pero no comparten un nodo, no están conectadas. Un puente o un túnel
no conecta por el simple cruce geométrico.

## 2. Derivación del grafo

`RoadGraph.fromBundle(bundle)` recorre las features de tipo `road` con
`renderable !== false` y, para cada línea:

1. Divide la polilínea en segmentos entre posiciones consecutivas.
2. Identifica cada nodo con `osm:<sourceNodeId>` cuando la fuente aporta los
   nodos; si no, con `xy:<x>,<y>` a tres decimales. Si la vía está elevada
   (`layer` distinto de 0, `bridge` o `tunnel`), se añade el sufijo vertical
   `@<layer>b` o `@<layer>t`: dos vías que comparten un nodo OSM pero están a
   distinta elevación no quedan conectadas. Las vías a nivel (capa 0, sin
   puente ni túnel) conservan el id `osm:<nodo>` sin sufijo.
3. Crea una arista `e:<featureId>:<índice>` con distancia euclidiana en metros,
   clase, nombre, accesibilidad y geometría de dos puntos.
4. Descarta segmentos de longitud cero.
5. Ordena las aristas por id para que el grafo sea determinista.

La identidad por nodo de fuente es lo que permite que dos vías que comparten un
nodo en OSM queden conectadas, y que dos vías que solo se cruzan no lo estén.

## 3. Accesibilidad

`accessibilityOf(feature)` traduce etiquetas OSM a un contrato estable:

| Campo | Regla |
|---|---|
| `pedestrian` | clase peatonal admitida, `foot != no`, `access` no es `private` ni `no` |
| `vehicle` | clase vehicular admitida, `motor_vehicle != no`, `access` no es `private` ni `no` |
| `bicycle` | `bicycle != no` |
| `wheelchair` | `steps` → `no`; `wheelchair=yes/no`; si no, `unknown` |
| `oneway` | `yes`/`true`/`junction=roundabout` → `forward`; `-1` → `backward`; si no, `no` |
| `steps` | clase `steps` |
| `bridge` / `tunnel` | etiquetas `bridge`/`tunnel` |
| `layer` | capa vertical declarada |
| `crossing` / `sidewalk` / `kerb` | etiquetas de cruce y acera |
| `indoor` | clase `corridor` |

Reglas de recorrido:

- **Peatón:** usa `pedestrian === true`. Ignora el sentido único (puede caminar
  en ambos sentidos), pero respeta `foot=no`, `access=private` y `steps` con
  `wheelchair=no`.
- **Vehículo:** usa `vehicle === true` y respeta `oneway`.
- **Silla de ruedas:** se conserva como atributo; la accesibilidad universal se
  valida en una capa posterior.

## 4. Consultas

| Método | Uso |
|---|---|
| `route(from, to, { mode, bannedEdges, bannedNodes })` | ruta más corta por distancia |
| `alternatives(from, to, { k })` | hasta `k` rutas distintas (Yen) |
| `routeBetweenPoints(fromPoint, toPoint)` | ajusta extremos a la red y devuelve ruta |
| `nearestNode(point, { maxDistance })` | nodo más cercano, solo nodos alcanzables |
| `snapToEdge(point)` | proyección sobre una arista |
| `adjacency(mode)` | lista de vecinos por nodo |
| `stats()` | nodos, aristas, intersecciones, componentes, longitud total |

`routeBetweenPoints` ajusta el origen al nodo más cercano y el destino a la
arista más cercana, eligiendo el extremo más próximo **al destino**. Si el
destino está a más de 30 m de la red, se rechaza.

## 5. Restricciones

- Aristas y nodos prohibidos por consulta (`bannedEdges`, `bannedNodes`).
- `foot=no`, `access=private`, `access=no`, `motor_vehicle=no`.
- Sentido único para vehículos.
- Puentes y túneles se modelan como aristas normales separadas por elevación:
  no conectan con la superficie aunque compartan nodo de fuente o cruce
  geométrico. `layer=0` sin puente ni túnel conecta; distinto `layer`, puente o
  túnel no conecta.
- Obstáculos, agua y zonas restringidas no forman parte del grafo: si una vía
  no existe en los datos, no hay ruta. La validación de “no atravesar agua” se
  hace en el servidor al comprobar que la ruta solo usa aristas publicadas.

## 6. Rutas alternativas

`alternatives` implementa Yen sobre el grafo dirigido del modo. Devuelve la ruta
más corta primero y luego rutas con al menos una arista distinta. La prueba
sintética verifica que las alternativas difieren en al menos una arista y que la
primera es la más corta; no se declaran mediciones de redes reales sin evidencia
validada.

## 7. Red de larga distancia

Diseño, no implementado:

- La red local (calles) y la red interurbana (carreteras, ferrocarril, rutas
  marítimas) son grafos separados.
- Se conectan por **nodos de transporte**: estaciones, terminales, puertos y
  paradas.
- Un viaje interprovincial se calcula como: caminar al nodo de transporte →
  viaje de larga distancia → caminar al destino.
- Los parámetros de duración, coste, combustible y disponibilidad se toman del
  sistema de parámetros existente. No se inventan tarifas ni velocidades.
- La proximidad entre dos territorios no crea una conexión. Solo un nodo de
  transporte declarado conecta redes.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8fcda56ec3d87c276253958b4b0bb4aaea4b10cb09a19cf43bee9e02f14c0936 -->

## 8. Contrato con el servidor

La consulta route sigue siendo analítica. Para planificar viajes usar createGeoService(validated, { travelPolicy }).planTravel(origen, destino, modo). La política procede del servidor, no de la petición. Requiere modo producción, hash de paquete coincidente con travelPolicy.contentHash y publicación tanto del paquete como de la vía. Sin admisión devuelve reference, sin recorrido. Natural Earth no se registra como paquete de viaje.

inspectEdge(id, modo) consulta evidencia del tramo: verified, open y loaded deben ser booleanos verdaderos. El grafo busca alternativas antes de declarar verified (falta carga), blocked (cierre) o unverified (sin camino acreditado). Solo available incluye un camino candidato. Volver a verificar permisos y carga al ejecutarlo; la consulta nunca modifica la posición. Los accesos de última milla requieren geometría propia. No hay viajes intermunicipales habilitados.

<!-- /coderabbit-ai-generated:v1 -->

El servidor es la autoridad. Para un destino solicitado:

1. recibe el destino y comprueba la posición actual,
2. verifica que el destino esté sobre la red,
3. calcula la ruta,
4. valida la ruta contra la geometría publicada,
5. comprueba que la distancia sea compatible con el tiempo transcurrido,
6. confirma la nueva posición,
7. distribuye el estado a los demás jugadores.

El cliente puede predecir el movimiento para que se vea fluido, pero no puede
confirmar una posición. En la prueba de recorrido completo, un salto de 1 000 m
en 1 s se rechaza.

## 9. Pruebas

- `geo-road-graph.test.mjs`: rejilla, un solo sentido, `foot=no`, cruce sin nodo,
  puente, **mismo nodo con distinto `layer`, puente o túnel sin conexión**,
  cercanía, ajuste a arista, rutas alternativas, aristas y nodos prohibidos.
- `geo-consolidacion.test.mjs`: grafo derivado de ayuda sintética, integración de
  contratos `@nemesis/world-content/geo` y cliente `geo/client`.
- El simulador de recorrido sobre la red real (`geo-pilot.test.mjs`) no está
  incluido: requiere geometría real `PENDING_SOURCE_VALIDATION`.
