# Calles, navegación y transporte

## Grafo local

`settlementGraph(pkg)` construye un `RoadGraph` con:

- nodos de intersección, entrada, portal y callejón;
- aristas de calle, avenida, callejón, camino peatonal y acceso a edificio.

Cada arista declara:

- longitud en unidades;
- medios permitidos (`walk`, `bike`, `motorcycle`, `car`, `bus`);
- velocidad en unidades por minuto;
- estado (`open`, `closed`, `blocked`);
- restricciones;
- transporte (`road`, `pedestrian`, `ferry`, `air`, `train`).

Los accesos a edificios son peatonales: un coche no puede entrar en una vivienda.

## Algoritmos

- `shortestPath` usa A* con heurística euclídea.
- `dijkstraPath` usa Dijkstra puro.
- Ambos aceptan `blockedEdges` y `blockedNodes`.

Las pruebas comparan A* y Dijkstra sobre el mismo grafo y comprueban que la
distancia coincide. También comprueban que un coche no encuentra ruta hacia un
acceso peatonal.

## Red nacional

`nationalRouteLinks()` declara:

| Tipo | Cobertura |
| --- | --- |
| `road` | Cadena de capitales y conexiones entre municipios vecinos. |
| `train` | Eje La Habana–Santiago con paradas provinciales. |
| `ferry` | La Habana/Batabanó–Isla de la Juventud. |
| `air` | La Habana–Santiago y conexiones insulares. |

`planNationalRoute(from, to, mode, options)` devuelve un `RoutePlan` con tramos,
tiempos, distancias, transbordos y tipos de transporte. `planNationalAlternatives`
devuelve hasta tres rutas distintas.

## Reglas

1. La Isla de la Juventud solo se alcanza con ferri o avión.
2. Un coche puede subir a un ferri; el plan declara el tramo marítimo.
3. Un tren no puede cruzar al agua.
4. Una ruta de un municipio a sí mismo es vacía y tarda cero.
5. Bloquear una arista nunca produce una ruta que la use.
6. Los tiempos son de juego, no tiempos reales.

## API

`POST /public/geography/route`

```json
{ "from": "2302", "to": "3008", "mode": "car" }
```

- `200`: plan con `serverAuthoritative: true`.
- `400`: cuerpo inválido, modo desconocido o municipio inexistente.
- `422`: ruta imposible con ese modo.

El endpoint no mueve al personaje; solo planifica. El movimiento sigue siendo
responsabilidad del sistema autoritativo de zonas existente.

## Pruebas

`tests/navigation.test.ts` cubre:

- ruta entre dos calles, dos accesos y dos barrios;
- rutas entre provincias y municipios;
- ferri, tren y avión;
- aislamiento marítimo;
- arista bloqueada y rutas alternativas;
- municipio desconocido y modo imposible;
- igualdad A*/Dijkstra;
- grafo nacional completo (168 nodos).
