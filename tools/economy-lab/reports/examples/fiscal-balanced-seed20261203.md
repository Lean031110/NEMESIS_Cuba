# Escenario: Fiscalidad de prueba equilibrada

**ID:** `fiscal-balanced` · **Semilla:** 20261203 · **Horizonte:** 365 días · **Hogares:** 5000
**Motor:** 1.1.0 · **Catálogo:** 1 · **configHash:** `297d7789` · **resultHash:** `34f5c6d6`

Impuesto de ventas 8 %, nómina 10 % y beneficio 15 % (todos TEST_ONLY).

> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.

## 1. Resultado general

| Indicador | Valor |
|---|---|
| Conciliación contable | CUADRA |
| Tiempo de ejecución | 19.08 s |
| Índice de precios final | 0.718 (base 1,000) |
| Inflación de arranque (primer 10 %) | -0.22 % |
| Inflación anualizada tras arranque | -32.14 % |
| M1 inicial → final | 7.790.703,45 CUP → 3.436.923,18 CUP |
| Crecimiento anualizado de M1 | -55.88 % |
| CUP emitido neto | 34.875.000,00 CUP |
| Fuentes / sumideros | +34.875.000,00 CUP / −0,00 CUP |
| Desempleo medio / máximo | 2.14 % / 2.39 % |
| Ingreso mediano medio | 16,36 CUP |
| Gini medio / final | 0.619 / 0.728 |
| Unidades de comida no cubiertas | 1709146 |
| Cobertura mínima de alimentos | 0.03 días |
| Cobertura eléctrica mínima | 100.00 % |
| Empresas activas | 78 de 80 (2 quiebras) |
| Tesorería inicial → final | 5.000.000,00 CUP → 2.735.653,15 CUP |
| Cobertura de nómina pública | 71 días |
| Recaudación / nómina pública / compras | 4.147.581,51 CUP / 13.974.025,00 CUP / 3.511.299,36 CUP |
| Remesas pagadas / presupuesto restante | 13.139.643,00 CUP / 6.860.357,00 CUP |
| Depósitos / liquidez / mora del banco | 19.967.066,67 CUP / 106.26 % / 0.00 % |
| Préstamos castigados (impago) | 0,00 CUP |
| CUP-R convertido / gastado | 64.220,00 CUP-R / 32.110,00 CUP-R |
| Ventaja CUP de hogares premium | -1.73 % |

## 2. Hallazgos

| Severidad | Código | Mensaje | Evidencia |
|---|---|---|---|
| critical | TREASURY_SHORTFALL | La Tesorería no cubre cuatro meses de nómina pública. | 71 días de cobertura |
| warning | WEALTH_CONCENTRATION | La concentración de riqueza supera Gini 0,6. | 0.728 |
| warning | FIRM_BANKRUPTCY | Se produjeron quiebras de empresas. | 2 empresas |

## 3. Serie mensual

| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |
|---|---|---|---|---|---|---|---|
| 0 | 2,88 CUP | 1.026 | 7.790.703,45 CUP | 5.046.840,78 CUP | 1.28 % | 0.031 | 0.03 d |
| 30 | 2,28 CUP | 1.024 | 4.467.037,01 CUP | 5.690.104,36 CUP | 2.05 % | 0.441 | 14.70 d |
| 60 | 1,88 CUP | 0.860 | 3.589.699,46 CUP | 5.658.232,40 CUP | 2.05 % | 0.522 | 29.34 d |
| 90 | 1,69 CUP | 0.786 | 3.407.844,69 CUP | 5.423.697,94 CUP | 2.06 % | 0.576 | 43.85 d |
| 120 | 1,63 CUP | 0.747 | 3.184.143,72 CUP | 5.213.522,37 CUP | 2.06 % | 0.613 | 60.38 d |
| 150 | 1,63 CUP | 0.734 | 3.091.304,73 CUP | 4.917.955,76 CUP | 2.06 % | 0.640 | 73.83 d |
| 180 | 1,63 CUP | 0.727 | 3.071.232,92 CUP | 4.604.946,01 CUP | 2.07 % | 0.661 | 86.50 d |
| 210 | 1,63 CUP | 0.722 | 3.063.156,27 CUP | 4.332.646,98 CUP | 2.37 % | 0.676 | 99.48 d |
| 240 | 1,63 CUP | 0.719 | 3.142.384,72 CUP | 4.009.561,19 CUP | 2.37 % | 0.689 | 112.26 d |
| 270 | 1,63 CUP | 0.718 | 3.228.983,60 CUP | 3.683.494,58 CUP | 2.37 % | 0.701 | 125.09 d |
| 300 | 1,63 CUP | 0.718 | 3.316.934,75 CUP | 3.357.870,65 CUP | 2.38 % | 0.711 | 137.91 d |
| 330 | 1,63 CUP | 0.718 | 3.358.867,41 CUP | 3.082.002,87 CUP | 2.39 % | 0.720 | 151.00 d |
| 360 | 1,63 CUP | 0.718 | 3.449.756,20 CUP | 2.755.718,18 CUP | 2.39 % | 0.727 | 164.05 d |

## 4. Qué intentaba romper y qué se observó

- Comparar recaudación y sostenibilidad con la base sin impuestos.

## 5. Límites del resultado

- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.
- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.
- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.
- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.
- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.

## 6. Reproducción

```bash
cd tools/economy-lab
npm run sim -- --scenario fiscal-balanced --seed 20261203 --days 365
```

