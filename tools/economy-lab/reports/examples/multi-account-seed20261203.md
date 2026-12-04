# Escenario: Manipulación con multicuenta

**ID:** `multi-account` · **Semilla:** 20261203 · **Horizonte:** 365 días · **Hogares:** 3000
**Motor:** 1.1.0 · **Catálogo:** 1 · **configHash:** `72dfeba9` · **resultHash:** `6b460ee7`

Hogares duplicados intentan cobrar dos remesas y dos bodegas por ciclo.

> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.

## 1. Resultado general

| Indicador | Valor |
|---|---|
| Conciliación contable | CUADRA |
| Tiempo de ejecución | 14.13 s |
| Índice de precios final | 0.739 (base 1,000) |
| Inflación de arranque (primer 10 %) | 1.33 % |
| Inflación anualizada tras arranque | -31.16 % |
| M1 inicial → final | 6.304.612,83 CUP → 3.447.764,48 CUP |
| Crecimiento anualizado de M1 | -45.31 % |
| CUP emitido neto | 33.275.000,00 CUP |
| Fuentes / sumideros | +33.275.000,00 CUP / −0,00 CUP |
| Desempleo medio / máximo | 4.09 % / 4.39 % |
| Ingreso mediano medio | 18,20 CUP |
| Gini medio / final | 0.585 / 0.688 |
| Unidades de comida no cubiertas | 1131564 |
| Cobertura mínima de alimentos | 0.00 días |
| Cobertura eléctrica mínima | 100.00 % |
| Empresas activas | 78 de 80 (2 quiebras) |
| Tesorería inicial → final | 5.000.000,00 CUP → 993.546,29 CUP |
| Cobertura de nómina pública | 43 días |
| Recaudación / nómina pública / compras | 0,00 CUP / 8.322.000,00 CUP / 3.496.347,91 CUP |
| Remesas pagadas / presupuesto restante | 7.648.761,00 CUP / 12.351.239,00 CUP |
| Depósitos / liquidez / mora del banco | 14.607.450,23 CUP / 108.55 % / 0.00 % |
| Préstamos castigados (impago) | 0,00 CUP |
| CUP-R convertido / gastado | 64.220,00 CUP-R / 32.110,00 CUP-R |
| Ventaja CUP de hogares premium | n/d |

## 2. Hallazgos

| Severidad | Código | Mensaje | Evidencia |
|---|---|---|---|
| critical | TREASURY_SHORTFALL | La Tesorería no cubre cuatro meses de nómina pública. | 43 días de cobertura |
| info | REMITTANCE_DUPLICATE | Se bloquearon cobros duplicados de remesa. | 78441 intentos |
| warning | WEALTH_CONCENTRATION | La concentración de riqueza supera Gini 0,6. | 0.688 |
| warning | FIRM_BANKRUPTCY | Se produjeron quiebras de empresas. | 2 empresas |

## 3. Serie mensual

| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |
|---|---|---|---|---|---|---|---|
| 0 | 2,88 CUP | 1.026 | 6.304.612,83 CUP | 4.997.691,20 CUP | 2.39 % | 0.032 | 0.00 d |
| 30 | 2,32 CUP | 1.040 | 4.797.012,91 CUP | 4.739.189,90 CUP | 2.39 % | 0.418 | 12.89 d |
| 60 | 1,93 CUP | 0.891 | 3.997.121,88 CUP | 4.385.883,75 CUP | 4.36 % | 0.492 | 27.15 d |
| 90 | 1,75 CUP | 0.820 | 3.662.788,76 CUP | 4.038.192,19 CUP | 4.36 % | 0.540 | 42.44 d |
| 120 | 1,65 CUP | 0.781 | 3.542.405,76 CUP | 3.729.975,02 CUP | 4.37 % | 0.575 | 56.58 d |
| 150 | 1,63 CUP | 0.762 | 3.470.738,95 CUP | 3.378.504,58 CUP | 4.37 % | 0.603 | 70.00 d |
| 180 | 1,63 CUP | 0.753 | 3.401.663,92 CUP | 3.026.738,76 CUP | 4.38 % | 0.623 | 83.17 d |
| 210 | 1,63 CUP | 0.747 | 3.299.428,22 CUP | 2.725.129,34 CUP | 4.39 % | 0.640 | 95.77 d |
| 240 | 1,63 CUP | 0.743 | 3.271.306,11 CUP | 2.373.561,70 CUP | 4.33 % | 0.653 | 108.90 d |
| 270 | 1,63 CUP | 0.741 | 3.290.282,45 CUP | 2.022.006,43 CUP | 4.34 % | 0.663 | 122.24 d |
| 300 | 1,63 CUP | 0.740 | 3.341.994,31 CUP | 1.670.083,59 CUP | 4.22 % | 0.672 | 135.15 d |
| 330 | 1,63 CUP | 0.739 | 3.364.361,39 CUP | 1.368.339,05 CUP | 4.23 % | 0.680 | 148.37 d |
| 360 | 1,63 CUP | 0.739 | 3.458.202,37 CUP | 1.017.312,73 CUP | 4.24 % | 0.687 | 161.80 d |

## 4. Qué intentaba romper y qué se observó

- Verificar que la idempotencia bloquea los cobros duplicados.

## 5. Límites del resultado

- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.
- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.
- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.
- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.
- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.

## 6. Reproducción

```bash
cd tools/economy-lab
npm run sim -- --scenario multi-account --seed 20261203 --days 365
```

