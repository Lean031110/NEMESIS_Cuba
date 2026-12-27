<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:cca05e7750027428ba4841bd1bfd805a6a9cac12769aba94cfa1c19fae67ca9d -->

# Benchmarks geográficos sintéticos

**Estado:** `TEST_ONLY`. Las fixtures son deterministas, con origen de prueba
(-77°, 21°), marcas de procedencia sintética y un paquete en estado `draft`.
No hay datos externos ni geometrías reales de Camagüey. GEO-001 sigue en
`PENDING_SOURCE_VALIDATION`. La validación con modo de producción rechaza
el paquete sintético.

## Ejecutar y comparar

Desde la raíz, con Node 22 indicado en `.nvmrc`:

```sh
npm --prefix tools/world-content run test:geo-benchmark
for scale in small medium large; do
  for rep in 1 2 3; do
    node tools/world-content/benchmarks/geo-benchmark.mjs \
      --scale "$scale" --out "/tmp/geo-$scale-$rep.json"
  done
done
```

Las rejillas tienen 8, 24 y 48 celdas por lado respectivamente, con calles a
50 m y teselas nominales de 100 m. El XML solo contiene la red vial; el paquete
se genera por separado con calles y un edificio por celda. La fase de importación
mide parseo y conversión en memoria: no lee archivos, no descomprime y no
alimenta las etapas que usan el paquete.

El JSON `nemesis.geo-benchmark/2` separa las duraciones de las etapas, los
tamaños y hashes de entrada/salida, los hallazgos, los límites, la máquina
visible a Node y la memoria. CRS mide la vuelta ENU → WGS84 → UTM → WGS84 → ENU.
`validateGeometry` ya incluye comprobaciones topológicas de polígonos; la
etapa de topología invoca esa rutina directamente y la validación integral vuelve
a validar el paquete. Sus tiempos incluyen trabajo solapado. El grafo se
construye una vez; la ruta peatonal determinista conecta esquinas opuestas y se
mide aparte de las dos búsquedas espaciales. Los portales se verifican sobre el
resultado del particionado; el conteo corresponde a registros por escena.

Los tiempos de pared excluyen la preparación de fixtures y la serialización del
informe. Use un proceso nuevo por muestra, sin ejecuciones simultáneas: el RSS
pico es del proceso completo e incluye la preparación. El RSS inicial/final
son instantáneas y el delta de heap por etapa es firmado; puede bajar con GC
y no representa el pico de esa etapa. Las ejecuciones no fuerzan GC ni hacen
calentamiento separado.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f97b4dbbf36080dcea3779c49dc7b27cbaa7c01fc2da8d2aecda7a0a1968b221 -->

## Lecturas de caché

La CLI llama a `benchmarkWithCache`: carga secuencialmente hasta doce teselas con clonación local, verificación SHA-256 y cuatro entradas LRU. `cold-load` mide el lote y `cache-hit` la última lectura, sin red ni Phaser. Los contadores son acumulativos. La API síncrona runGeoBenchmark conserva sus etapas originales.

## Presupuestos del benchmark

<!-- /coderabbit-ai-generated:v1 -->

| Control | Umbral `TEST_ONLY` | Cuándo se aplica |
| --- | --- | --- |
| XML UTF-8 | 8 MiB | Después de generar la cadena sintética, antes del parser. |
| Nodos únicos / vías | 200 000 / 100 000 | Después del parser, antes de convertir los elementos. |
| Elementos | 100 000 | Se comprueban por separado la salida de OSM y el paquete ya construido, antes de validar el paquete. |
| Teselas planificadas | 4 096 | Después de construir las escenas; cuenta filas × columnas. |
| RSS pico / tiempo de una etapa | 1 GiB / 60 s | Diagnóstico al emitir el informe; no impiden la asignación ni interrumpen una etapa. |

El importador de #117 (`parseOsmXml`, `osmToFeatures` y `readOsmFile`) no
expone topes de bytes, nodos ni vías. La comprobación previa de bytes es solo
del banco de pruebas; el conteo posterior no protege la memoria durante el
parseo. El motor sí aplica sus propios controles al plan de teselas (100 000),
a los elementos por escena (20 000 por defecto) y a la geometría/topología;
el benchmark invoca esas API con sus salvaguardas intactas. Las violaciones del
benchmark se devuelven como `FAIL` en JSON y la CLI sale con código 1. Si falla
la API del motor con una excepción, la CLI también sale con error; si el SO mata
el proceso puede no haber informe.

## Resultados medidos en una máquina

Ubuntu 26.04.1 LTS, kernel 6.18.67, x86_64, Node v22.24.0. Máquina virtual:
Intel Xeon a 2,50 GHz, 4 CPU visibles, sin cuota de CPU en el cgroup, límite
de memoria de 8 GiB en el cgroup y sin swap. Tres procesos sucesivos por escala.
Tiempos y memoria como mediana [mínimo–máximo]. Son observaciones de este
entorno y de estas entradas sintéticas; no constituyen compromisos de rendimiento.

| Entrada o resultado | small | medium | large |
| --- | --- | --- | --- |
| XML (bytes) | 10532 | 71756 | 269642 |
| Nodos OSM / vías / relaciones | 81 / 18 / 0 | 625 / 50 / 0 | 2401 / 98 / 0 |
| Elementos importados / elementos del paquete / posiciones del paquete | 18 / 82 / 482 | 50 / 626 / 4130 | 98 / 2402 / 16322 |
| Iteraciones CRS / error máximo (m) | 1280 / 0.000096 | 11520 / 0.000096 | 46080 / 0.000096 |
| Polígonos comprobados directamente | 64 | 576 | 2304 |
| Nodos / aristas / cruces del grafo | 81 / 144 / 77 | 625 / 1200 / 621 | 2401 / 4704 / 2397 |
| Distancia de ruta (m) / nodos recorridos | 800 / 17 | 2400 / 49 | 4800 / 97 |
| Teselas planificadas / escenas / registros de portal | 30 / 30 / 72 | 182 / 182 / 600 | 650 / 650 / 2352 |

| Etapa | small | medium | large |
| --- | --- | --- | --- |
| CRS | 14.068 [13.180–15.477] | 42.659 [41.940–59.974] | 120.100 [115.789–132.640] |
| Parseo OSM/XML | 2.143 [2.100–2.353] | 8.457 [8.414–13.345] | 24.289 [23.267–25.901] |
| Conversión OSM | 1.292 [1.288–1.341] | 3.438 [2.062–3.773] | 5.213 [4.548–5.501] |
| Validación geométrica | 1.406 [1.371–1.493] | 6.926 [6.635–9.323] | 21.277 [20.293–25.188] |
| Topología areal directa | 0.939 [0.924–0.992] | 3.306 [3.200–3.656] | 8.795 [6.731–11.968] |
| Validación del paquete | 12.269 [12.226–12.466] | 62.823 [54.352–82.572] | 176.361 [174.407–224.541] |
| Grafo peatonal | 0.316 [0.293–0.334] | 3.596 [3.531–4.383] | 13.283 [12.123–13.625] |
| Ruta peatonal | 0.761 [0.742–0.910] | 2.787 [2.740–3.044] | 8.852 [8.530–9.975] |
| Búsquedas espaciales | 0.887 [0.857–0.902] | 2.698 [2.295–3.498] | 9.753 [8.931–9.918] |
| Particionado | 30.457 [28.462–41.575] | 226.876 [213.475–289.795] | 1902.293 [1886.804–1929.400] |
| Continuidad de portales | 0.377 [0.365–0.561] | 0.778 [0.758–1.177] | 2.219 [2.198–2.458] |

| Medida (MiB) | small | medium | large |
| --- | --- | --- | --- |
| RSS inicial | 55.91 [55.90–55.95] | 55.96 [55.92–56.01] | 55.88 [55.86–56.08] |
| RSS final | 62.28 [61.07–63.62] | 90.69 [89.48–91.94] | 147.59 [146.20–149.77] |
| RSS pico del proceso | 63.07 [62.70–64.46] | 91.43 [90.22–92.61] | 151.03 [149.75–153.25] |
| Heap inicial | 5.33 [5.32–5.34] | 5.31 [5.30–5.32] | 5.31 [5.31–5.31] |
| Heap final | 7.66 [7.17–8.28] | 19.76 [17.77–20.37] | 59.32 [58.55–59.88] |

Las nueve ejecuciones terminaron `PASS`: cero hallazgos de geometría, de
topología y del paquete, cero problemas de portales y ningún límite superado.
Las pruebas fuerzan límites menores para comprobar los cortes y diagnósticos.
Los tamaños, conteos, rutas y hashes de escena se repitieron; el hash de escena
también coincide con v1. El particionado fue la etapa más larga en las tres
escalas. En los resultados de arriba, la continuidad representa solo la
verificación posterior.

### Comparación con la versión anterior

Se volvió a medir v1 (`fbc60bdb`) una vez por escala en la misma máquina y con
la misma versión de Node. La tabla reagrupa el particionado y la continuidad
para compararlos con la etapa combinada de v1. La instrumentación cambió y
estos rangos no demuestran una mejora ni una regresión del motor.

| Escala | Particionado + continuidad v1 (ms) | Particionado + continuidad v2 (ms) | RSS pico v1 (MiB) | RSS pico v2 (MiB) |
| --- | --- | --- | --- | --- |
| small | 31.491 | 30.822 [28.839–42.136] | 62.95 | 63.07 [62.70–64.46] |
| medium | 243.619 | 227.654 [214.233–290.972] | 91.96 | 91.43 [90.22–92.61] |
| large | 1684.463 | 1904.751 [1889.023–1931.598] | 151.58 | 151.03 [149.75–153.25] |


<!-- /coderabbit-ai-generated:v1 -->