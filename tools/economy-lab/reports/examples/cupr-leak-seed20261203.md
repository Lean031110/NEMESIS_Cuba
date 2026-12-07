# Escenario: Intento de fuga CUP-R → CUP

**ID:** `cupr-leak` · **Semilla:** 20261203 · **Horizonte:** 365 días · **Hogares:** 3000
**Motor:** 1.1.0 · **Catálogo:** 1 · **configHash:** `1e14e2c0` · **resultHash:** `29413d11`

Se intenta convertir CUP-R en CUP y comprar con él bienes esenciales.

> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.

## 1. Resultado general

| Indicador | Valor |
|---|---|
| Conciliación contable | CUADRA |
| Tiempo de ejecución | 12.28 s |
| Índice de precios final | 0.739 (base 1,000) |
| Inflación de arranque (primer 10 %) | 1.56 % |
| Inflación anualizada tras arranque | -31.33 % |
| M1 inicial → final | 6.305.185,83 CUP → 3.463.654,85 CUP |
| Crecimiento anualizado de M1 | -45.07 % |
| CUP emitido neto | 33.275.000,00 CUP |
| Fuentes / sumideros | +33.275.000,00 CUP / −0,00 CUP |
| Desempleo medio / máximo | 4.09 % / 4.39 % |
| Ingreso mediano medio | 18,29 CUP |
| Gini medio / final | 0.583 / 0.685 |
| Unidades de comida no cubiertas | 1043493 |
| Cobertura mínima de alimentos | 0.00 días |
| Cobertura eléctrica mínima | 100.00 % |
| Empresas activas | 78 de 80 (2 quiebras) |
| Tesorería inicial → final | 5.000.000,00 CUP → 1.036.431,74 CUP |
| Cobertura de nómina pública | 45 días |
| Recaudación / nómina pública / compras | 0,00 CUP / 8.322.000,00 CUP / 3.495.849,46 CUP |
| Remesas pagadas / presupuesto restante | 7.884.084,00 CUP / 12.115.916,00 CUP |
| Depósitos / liquidez / mora del banco | 14.783.997,41 CUP / 108.45 % / 0.00 % |
| Préstamos castigados (impago) | 0,00 CUP |
| CUP-R convertido / gastado | 64.220,00 CUP-R / 32.110,00 CUP-R |
| Ventaja CUP de hogares premium | n/d |

## 2. Hallazgos

| Severidad | Código | Mensaje | Evidencia |
|---|---|---|---|
| critical | TREASURY_SHORTFALL | La Tesorería no cubre cuatro meses de nómina pública. | 45 días de cobertura |
| warning | WEALTH_CONCENTRATION | La concentración de riqueza supera Gini 0,6. | 0.685 |
| info | CUPR_LEAK_BLOCKED | Se bloquearon intentos de convertir CUP-R en CUP. | 26 intentos |
| warning | FIRM_BANKRUPTCY | Se produjeron quiebras de empresas. | 2 empresas |

## 3. Serie mensual

| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |
|---|---|---|---|---|---|---|---|
| 0 | 2,88 CUP | 1.026 | 6.305.185,83 CUP | 4.997.691,20 CUP | 2.39 % | 0.032 | 0.00 d |
| 30 | 2,33 CUP | 1.042 | 4.808.802,65 CUP | 4.740.381,04 CUP | 2.39 % | 0.418 | 12.83 d |
| 60 | 1,93 CUP | 0.891 | 4.011.837,91 CUP | 4.388.515,89 CUP | 4.36 % | 0.491 | 26.89 d |
| 90 | 1,75 CUP | 0.820 | 3.677.309,09 CUP | 4.043.583,42 CUP | 4.36 % | 0.539 | 41.83 d |
| 120 | 1,65 CUP | 0.781 | 3.558.032,39 CUP | 3.738.731,98 CUP | 4.37 % | 0.574 | 56.03 d |
| 150 | 1,63 CUP | 0.762 | 3.487.690,31 CUP | 3.391.144,10 CUP | 4.37 % | 0.601 | 69.22 d |
| 180 | 1,63 CUP | 0.753 | 3.418.384,23 CUP | 3.043.539,57 CUP | 4.38 % | 0.622 | 82.80 d |
| 210 | 1,63 CUP | 0.747 | 3.315.939,27 CUP | 2.746.126,19 CUP | 4.39 % | 0.638 | 95.31 d |
| 240 | 1,63 CUP | 0.743 | 3.287.372,21 CUP | 2.398.907,01 CUP | 4.33 % | 0.651 | 108.39 d |
| 270 | 1,63 CUP | 0.741 | 3.306.125,53 CUP | 2.051.539,18 CUP | 4.34 % | 0.660 | 121.58 d |
| 300 | 1,63 CUP | 0.740 | 3.358.306,72 CUP | 1.703.887,83 CUP | 4.22 % | 0.669 | 134.37 d |
| 330 | 1,63 CUP | 0.739 | 3.380.579,19 CUP | 1.406.383,86 CUP | 4.23 % | 0.677 | 147.51 d |
| 360 | 1,63 CUP | 0.739 | 3.474.115,65 CUP | 1.059.550,22 CUP | 4.24 % | 0.684 | 160.81 d |

## 4. Qué intentaba romper y qué se observó

- El libro y la política deben rechazar la operación.

## 5. Límites del resultado

- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.
- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.
- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.
- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.
- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.

## 6. Reproducción

```bash
cd tools/economy-lab
npm run sim -- --scenario cupr-leak --seed 20261203 --days 365
```

