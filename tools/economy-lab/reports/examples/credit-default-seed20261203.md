# Escenario: Crédito y morosidad

**ID:** `credit-default` · **Semilla:** 20261203 · **Horizonte:** 365 días · **Hogares:** 3000
**Motor:** 1.1.0 · **Catálogo:** 1 · **configHash:** `70409557` · **resultHash:** `7e7f7ba5`

Préstamos experimentales con capital empresarial escaso, plazo corto, tasa alta y colapso de demanda: debe producir mora y castigos medibles.

> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.

## 1. Resultado general

| Indicador | Valor |
|---|---|
| Conciliación contable | CUADRA |
| Tiempo de ejecución | 9.70 s |
| Índice de precios final | 0.228 (base 1,000) |
| Inflación de arranque (primer 10 %) | -0.81 % |
| Inflación anualizada tras arranque | -80.55 % |
| M1 inicial → final | 2.632.911,05 CUP → 2.098.028,94 CUP |
| Crecimiento anualizado de M1 | -20.32 % |
| CUP emitido neto | 22.995.000,00 CUP |
| Fuentes / sumideros | +22.995.000,00 CUP / −0,00 CUP |
| Desempleo medio / máximo | 65.90 % / 78.39 % |
| Ingreso mediano medio | 11,73 CUP |
| Gini medio / final | 0.615 / 0.746 |
| Unidades de comida no cubiertas | 1881167 |
| Cobertura mínima de alimentos | 0.00 días |
| Cobertura eléctrica mínima | 100.00 % |
| Empresas activas | 77 de 80 (3 quiebras) |
| Tesorería inicial → final | 200.000,00 CUP → 19.597,02 CUP |
| Cobertura de nómina pública | 0 días |
| Recaudación / nómina pública / compras | 0,00 CUP / 6.895.855,20 CUP / 209.903,05 CUP |
| Remesas pagadas / presupuesto restante | 7.884.084,00 CUP / 12.115.916,00 CUP |
| Depósitos / liquidez / mora del banco | 8.686.442,17 CUP / 100.57 % / 0.00 % |
| Préstamos castigados (impago) | 1.916,21 CUP |
| CUP-R convertido / gastado | 64.220,00 CUP-R / 32.110,00 CUP-R |
| Ventaja CUP de hogares premium | n/d |

## 2. Hallazgos

| Severidad | Código | Mensaje | Evidencia |
|---|---|---|---|
| critical | TREASURY_SHORTFALL | La Tesorería no cubre cuatro meses de nómina pública. | 0 días de cobertura |
| warning | HIGH_UNEMPLOYMENT | El desempleo supera el 25 % de la fuerza laboral. | 7837 bp |
| critical | FOOD_SCARCITY | La cobertura de alimentos cae por debajo de un día en alguna región. | 0.00 días |
| warning | WEALTH_CONCENTRATION | La concentración de riqueza supera Gini 0,6. | 0.746 |
| warning | BANK_WRITE_OFF | Se castigaron préstamos impagados. | 191621 centavos |
| warning | FIRM_BANKRUPTCY | Se produjeron quiebras de empresas. | 3 empresas |
| warning | WAGE_ARREARS | Hay salarios públicos impagos acumulados. | 142614480 centavos |

## 3. Serie mensual

| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |
|---|---|---|---|---|---|---|---|
| 0 | 2,88 CUP | 1.026 | 2.632.911,05 CUP | 195.851,20 CUP | 2.39 % | 0.031 | 0.00 d |
| 30 | 2,30 CUP | 1.018 | 1.464.130,10 CUP | 13.397,83 CUP | 3.31 % | 0.457 | 13.77 d |
| 60 | 1,92 CUP | 0.840 | 1.315.499,88 CUP | 19.211,92 CUP | 77.90 % | 0.518 | 88.00 d |
| 90 | 1,15 CUP | 0.517 | 1.547.195,16 CUP | 16.164,18 CUP | 77.89 % | 0.540 | 73.30 d |
| 120 | 0,84 CUP | 0.385 | 1.752.138,66 CUP | 17.492,57 CUP | 77.97 % | 0.581 | 58.48 d |
| 150 | 0,59 CUP | 0.304 | 1.894.377,60 CUP | 19.659,23 CUP | 77.94 % | 0.616 | 43.55 d |
| 180 | 0,47 CUP | 0.268 | 1.956.035,99 CUP | 20.307,00 CUP | 78.09 % | 0.647 | 28.55 d |
| 210 | 0,47 CUP | 0.260 | 1.983.329,84 CUP | 20.602,53 CUP | 78.34 % | 0.672 | 13.56 d |
| 240 | 0,47 CUP | 0.256 | 2.004.173,29 CUP | 20.500,98 CUP | 78.33 % | 0.692 | 0.00 d |
| 270 | 0,47 CUP | 0.256 | 2.020.905,09 CUP | 20.368,18 CUP | 78.31 % | 0.709 | 0.00 d |
| 300 | 0,47 CUP | 0.256 | 2.034.356,34 CUP | 20.603,18 CUP | 78.39 % | 0.723 | 0.00 d |
| 330 | 0,38 CUP | 0.238 | 2.054.655,29 CUP | 19.534,45 CUP | 78.34 % | 0.735 | 0.00 d |
| 360 | 0,33 CUP | 0.227 | 2.091.633,34 CUP | 19.603,53 CUP | 78.38 % | 0.745 | 0.00 d |

## 4. Qué intentaba romper y qué se observó

- La cartera en riesgo debe ser > 0 en algún día del horizonte.
- Debe existir al menos un préstamo castigado por impago.
- El crédito no puede crear CUP: la cartera se fondea con el fondo existente.

## 5. Límites del resultado

- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.
- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.
- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.
- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.
- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.

## 6. Reproducción

```bash
cd tools/economy-lab
npm run sim -- --scenario credit-default --seed 20261203 --days 365
```

