# Escenario: Horizonte de 5 años

**ID:** `long-5y` · **Semilla:** 99 · **Horizonte:** 1825 días · **Hogares:** 1500
**Motor:** 1.1.0 · **Catálogo:** 1 · **configHash:** `5fb2cd2d` · **resultHash:** `dbfef577`

Perfil de largo plazo con impuestos de prueba y población media.

> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.

## 1. Resultado general

| Indicador | Valor |
|---|---|
| Conciliación contable | CUADRA |
| Tiempo de ejecución | 103.37 s |
| Índice de precios final | 0.739 (base 1,000) |
| Inflación de arranque (primer 10 %) | 5.09 % |
| Inflación anualizada tras arranque | -7.40 % |
| M1 inicial → final | 5.141.106,09 CUP → 2.806.818,24 CUP |
| Crecimiento anualizado de M1 | -11.40 % |
| CUP emitido neto | 32.075.000,00 CUP |
| Fuentes / sumideros | +32.075.000,00 CUP / −0,00 CUP |
| Desempleo medio / máximo | 4.29 % / 4.56 % |
| Ingreso mediano medio | 13,66 CUP |
| Gini medio / final | 0.679 / 0.760 |
| Unidades de comida no cubiertas | 2691208 |
| Cobertura mínima de alimentos | 0.00 días |
| Cobertura eléctrica mínima | 100.00 % |
| Empresas activas | 78 de 80 (2 quiebras) |
| Tesorería inicial → final | 5.000.000,00 CUP → 9.681,15 CUP |
| Cobertura de nómina pública | 0 días |
| Recaudación / nómina pública / compras | 4.364.880,67 CUP / 19.466.055,75 CUP / 9.843.482,77 CUP |
| Remesas pagadas / presupuesto restante | 19.706.214,00 CUP / 293.786,00 CUP |
| Depósitos / liquidez / mora del banco | 27.089.714,61 CUP / 104.61 % / 0.00 % |
| Préstamos castigados (impago) | 0,00 CUP |
| CUP-R convertido / gastado | 130.720,00 CUP-R / 65.360,00 CUP-R |
| Ventaja CUP de hogares premium | n/d |

## 2. Hallazgos

| Severidad | Código | Mensaje | Evidencia |
|---|---|---|---|
| critical | TREASURY_SHORTFALL | La Tesorería no cubre cuatro meses de nómina pública. | 0 días de cobertura |
| warning | WEALTH_CONCENTRATION | La concentración de riqueza supera Gini 0,6. | 0.760 |
| warning | FIRM_BANKRUPTCY | Se produjeron quiebras de empresas. | 2 empresas |
| warning | WAGE_ARREARS | Hay salarios públicos impagos acumulados. | 47206925 centavos |

## 3. Serie mensual

| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |
|---|---|---|---|---|---|---|---|
| 0 | 2,88 CUP | 1.025 | 5.141.106,09 CUP | 5.010.308,60 CUP | 4.52 % | 0.033 | 0.00 d |
| 30 | 2,46 CUP | 1.078 | 4.145.893,49 CUP | 5.141.321,05 CUP | 4.54 % | 0.410 | 8.89 d |
| 60 | 2,05 CUP | 0.940 | 3.440.337,36 CUP | 5.162.429,35 CUP | 4.55 % | 0.471 | 18.06 d |
| 90 | 1,87 CUP | 0.887 | 2.948.074,44 CUP | 5.139.200,64 CUP | 4.55 % | 0.515 | 25.81 d |
| 120 | 1,76 CUP | 0.814 | 2.710.866,75 CUP | 5.083.429,15 CUP | 4.56 % | 0.543 | 33.04 d |
| 150 | 1,69 CUP | 0.764 | 2.601.788,93 CUP | 4.951.034,44 CUP | 4.44 % | 0.566 | 39.86 d |
| 180 | 1,65 CUP | 0.743 | 2.478.841,28 CUP | 4.810.687,65 CUP | 4.33 % | 0.584 | 45.97 d |
| 210 | 1,65 CUP | 0.739 | 2.346.550,06 CUP | 4.688.769,29 CUP | 4.34 % | 0.597 | 51.34 d |
| 240 | 1,64 CUP | 0.733 | 2.295.141,81 CUP | 4.517.793,65 CUP | 4.34 % | 0.608 | 56.51 d |
| 270 | 1,64 CUP | 0.729 | 2.279.554,65 CUP | 4.338.082,12 CUP | 4.36 % | 0.616 | 61.48 d |
| 300 | 1,64 CUP | 0.728 | 2.278.404,11 CUP | 4.156.416,45 CUP | 4.37 % | 0.624 | 66.25 d |
| 330 | 1,64 CUP | 0.727 | 2.253.085,50 CUP | 3.998.133,11 CUP | 4.38 % | 0.632 | 71.09 d |
| 360 | 1,64 CUP | 0.726 | 2.252.448,55 CUP | 3.813.727,44 CUP | 4.38 % | 0.639 | 76.02 d |
| 390 | 1,64 CUP | 0.726 | 2.253.567,27 CUP | 3.629.091,33 CUP | 4.27 % | 0.645 | 80.86 d |
| 420 | 1,64 CUP | 0.726 | 2.234.253,15 CUP | 3.470.155,52 CUP | 4.27 % | 0.650 | 85.63 d |
| 450 | 1,64 CUP | 0.725 | 2.250.598,55 CUP | 3.283.470,33 CUP | 4.29 % | 0.655 | 90.68 d |
| 480 | 1,64 CUP | 0.725 | 2.270.500,50 CUP | 3.095.357,49 CUP | 4.29 % | 0.659 | 95.66 d |
| 510 | 1,64 CUP | 0.726 | 2.291.077,61 CUP | 2.908.840,69 CUP | 4.29 % | 0.663 | 100.14 d |
| 540 | 1,64 CUP | 0.726 | 2.289.209,29 CUP | 2.747.393,32 CUP | 4.30 % | 0.667 | 104.84 d |
| 570 | 1,64 CUP | 0.726 | 2.314.419,01 CUP | 2.559.162,24 CUP | 4.31 % | 0.670 | 109.90 d |
| 600 | 1,64 CUP | 0.726 | 2.339.651,14 CUP | 2.371.087,03 CUP | 4.32 % | 0.673 | 114.59 d |
| 630 | 1,64 CUP | 0.726 | 2.337.515,72 CUP | 2.209.622,65 CUP | 4.32 % | 0.677 | 119.33 d |
| 660 | 1,64 CUP | 0.726 | 2.363.800,92 CUP | 2.021.168,13 CUP | 4.33 % | 0.679 | 124.13 d |
| 690 | 1,64 CUP | 0.726 | 2.387.791,73 CUP | 1.832.841,02 CUP | 4.33 % | 0.682 | 129.07 d |
| 720 | 1,64 CUP | 0.725 | 2.411.986,66 CUP | 1.645.111,53 CUP | 4.34 % | 0.685 | 133.80 d |
| 750 | 1,64 CUP | 0.725 | 2.410.759,00 CUP | 1.483.574,17 CUP | 4.24 % | 0.687 | 138.74 d |
| 780 | 1,64 CUP | 0.725 | 2.435.586,98 CUP | 1.295.340,38 CUP | 4.24 % | 0.690 | 143.78 d |
| 810 | 1,64 CUP | 0.725 | 2.459.559,98 CUP | 1.107.914,48 CUP | 4.24 % | 0.692 | 148.92 d |
| 840 | 1,64 CUP | 0.725 | 2.458.291,47 CUP | 946.089,84 CUP | 4.24 % | 0.694 | 153.84 d |
| 870 | 1,64 CUP | 0.725 | 2.487.612,25 CUP | 758.242,32 CUP | 4.25 % | 0.696 | 158.77 d |
| 900 | 1,64 CUP | 0.725 | 2.515.528,79 CUP | 569.877,70 CUP | 4.25 % | 0.698 | 163.85 d |
| 930 | 1,64 CUP | 0.725 | 2.542.357,03 CUP | 381.611,38 CUP | 4.25 % | 0.700 | 168.56 d |
| 960 | 1,64 CUP | 0.725 | 2.545.030,82 CUP | 218.719,09 CUP | 4.25 % | 0.702 | 173.59 d |
| 990 | 1,64 CUP | 0.725 | 2.574.496,01 CUP | 29.412,26 CUP | 4.26 % | 0.704 | 178.48 d |
| 1020 | 1,65 CUP | 0.727 | 2.511.930,76 CUP | 9.741,69 CUP | 4.26 % | 0.707 | 187.46 d |
| 1050 | 1,69 CUP | 0.740 | 2.497.911,67 CUP | 19.170,40 CUP | 4.27 % | 0.710 | 197.59 d |
| 1080 | 1,69 CUP | 0.742 | 2.517.200,95 CUP | 9.734,41 CUP | 4.27 % | 0.713 | 207.14 d |
| 1110 | 1,69 CUP | 0.738 | 2.527.927,92 CUP | 9.832,18 CUP | 4.30 % | 0.715 | 217.14 d |
| 1140 | 1,69 CUP | 0.739 | 2.540.209,42 CUP | 9.687,34 CUP | 4.30 % | 0.718 | 227.00 d |
| 1170 | 1,71 CUP | 0.745 | 2.550.850,68 CUP | 10.791,18 CUP | 4.31 % | 0.720 | 236.66 d |
| 1200 | 1,69 CUP | 0.740 | 2.563.638,18 CUP | 9.750,61 CUP | 4.33 % | 0.723 | 246.50 d |
| 1230 | 1,69 CUP | 0.739 | 2.575.068,38 CUP | 9.618,48 CUP | 4.34 % | 0.725 | 256.56 d |
| 1260 | 1,70 CUP | 0.743 | 2.577.273,06 CUP | 19.116,80 CUP | 4.35 % | 0.727 | 266.16 d |
| 1290 | 1,69 CUP | 0.741 | 2.598.833,89 CUP | 9.722,03 CUP | 4.23 % | 0.729 | 276.05 d |
| 1320 | 1,69 CUP | 0.738 | 2.611.006,42 CUP | 9.706,02 CUP | 4.23 % | 0.731 | 286.10 d |
| 1350 | 1,69 CUP | 0.739 | 2.622.634,10 CUP | 9.776,89 CUP | 4.23 % | 0.733 | 295.87 d |
| 1380 | 1,71 CUP | 0.744 | 2.633.422,67 CUP | 10.823,84 CUP | 4.23 % | 0.735 | 305.78 d |
| 1410 | 1,69 CUP | 0.740 | 2.646.607,12 CUP | 9.837,71 CUP | 4.24 % | 0.737 | 315.85 d |
| 1440 | 1,69 CUP | 0.738 | 2.658.808,67 CUP | 9.731,23 CUP | 4.26 % | 0.739 | 325.85 d |
| 1470 | 1,70 CUP | 0.744 | 2.660.709,65 CUP | 19.359,73 CUP | 4.26 % | 0.741 | 335.61 d |
| 1500 | 1,69 CUP | 0.741 | 2.681.970,53 CUP | 9.780,31 CUP | 4.26 % | 0.743 | 345.46 d |
| 1530 | 1,69 CUP | 0.738 | 2.693.277,42 CUP | 9.752,48 CUP | 4.28 % | 0.745 | 355.34 d |
| 1560 | 1,69 CUP | 0.740 | 2.704.861,63 CUP | 9.725,29 CUP | 4.29 % | 0.746 | 365.33 d |
| 1590 | 1,71 CUP | 0.746 | 2.715.664,91 CUP | 10.787,80 CUP | 4.31 % | 0.748 | 375.21 d |
| 1620 | 1,69 CUP | 0.739 | 2.728.294,03 CUP | 9.765,55 CUP | 4.31 % | 0.750 | 385.31 d |
| 1650 | 1,69 CUP | 0.738 | 2.740.074,58 CUP | 9.654,85 CUP | 4.19 % | 0.751 | 395.21 d |
| 1680 | 1,70 CUP | 0.744 | 2.741.700,41 CUP | 19.170,96 CUP | 4.19 % | 0.753 | 405.21 d |
| 1710 | 1,69 CUP | 0.741 | 2.762.670,21 CUP | 9.744,59 CUP | 4.20 % | 0.754 | 415.03 d |
| 1740 | 1,69 CUP | 0.737 | 2.774.617,31 CUP | 9.741,51 CUP | 4.08 % | 0.756 | 425.03 d |
| 1770 | 1,69 CUP | 0.740 | 2.785.719,30 CUP | 9.720,22 CUP | 4.08 % | 0.757 | 434.85 d |
| 1800 | 1,71 CUP | 0.745 | 2.796.456,49 CUP | 10.786,67 CUP | 4.10 % | 0.759 | 444.82 d |

## 4. Qué intentaba romper y qué se observó

- Evaluar sostenibilidad estructural y conservación contable.

## 5. Límites del resultado

- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.
- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.
- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.
- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.
- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.

## 6. Reproducción

```bash
cd tools/economy-lab
npm run sim -- --scenario long-5y --seed 99 --days 1825
```

