# Escenario: Apagones regionales

**ID:** `blackouts` · **Semilla:** 20261203 · **Horizonte:** 365 días · **Hogares:** 3000
**Motor:** 1.1.0 · **Catálogo:** 1 · **configHash:** `1c7b1d53` · **resultHash:** `7e6c3978`

Generación al 55 % durante seis meses.

> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.

## 1. Resultado general

| Indicador | Valor |
|---|---|
| Conciliación contable | CUADRA |
| Tiempo de ejecución | 7.44 s |
| Índice de precios final | 1.545 (base 1,000) |
| Inflación de arranque (primer 10 %) | 0.31 % |
| Inflación anualizada tras arranque | 55.83 % |
| M1 inicial → final | 6.305.185,83 CUP → 510.289,15 CUP |
| Crecimiento anualizado de M1 | -91.91 % |
| CUP emitido neto | 33.275.000,00 CUP |
| Fuentes / sumideros | +33.275.000,00 CUP / −0,00 CUP |
| Desempleo medio / máximo | 67.76 % / 85.18 % |
| Ingreso mediano medio | 14,39 CUP |
| Gini medio / final | 0.585 / 0.697 |
| Unidades de comida no cubiertas | 8353432 |
| Cobertura mínima de alimentos | 0.00 días |
| Cobertura eléctrica mínima | 89.61 % |
| Empresas activas | 3 de 80 (77 quiebras) |
| Tesorería inicial → final | 5.000.000,00 CUP → 4.021.516,95 CUP |
| Cobertura de nómina pública | 176 días |
| Recaudación / nómina pública / compras | 0,00 CUP / 8.322.000,00 CUP / 626.837,22 CUP |
| Remesas pagadas / presupuesto restante | 7.884.084,00 CUP / 12.115.916,00 CUP |
| Depósitos / liquidez / mora del banco | 14.752.277,90 CUP / 108.47 % / 0.00 % |
| Préstamos castigados (impago) | 0,00 CUP |
| CUP-R convertido / gastado | 64.220,00 CUP-R / 32.110,00 CUP-R |
| Ventaja CUP de hogares premium | n/d |

## 2. Hallazgos

| Severidad | Código | Mensaje | Evidencia |
|---|---|---|---|
| critical | INFLATION_BREAKER | La inflación anualizada supera el límite del BCN. | 5583 bp/año |
| warning | HIGH_UNEMPLOYMENT | El desempleo supera el 25 % de la fuerza laboral. | 8516 bp |
| critical | FOOD_SCARCITY | La cobertura de alimentos cae por debajo de un día en alguna región. | 0.00 días |
| warning | WEALTH_CONCENTRATION | La concentración de riqueza supera Gini 0,6. | 0.697 |
| critical | FIRM_BANKRUPTCY | Se produjeron quiebras de empresas. | 77 empresas |

## 3. Serie mensual

| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |
|---|---|---|---|---|---|---|---|
| 0 | 2,88 CUP | 1.026 | 6.305.185,83 CUP | 4.997.691,20 CUP | 2.39 % | 0.032 | 0.00 d |
| 30 | 2,30 CUP | 1.029 | 4.808.774,22 CUP | 4.740.382,79 CUP | 2.39 % | 0.418 | 11.88 d |
| 60 | 3,31 CUP | 1.365 | 3.568.013,11 CUP | 4.392.029,92 CUP | 21.30 % | 0.485 | 0.00 d |
| 90 | 3,64 CUP | 1.508 | 2.028.717,48 CUP | 4.352.983,92 CUP | 68.37 % | 0.539 | 0.00 d |
| 120 | 3,64 CUP | 1.531 | 1.169.913,92 CUP | 4.367.054,29 CUP | 78.15 % | 0.577 | 0.00 d |
| 150 | 3,64 CUP | 1.547 | 776.946,29 CUP | 4.354.852,54 CUP | 83.49 % | 0.602 | 0.00 d |
| 180 | 3,64 CUP | 1.547 | 619.424,77 CUP | 4.317.396,55 CUP | 84.81 % | 0.621 | 0.00 d |
| 210 | 3,64 CUP | 1.547 | 559.744,87 CUP | 4.273.461,95 CUP | 84.96 % | 0.638 | 0.00 d |
| 240 | 3,64 CUP | 1.544 | 536.021,32 CUP | 4.227.097,95 CUP | 84.95 % | 0.652 | 0.00 d |
| 270 | 3,64 CUP | 1.543 | 525.174,93 CUP | 4.176.828,95 CUP | 85.07 % | 0.665 | 0.00 d |
| 300 | 3,64 CUP | 1.543 | 519.227,50 CUP | 4.126.615,95 CUP | 85.16 % | 0.676 | 0.00 d |
| 330 | 3,64 CUP | 1.544 | 513.799,68 CUP | 4.077.847,95 CUP | 85.13 % | 0.687 | 0.00 d |
| 360 | 3,64 CUP | 1.545 | 510.097,68 CUP | 4.027.916,95 CUP | 85.17 % | 0.696 | 0.00 d |

## 4. Qué intentaba romper y qué se observó

- Medir caída de producción sin destruir inventario.

## 5. Límites del resultado

- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.
- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.
- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.
- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.
- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.

## 6. Reproducción

```bash
cd tools/economy-lab
npm run sim -- --scenario blackouts --seed 20261203 --days 365
```

