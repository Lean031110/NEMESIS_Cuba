# Escenario: Base sin instrumentos fiscales

**ID:** `baseline` · **Semilla:** 20261203 · **Horizonte:** 365 días · **Hogares:** 5000
**Motor:** 1.1.0 · **Catálogo:** 1 · **configHash:** `09376e76` · **resultHash:** `32698894`

Economía de referencia con impuestos a cero para exponer el déficit estructural de la nómina pública.

> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.

## 1. Resultado general

| Indicador | Valor |
|---|---|
| Conciliación contable | CUADRA |
| Tiempo de ejecución | 14.40 s |
| Índice de precios final | 0.750 (base 1,000) |
| Inflación de arranque (primer 10 %) | -0.09 % |
| Inflación anualizada tras arranque | -28.97 % |
| M1 inicial → final | 7.839.338,03 CUP → 4.965.566,53 CUP |
| Crecimiento anualizado de M1 | -36.66 % |
| CUP emitido neto | 34.875.000,00 CUP |
| Fuentes / sumideros | +34.875.000,00 CUP / −0,00 CUP |
| Desempleo medio / máximo | 2.54 % / 2.88 % |
| Ingreso mediano medio | 17,80 CUP |
| Gini medio / final | 0.604 / 0.706 |
| Unidades de comida no cubiertas | 1733924 |
| Cobertura mínima de alimentos | 0.03 días |
| Cobertura eléctrica mínima | 100.00 % |
| Empresas activas | 77 de 80 (3 quiebras) |
| Tesorería inicial → final | 5.000.000,00 CUP → 22.185,09 CUP |
| Cobertura de nómina pública | 0 días |
| Recaudación / nómina pública / compras | 0,00 CUP / 12.765.851,15 CUP / 2.751.050,56 CUP |
| Remesas pagadas / presupuesto restante | 13.139.643,00 CUP / 6.860.357,00 CUP |
| Depósitos / liquidez / mora del banco | 21.151.891,38 CUP / 105.90 % / 0.00 % |
| Préstamos castigados (impago) | 0,00 CUP |
| CUP-R convertido / gastado | 64.220,00 CUP-R / 32.110,00 CUP-R |
| Ventaja CUP de hogares premium | -2.39 % |

## 2. Hallazgos

| Severidad | Código | Mensaje | Evidencia |
|---|---|---|---|
| critical | TREASURY_SHORTFALL | La Tesorería no cubre cuatro meses de nómina pública. | 0 días de cobertura |
| warning | WEALTH_CONCENTRATION | La concentración de riqueza supera Gini 0,6. | 0.706 |
| warning | FIRM_BANKRUPTCY | Se produjeron quiebras de empresas. | 3 empresas |
| warning | WAGE_ARREARS | Hay salarios públicos impagos acumulados. | 120817385 centavos |

## 3. Serie mensual

| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |
|---|---|---|---|---|---|---|---|
| 0 | 2,88 CUP | 1.026 | 7.839.338,03 CUP | 4.998.206,20 CUP | 1.28 % | 0.031 | 0.03 d |
| 30 | 2,28 CUP | 1.025 | 5.366.722,24 CUP | 4.642.589,66 CUP | 1.28 % | 0.430 | 14.70 d |
| 60 | 1,88 CUP | 0.860 | 4.560.582,73 CUP | 4.108.480,80 CUP | 2.53 % | 0.509 | 29.34 d |
| 90 | 1,69 CUP | 0.796 | 4.507.967,53 CUP | 3.555.424,79 CUP | 2.53 % | 0.561 | 42.74 d |
| 120 | 1,63 CUP | 0.758 | 4.482.796,93 CUP | 3.042.073,20 CUP | 2.54 % | 0.599 | 55.77 d |
| 150 | 1,63 CUP | 0.744 | 4.450.312,06 CUP | 2.485.561,18 CUP | 2.54 % | 0.627 | 68.52 d |
| 180 | 1,63 CUP | 0.736 | 4.401.294,49 CUP | 1.931.090,98 CUP | 2.55 % | 0.647 | 81.35 d |
| 210 | 1,63 CUP | 0.730 | 4.388.395,78 CUP | 1.425.462,72 CUP | 2.85 % | 0.662 | 94.43 d |
| 240 | 1,63 CUP | 0.727 | 4.516.405,99 CUP | 871.399,79 CUP | 2.85 % | 0.674 | 107.42 d |
| 270 | 1,63 CUP | 0.726 | 4.698.963,42 CUP | 314.945,22 CUP | 2.86 % | 0.684 | 120.39 d |
| 300 | 1,72 CUP | 0.746 | 4.709.156,47 CUP | 22.263,90 CUP | 2.86 % | 0.694 | 134.67 d |
| 330 | 1,74 CUP | 0.750 | 4.772.550,79 CUP | 22.271,63 CUP | 2.87 % | 0.699 | 150.88 d |
| 360 | 1,74 CUP | 0.750 | 4.940.319,02 CUP | 22.181,47 CUP | 2.88 % | 0.705 | 167.05 d |

## 4. Qué intentaba romper y qué se observó

- Medir si la Tesorería sobrevive un año sin impuestos.
- Servir de comparación para todos los choques.

## 5. Límites del resultado

- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.
- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.
- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.
- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.
- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.

## 6. Reproducción

```bash
cd tools/economy-lab
npm run sim -- --scenario baseline --seed 20261203 --days 365
```

