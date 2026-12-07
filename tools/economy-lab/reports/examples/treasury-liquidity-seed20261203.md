# Escenario: Pérdida de liquidez de Tesorería

**ID:** `treasury-liquidity` · **Semilla:** 20261203 · **Horizonte:** 365 días · **Hogares:** 3000
**Motor:** 1.1.0 · **Catálogo:** 1 · **configHash:** `21058981` · **resultHash:** `a09eeefd`

Caja inicial de 200.000 CUP y sin impuestos.

> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.

## 1. Resultado general

| Indicador | Valor |
|---|---|
| Conciliación contable | CUADRA |
| Tiempo de ejecución | 13.41 s |
| Índice de precios final | 0.766 (base 1,000) |
| Inflación de arranque (primer 10 %) | 0.94 % |
| Inflación anualizada tras arranque | -28.05 % |
| M1 inicial → final | 6.305.185,83 CUP → 3.190.984,42 CUP |
| Crecimiento anualizado de M1 | -49.39 % |
| CUP emitido neto | 26.675.000,00 CUP |
| Fuentes / sumideros | +26.675.000,00 CUP / −0,00 CUP |
| Desempleo medio / máximo | 4.09 % / 4.39 % |
| Ingreso mediano medio | 17,57 CUP |
| Gini medio / final | 0.583 / 0.682 |
| Unidades de comida no cubiertas | 1163563 |
| Cobertura mínima de alimentos | 0.00 días |
| Cobertura eléctrica mínima | 100.00 % |
| Empresas activas | 78 de 80 (2 quiebras) |
| Tesorería inicial → final | 200.000,00 CUP → 14.003,54 CUP |
| Cobertura de nómina pública | 0 días |
| Recaudación / nómina pública / compras | 0,00 CUP / 5.420.472,00 CUP / 238.063,66 CUP |
| Remesas pagadas / presupuesto restante | 7.884.084,00 CUP / 12.115.916,00 CUP |
| Depósitos / liquidez / mora del banco | 11.279.096,04 CUP / 100.44 % / 0.00 % |
| Préstamos castigados (impago) | 0,00 CUP |
| CUP-R convertido / gastado | 64.220,00 CUP-R / 32.110,00 CUP-R |
| Ventaja CUP de hogares premium | n/d |

## 2. Hallazgos

| Severidad | Código | Mensaje | Evidencia |
|---|---|---|---|
| critical | TREASURY_SHORTFALL | La Tesorería no cubre cuatro meses de nómina pública. | 0 días de cobertura |
| warning | WEALTH_CONCENTRATION | La concentración de riqueza supera Gini 0,6. | 0.682 |
| warning | FIRM_BANKRUPTCY | Se produjeron quiebras de empresas. | 2 empresas |
| warning | WAGE_ARREARS | Hay salarios públicos impagos acumulados. | 290152800 centavos |

## 3. Serie mensual

| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |
|---|---|---|---|---|---|---|---|
| 0 | 2,88 CUP | 1.026 | 6.305.185,83 CUP | 197.691,20 CUP | 2.39 % | 0.032 | 0.00 d |
| 30 | 2,30 CUP | 1.036 | 4.742.717,66 CUP | 15.313,35 CUP | 2.39 % | 0.422 | 13.52 d |
| 60 | 1,97 CUP | 0.899 | 3.810.190,84 CUP | 15.585,30 CUP | 4.36 % | 0.499 | 29.52 d |
| 90 | 1,78 CUP | 0.825 | 3.427.570,41 CUP | 14.717,34 CUP | 4.36 % | 0.542 | 45.02 d |
| 120 | 1,76 CUP | 0.801 | 3.294.527,22 CUP | 13.897,46 CUP | 4.37 % | 0.573 | 60.42 d |
| 150 | 1,76 CUP | 0.787 | 3.181.162,09 CUP | 13.926,96 CUP | 4.37 % | 0.599 | 75.69 d |
| 180 | 1,76 CUP | 0.779 | 3.096.990,98 CUP | 13.947,64 CUP | 4.38 % | 0.620 | 91.13 d |
| 210 | 1,76 CUP | 0.773 | 3.032.590,80 CUP | 13.944,14 CUP | 4.39 % | 0.636 | 106.35 d |
| 240 | 1,76 CUP | 0.769 | 2.990.025,28 CUP | 13.868,40 CUP | 4.33 % | 0.649 | 121.70 d |
| 270 | 1,76 CUP | 0.768 | 2.994.527,51 CUP | 13.879,88 CUP | 4.34 % | 0.659 | 137.18 d |
| 300 | 1,76 CUP | 0.767 | 3.035.015,53 CUP | 13.884,20 CUP | 4.22 % | 0.668 | 152.56 d |
| 330 | 1,76 CUP | 0.767 | 3.098.024,77 CUP | 13.981,44 CUP | 4.23 % | 0.675 | 167.94 d |
| 360 | 1,76 CUP | 0.766 | 3.179.003,85 CUP | 13.983,98 CUP | 4.24 % | 0.681 | 183.52 d |

## 4. Qué intentaba romper y qué se observó

- Observar impago de nómina pública y sus efectos.

## 5. Límites del resultado

- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.
- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.
- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.
- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.
- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.

## 6. Reproducción

```bash
cd tools/economy-lab
npm run sim -- --scenario treasury-liquidity --seed 20261203 --days 365
```

