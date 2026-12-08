# Informe de rendimiento

Los tamaños son objetivos de ensayo TEST_ONLY y no representan concurrencia real del videojuego.

| Agentes | Días | Tiempo | µs/agente-día | Agente-días/s | Entradas de libro | Heap Δ | Conciliación |
|---|---|---|---|---|---|---|---|
| 1000 | 5 | 0.33 s | 66.46 | 15047 | 2364 | 6.9 MB | sí |
| 10000 | 5 | 0.43 s | 8.63 | 115871 | 2415 | 20.3 MB | sí |
| 100000 | 5 | 2.94 s | 5.89 | 169790 | 2401 | 169.3 MB | sí |

La memoria se mide como delta de heap antes/después y es una aproximación; no incluye memoria nativa del runtime.

