# Generación procedural de asentamientos

## Entrada

`generateSettlement(municipalityId, options)` recibe:

- el registro administrativo del municipio;
- su ubicación nacional (`anchor`, provincia, perfil ambiental);
- una semilla derivada del id (`municipalitySeed`);
- opcionalmente, `seed` para crear una variante reproducible;
- destinos de portal para conectar con municipios vecinos.

No usa aleatoriedad en tiempo de ejecución. Toda decisión sale de
`createRng(seed)` y del orden determinista de las listas.

## Plantillas

| Tipo | Uso |
| --- | --- |
| `metropolis` | La Habana. Más distritos, avenidas y servicios. |
| `provincial-capital` | Capitales provinciales. |
| `municipal-seat` | Cabecera municipal. |
| `medium-city` | Ciudad media. |
| `town` | Pueblo. |
| `rural-community` | Comunidad rural. |
| `coastal-resort` | Asentamiento turístico costero. |
| `industrial-zone` | Zona industrial. |

Cada plantilla fija tamaño, número de distritos, calles, densidad, paleta de
edificios, servicios obligatorios y proporción de casas. El perfil ambiental
(`COASTAL`, `INLAND`, `RURAL`, `URBAN`, `MOUNTAIN`, `INDUSTRIAL`, `SPECIAL`) se
decide por zona, no por provincia.

## Proceso

1. **Semilla y plantilla.** Se deriva la semilla del id y se elige plantilla por
   tipo de asentamiento y perfil.
2. **Terreno.** Se reserva una franja de mar y playa solo si la zona es costera;
   el resto es suelo urbano.
3. **Distritos.** Se reparten en cuadrícula con pesos; cada uno recibe uso
   residencial, comercial, institucional, industrial o mixto.
4. **Calles.** Se generan avenidas, calles secundarias y callejones con un
   espaciado derivado de la plantilla. Las intersecciones se crean en cada cruce
   y las calles se cortan en tramos entre nodos.
5. **Manzanas.** Se forman entre calles; se descartan las que invaden el mar o
   quedan fuera del terreno.
6. **Edificios.** Se colocan con margen respecto a la calzada, sin superposición,
   con acceso a la calle más cercana y orientación de puerta coherente.
7. **Servicios.** Se garantizan los esenciales (bodega, consultorio, escuela,
   farmacia, mercado, banco, correo, delegación, restaurante y transporte).
8. **Parques y plazas.** Se reservan espacios abiertos en manzanas aptas.
9. **Interiores.** Todo edificio interactivo recibe un plano con pasillo,
   habitaciones, puertas y salida exterior.
10. **Portales.** Cuatro portales (norte, sur, este, oeste) conectan con la red
    nacional.
11. **Hash.** Se canoniza la proyección completa y se calcula SHA-256.

## Reglas de calidad

- Nada de calles sin salida involuntarias: cada nodo de calle tiene al menos una
  arista y los portales conectan con el grafo.
- Nada de cruces imposibles: las intersecciones se crean solo en cruces
  declarados.
- Nada de edificios superpuestos: el validador comprueba todos los pares.
- Nada de vías que atraviesen edificios: los edificios se separan de la calzada.
- Nada de servicios aislados: cada servicio está en un edificio con acceso.
- Nada de barrios desconectados: el grafo local es conexo desde el spawn.

## Determinismo

`settlementContentHash(pkg)` reconstruye la proyección y debe coincidir con
`pkg.hash`. El manifiesto guarda:

- `seed`;
- `generatorVersion`;
- `contentVersion`;
- `format`;
- `counts`;
- `provenance`;
- `hash`.

Regenerar con la misma semilla produce el mismo hash. Cambiar `seed` produce
otra variante, conservando el mismo municipio y el mismo id de escena.

## Variedad

La variedad sale de cinco fuentes combinadas:

1. plantilla y tamaño;
2. perfil ambiental y relieve;
3. semilla del municipio;
4. nombres generados por combinaciones de topónimos cubanos;
5. servicios y paleta de edificios de la plantilla.

Dos municipios del mismo tipo no comparten hash, y sus recuentos de edificios,
calles e interiores difieren. No se han escrito 168 mapas a mano.

## Límites

- La trama es estilizada; no reproduce calles reales.
- No hay población ni estadísticas oficiales: cualquier cifra de juego es
  ficticia y se identifica como tal.
- La generación no usa datos de OSM.
