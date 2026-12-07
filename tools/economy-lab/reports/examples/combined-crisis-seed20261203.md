# Escenario: Crisis combinada

**ID:** `combined-crisis` · **Semilla:** 20261203 · **Horizonte:** 365 días · **Hogares:** 3000
**Motor:** 1.1.0 · **Catálogo:** 1 · **configHash:** `d18eaeb5` · **resultHash:** `3f224204`

Desempleo, apagones, transporte, insumos y pérdida de Tesorería en el mismo trimestre.

> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.

## 1. Resultado general

| Indicador | Valor |
|---|---|
| Conciliación contable | CUADRA |
| Tiempo de ejecución | 8.75 s |
| Índice de precios final | 1.425 (base 1,000) |
| Inflación de arranque (primer 10 %) | 0.23 % |
| Inflación anualizada tras arranque | 42.83 % |
| M1 inicial → final | 3.506.585,83 CUP → 1.484.465,86 CUP |
| Crecimiento anualizado de M1 | -57.67 % |
| CUP emitido neto | 24.975.000,00 CUP |
| Fuentes / sumideros | +24.975.000,00 CUP / −0,00 CUP |
| Desempleo medio / máximo | 60.88 % / 81.51 % |
| Ingreso mediano medio | 13,23 CUP |
| Gini medio / final | 0.663 / 0.775 |
| Unidades de comida no cubiertas | 6414268 |
| Cobertura mínima de alimentos | 0.00 días |
| Cobertura eléctrica mínima | 89.61 % |
| Empresas activas | 34 de 80 (46 quiebras) |
| Tesorería inicial → final | 1.000.000,00 CUP → 21.586,21 CUP |
| Cobertura de nómina pública | 0 días |
| Recaudación / nómina pública / compras | 0,00 CUP / 7.957.096,80 CUP / 857.413,96 CUP |
| Remesas pagadas / presupuesto restante | 7.884.084,00 CUP / 12.115.916,00 CUP |
| Depósitos / liquidez / mora del banco | 10.978.031,93 CUP / 102.27 % / 0.00 % |
| Préstamos castigados (impago) | 0,00 CUP |
| CUP-R convertido / gastado | 64.220,00 CUP-R / 32.110,00 CUP-R |
| Ventaja CUP de hogares premium | n/d |

## 2. Hallazgos

| Severidad | Código | Mensaje | Evidencia |
|---|---|---|---|
| critical | INFLATION_BREAKER | La inflación anualizada supera el límite del BCN. | 4283 bp/año |
| critical | TREASURY_SHORTFALL | La Tesorería no cubre cuatro meses de nómina pública. | 0 días de cobertura |
| warning | HIGH_UNEMPLOYMENT | El desempleo supera el 25 % de la fuerza laboral. | 8148 bp |
| critical | FOOD_SCARCITY | La cobertura de alimentos cae por debajo de un día en alguna región. | 0.00 días |
| warning | WEALTH_CONCENTRATION | La concentración de riqueza supera Gini 0,6. | 0.775 |
| critical | FIRM_BANKRUPTCY | Se produjeron quiebras de empresas. | 46 empresas |
| warning | WAGE_ARREARS | Hay salarios públicos impagos acumulados. | 36490320 centavos |

## 3. Serie mensual

| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |
|---|---|---|---|---|---|---|---|
| 0 | 2,88 CUP | 1.026 | 3.506.585,83 CUP | 996.291,20 CUP | 2.39 % | 0.032 | 0.00 d |
| 30 | 2,32 CUP | 1.028 | 2.238.235,25 CUP | 696.938,10 CUP | 3.31 % | 0.440 | 12.80 d |
| 60 | 1,94 CUP | 0.857 | 3.112.899,66 CUP | 297.368,65 CUP | 39.72 % | 0.519 | 0.00 d |
| 90 | 2,34 CUP | 0.964 | 5.983.573,28 CUP | 67.758,64 CUP | 40.23 % | 0.649 | 0.00 d |
| 120 | 3,00 CUP | 1.131 | 6.576.460,43 CUP | 17.606,21 CUP | 55.51 % | 0.673 | 0.00 d |
| 150 | 4,44 CUP | 1.449 | 7.140.683,19 CUP | 22.184,77 CUP | 73.75 % | 0.689 | 0.00 d |
| 180 | 4,54 CUP | 1.532 | 7.385.551,85 CUP | 25.236,21 CUP | 81.48 % | 0.709 | 0.00 d |
| 210 | 4,54 CUP | 1.435 | 2.768.343,71 CUP | 22.614,61 CUP | 81.44 % | 0.726 | 0.00 d |
| 240 | 4,54 CUP | 1.428 | 1.775.193,61 CUP | 22.405,41 CUP | 81.42 % | 0.739 | 0.00 d |
| 270 | 4,54 CUP | 1.427 | 1.557.050,35 CUP | 22.109,21 CUP | 81.41 % | 0.751 | 0.00 d |
| 300 | 4,54 CUP | 1.426 | 1.505.786,27 CUP | 21.621,21 CUP | 81.49 % | 0.759 | 0.00 d |
| 330 | 4,54 CUP | 1.426 | 1.491.018,76 CUP | 21.505,01 CUP | 81.46 % | 0.767 | 0.00 d |
| 360 | 4,54 CUP | 1.425 | 1.484.269,14 CUP | 21.704,21 CUP | 81.50 % | 0.774 | 0.00 d |

## 4. Qué intentaba romper y qué se observó

- Identificar si el sistema se recupera o entra en espiral.

## 5. Límites del resultado

- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.
- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.
- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.
- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.
- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.

## 6. Reproducción

```bash
cd tools/economy-lab
npm run sim -- --scenario combined-crisis --seed 20261203 --days 365
```

