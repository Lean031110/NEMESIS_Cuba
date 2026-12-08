# Suite de misión — 14 escenarios × 12 meses

Semillas: 20261203, 7. Horizonte: 365 días por ejecución.
Importes en CUP. Todos los valores son TEST_ONLY (doc 44): no son parámetros aprobados.

| # | Misión | Inflación anual | M1 final | Tesorería final | Desempleo medio | Gini medio | Quiebras | Concilia |
|---|---|---|---|---|---|---|---|---|
| 1 | Base sin instrumentos fiscales | -29.23 % | 493,876,512 | 2,222,544 | 2.62 % | 0.604 | 3 | CUADRA |
| 2 | Crecimiento rápido de población | -30.69 % | 348,823,839 | 105,942,289 | 3.90 % | 0.584 | 2 | CUADRA |
| 3 | Abandono masivo | -37.70 % | 330,931,631 | 196,412,695 | 4.86 % | 0.567 | 5 | CUADRA |
| 4 | Desabastecimiento de alimentos | -29.47 % | 386,469,000 | 77,641,642 | 4.34 % | 0.577 | 4 | CUADRA |
| 5 | Emisión monetaria excesiva | -27.77 % | 322,397,108 | 1,398,248 | 3.90 % | 0.580 | 2 | CUADRA |
| 6 | Pérdida de liquidez de Tesorería | -27.43 % | 322,185,138 | 1,398,766 | 3.90 % | 0.583 | 2 | CUADRA |
| 7 | Quiebra del mayor empleador | -28.07 % | 323,479,275 | 140,545,445 | 9.70 % | 0.582 | 3 | CUADRA |
| 8 | Aumento de los costes de transporte | -34.83 % | 376,537,797 | 109,994,654 | 2.61 % | 0.587 | 1 | CUADRA |
| 9 | Compra especulativa de activos (aprox. vivienda) | -30.54 % | 617,148,356 | 9,427,874 | 3.90 % | 0.557 | 2 | CUADRA |
| 10 | Manipulación de Revolico | -30.48 % | 697,803,037 | 22,203,022 | 3.90 % | 0.563 | 2 | CUADRA |
| 11 | Intento de fuga CUP-R → CUP | -30.69 % | 348,823,839 | 105,942,289 | 3.90 % | 0.584 | 2 | CUADRA |
| 12 | Economía con muy poca actividad de jugadores | 16.75 % | 180,695,281 | 2,083,508 | 3.15 % | 0.612 | 3 | CUADRA |
| 13 | Economía con alta actividad de jugadores | -35.50 % | 525,381,103 | 313,899,956 | 4.13 % | 0.519 | 4 | CUADRA |
| 14 | Recuperación tras crisis | -40.35 % | 341,623,745 | 3,911,476 | 20.87 % | 0.616 | 3 | CUADRA |

Conciliación contable: 14/14 escenarios cuadran el libro en todas las semillas.

Lecturas mínimas exigidas por la misión:

- **¿De dónde sale el dinero y quién lo recibe?** `sourcesCup`/`sinksCup` del resumen JSON de cada escenario.
- **¿Qué pasa con pocos jugadores?** `low-player-activity` mantiene el libro cuadrado y la economía girando con demanda al 60 %.
- **¿Arbitraje CUP/NEM?** `cupr-leak` reproduce el resumen de su gemelo y bloquea la ruta CUP-R→CUP.
- **¿Choque prolongado y recuperación?** `recovery` mide la vuelta tras la crisis combinada.