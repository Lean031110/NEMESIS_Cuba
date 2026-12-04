# Escenario: Horizonte de 3 años

**ID:** `long-3y` · **Semilla:** 7 · **Horizonte:** 1095 días · **Hogares:** 2000
**Motor:** 1.1.0 · **Catálogo:** 1 · **configHash:** `3506b1be` · **resultHash:** `38a7c1ee`

Perfil de largo plazo con impuestos de prueba.

> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.

## 1. Resultado general

| Indicador | Valor |
|---|---|
| Conciliación contable | CUADRA |
| Tiempo de ejecución | 60.43 s |
| Índice de precios final | 0.727 (base 1,000) |
| Inflación de arranque (primer 10 %) | 3.57 % |
| Inflación anualizada tras arranque | -12.20 % |
| M1 inicial → final | 5.520.397,50 CUP → 2.720.998,09 CUP |
| Crecimiento anualizado de M1 | -21.01 % |
| CUP emitido neto | 32.475.000,00 CUP |
| Fuentes / sumideros | +32.475.000,00 CUP / −0,00 CUP |
| Desempleo medio / máximo | 3.37 % / 3.46 % |
| Ingreso mediano medio | 13,94 CUP |
| Gini medio / final | 0.670 / 0.743 |
| Unidades de comida no cubiertas | 2089803 |
| Cobertura mínima de alimentos | 0.00 días |
| Cobertura eléctrica mínima | 100.00 % |
| Empresas activas | 80 de 80 (0 quiebras) |
| Tesorería inicial → final | 5.000.000,00 CUP → 12.454,22 CUP |
| Cobertura de nómina pública | 0 días |
| Recaudación / nómina pública / compras | 3.663.558,70 CUP / 15.988.723,52 CUP / 9.424.477,96 CUP |
| Remesas pagadas / presupuesto restante | 15.764.664,00 CUP / 4.235.336,00 CUP |
| Depósitos / liquidez / mora del banco | 23.631.211,69 CUP / 105.28 % / 0.00 % |
| Préstamos castigados (impago) | 0,00 CUP |
| CUP-R convertido / gastado | 166.155,00 CUP-R / 83.077,50 CUP-R |
| Ventaja CUP de hogares premium | n/d |

## 2. Hallazgos

| Severidad | Código | Mensaje | Evidencia |
|---|---|---|---|
| critical | TREASURY_SHORTFALL | La Tesorería no cubre cuatro meses de nómina pública. | 0 días de cobertura |
| warning | WEALTH_CONCENTRATION | La concentración de riqueza supera Gini 0,6. | 0.743 |
| warning | WAGE_ARREARS | Hay salarios públicos impagos acumulados. | 3112648 centavos |

## 3. Serie mensual

| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |
|---|---|---|---|---|---|---|---|
| 0 | 2,88 CUP | 1.026 | 5.520.397,50 CUP | 5.014.696,41 CUP | 3.25 % | 0.032 | 0.00 d |
| 30 | 2,40 CUP | 1.062 | 4.186.050,19 CUP | 5.223.253,49 CUP | 3.27 % | 0.419 | 8.15 d |
| 60 | 1,99 CUP | 0.916 | 3.380.422,73 CUP | 5.253.775,94 CUP | 3.28 % | 0.491 | 16.09 d |
| 90 | 1,80 CUP | 0.828 | 2.972.135,96 CUP | 5.220.080,01 CUP | 3.28 % | 0.537 | 22.79 d |
| 120 | 1,70 CUP | 0.780 | 2.759.169,15 CUP | 5.171.195,14 CUP | 3.28 % | 0.570 | 29.79 d |
| 150 | 1,65 CUP | 0.749 | 2.650.198,77 CUP | 5.059.377,89 CUP | 3.28 % | 0.595 | 38.64 d |
| 180 | 1,64 CUP | 0.735 | 2.536.671,55 CUP | 4.934.922,01 CUP | 3.29 % | 0.615 | 46.40 d |
| 210 | 1,64 CUP | 0.729 | 2.397.957,74 CUP | 4.832.239,38 CUP | 3.29 % | 0.630 | 53.56 d |
| 240 | 1,64 CUP | 0.726 | 2.349.312,31 CUP | 4.671.842,11 CUP | 3.30 % | 0.640 | 60.87 d |
| 270 | 1,64 CUP | 0.723 | 2.326.906,14 CUP | 4.500.386,89 CUP | 3.31 % | 0.650 | 67.71 d |
| 300 | 1,64 CUP | 0.722 | 2.315.318,65 CUP | 4.327.320,87 CUP | 3.32 % | 0.658 | 74.08 d |
| 330 | 1,64 CUP | 0.722 | 2.283.527,87 CUP | 4.187.717,92 CUP | 3.33 % | 0.665 | 80.65 d |
| 360 | 1,64 CUP | 0.722 | 2.299.786,70 CUP | 4.008.036,15 CUP | 3.34 % | 0.672 | 86.70 d |
| 390 | 1,64 CUP | 0.722 | 2.319.339,24 CUP | 3.828.011,87 CUP | 3.35 % | 0.678 | 93.21 d |
| 420 | 1,64 CUP | 0.722 | 2.303.289,60 CUP | 3.684.242,78 CUP | 3.36 % | 0.683 | 99.12 d |
| 450 | 1,64 CUP | 0.721 | 2.329.749,48 CUP | 3.504.292,04 CUP | 3.36 % | 0.688 | 105.39 d |
| 480 | 1,64 CUP | 0.721 | 2.353.664,70 CUP | 3.322.598,09 CUP | 3.37 % | 0.693 | 110.83 d |
| 510 | 1,64 CUP | 0.721 | 2.382.475,89 CUP | 3.141.752,95 CUP | 3.37 % | 0.697 | 116.04 d |
| 540 | 1,64 CUP | 0.721 | 2.376.108,26 CUP | 2.995.891,77 CUP | 3.37 % | 0.701 | 121.58 d |
| 570 | 1,64 CUP | 0.721 | 2.406.129,21 CUP | 2.813.736,16 CUP | 3.38 % | 0.705 | 126.99 d |
| 600 | 1,64 CUP | 0.721 | 2.435.058,17 CUP | 2.631.838,20 CUP | 3.39 % | 0.708 | 132.31 d |
| 630 | 1,64 CUP | 0.721 | 2.427.433,95 CUP | 2.487.907,43 CUP | 3.39 % | 0.711 | 138.37 d |
| 660 | 1,64 CUP | 0.720 | 2.457.834,75 CUP | 2.307.521,51 CUP | 3.39 % | 0.714 | 143.86 d |
| 690 | 1,64 CUP | 0.721 | 2.490.262,86 CUP | 2.125.971,69 CUP | 3.40 % | 0.717 | 149.24 d |
| 720 | 1,64 CUP | 0.721 | 2.521.374,47 CUP | 1.943.962,89 CUP | 3.40 % | 0.719 | 154.56 d |
| 750 | 1,64 CUP | 0.720 | 2.518.926,51 CUP | 1.797.316,73 CUP | 3.41 % | 0.722 | 160.24 d |
| 780 | 1,64 CUP | 0.720 | 2.552.812,55 CUP | 1.614.396,18 CUP | 3.41 % | 0.724 | 165.63 d |
| 810 | 1,64 CUP | 0.720 | 2.585.499,89 CUP | 1.432.755,99 CUP | 3.43 % | 0.726 | 171.33 d |
| 840 | 1,64 CUP | 0.720 | 2.581.414,78 CUP | 1.287.182,14 CUP | 3.43 % | 0.728 | 176.39 d |
| 870 | 1,64 CUP | 0.720 | 2.614.861,01 CUP | 1.104.526,75 CUP | 3.43 % | 0.730 | 181.90 d |
| 900 | 1,64 CUP | 0.720 | 2.650.071,88 CUP | 922.326,56 CUP | 3.43 % | 0.732 | 187.41 d |
| 930 | 1,64 CUP | 0.720 | 2.684.525,78 CUP | 740.603,46 CUP | 3.43 % | 0.734 | 192.71 d |
| 960 | 1,64 CUP | 0.720 | 2.685.780,58 CUP | 592.969,83 CUP | 3.44 % | 0.735 | 198.31 d |
| 990 | 1,64 CUP | 0.720 | 2.722.104,96 CUP | 409.649,44 CUP | 3.44 % | 0.737 | 203.91 d |
| 1020 | 1,64 CUP | 0.720 | 2.757.574,78 CUP | 227.081,33 CUP | 3.44 % | 0.738 | 209.10 d |
| 1050 | 1,64 CUP | 0.720 | 2.757.351,87 CUP | 79.671,33 CUP | 3.46 % | 0.740 | 214.63 d |
| 1080 | 1,65 CUP | 0.722 | 2.724.537,28 CUP | 17.978,83 CUP | 3.46 % | 0.742 | 221.67 d |

## 4. Qué intentaba romper y qué se observó

- Detectar agotamiento de remesas, capital y empleo.

## 5. Límites del resultado

- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.
- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.
- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.
- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.
- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.

## 6. Reproducción

```bash
cd tools/economy-lab
npm run sim -- --scenario long-3y --seed 7 --days 1095
```

