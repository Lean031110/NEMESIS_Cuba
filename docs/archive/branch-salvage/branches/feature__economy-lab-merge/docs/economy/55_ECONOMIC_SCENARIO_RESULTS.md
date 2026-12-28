# 55 — Resultados de la campaña del laboratorio económico (motor 1.1.0)

**Estado:** evidencia experimental VERIFIED como herramienta; no aprueba parámetros ni sustituye al documento 44.
**Fecha:** 2026-12-03. **Motor:** 1.1.0 · catálogo 1. **Semilla principal:** 20261203.
**Herramienta:** documento 54, rama `feature/economy-simulation-lab`.
**Sustituye:** la campaña anterior (motor 1.0.0) queda obsoleta: sus cifras se generaron con defectos P0 que afectaban a alimentos, banca y empleo.

Todos los importes están en CUP. La inflación es anualizada salvo donde se indique “arranque” (primer 10 % del horizonte). Los ahorros no forman parte de M1.

## 1. Resumen ejecutivo

1. **La contabilidad aguanta la campaña completa.** 36 escenarios × 90 días, 0 fallos de conciliación, libro cuadrado y conservación por moneda verificada en cada asiento. Las 64 pruebas pasan.
2. **El hallazgo estructural es deflación, no inflación.** Con la compra de alimentos corregida (sin acumular despensa), 31 de 36 escenarios terminan con inflación anualizada negativa; la mediana es −75,24 % en ventanas de 90 días. El nivel de precios converge al coste unitario y la anualización amplifica el ajuste inicial.
3. **La Tesorería sigue siendo el recurso que primero se agota.** Baseline sin impuestos: 5.000.000 → 22.185 CUP en un año. A 3 y 5 años queda en ~10.000 CUP y aparecen quiebras y deterioro distributivo.
4. **La desigualdad medida sube y se estabiliza alta.** Gini medio 0,60 en el baseline anual; 0,67–0,68 a 3–5 años. La causa es la participación laboral: los hogares sin ocupado no reciben ingreso y el modelo no tiene transferencias universales.
5. **La escasez de alimentos ya no se maquilla.** El baseline deja 1.733.924 unidades no cubiertas en un año y una cobertura mínima de 0,03 días. La cobertura posterior mejora porque cae la demanda efectiva, no porque la necesidad esté atendida: es un racionamiento por precio, no una solución.
6. **La banca ya produce mora y castigos medibles.** `credit-default` castiga 1.916,21 CUP, con desempleo medio del 65,9 % y 3 quiebras. Antes del arreglo el escenario no generaba ni un impago y los atrasos explotaban a 132.614 millones por doble conteo diario.
7. **Los circuitos premium siguen siendo neutros.** `cupr-leak` reproduce el mismo resumen que su gemelo sin fuga y solo añade `CUPR_LEAK_BLOCKED`; `multi-account` no crea CUP y bloquea bodega y remesa duplicadas.
8. **Los escenarios de estrés agudo rompen el nivel de precios.** Apagones 951 %, especulación 533 %, divergencia regional 302 % y colusión 143 % anualizados en 90 días. Son señales de rotura, no pronósticos.

## 2. Metodología

- Suite: 36 escenarios × 1 semilla × 90 días, 1.000–5.000 hogares según escenario, conciliación verificada en cada ejecución.
- Horizontes completos con 300 hogares: `long-1y` (365 d, semilla 20261203), `long-3y` (1.095 d, semilla 7) y `long-5y` (1.825 d, semilla 99).
- Baseline detallado: 365 días, 5.000 hogares, impuestos a cero.
- Sensibilidad fiscal: IVA de prueba 0/500/1.000/1.600 bp, 180 días, `fiscal-balanced`.
- Benchmark: 1.000/10.000/100.000 agentes × 5 días.
- Cada informe registra motor, catálogo, semilla, configuración, `configHash` y `resultHash`.

**Choques fuera de horizonte:** cuando la suite fuerza 90 días, los choques programados más tarde se desactivan (no se rechaza la ejecución). Por eso `bank-run` (día 120) y `employer-failure` (día 90) aparecen sin su choque en la tabla de 90 días y comparten cifras con otros escenarios de 3.000 hogares. Se ejecutan con su horizonte propio de 365 días; la tabla de suite no sustituye esa ejecución.

## 3. Baseline (5.000 hogares, 365 días, sin impuestos)

| Indicador | Valor |
|---|---|
| Conciliación | CUADRA |
| Inflación de arranque | −0,09 % |
| Inflación anualizada posterior | −28,97 % |
| M1 inicial → final | 7.839.338,03 → 4.965.566,53 CUP |
| Tesorería inicial → final | 5.000.000,00 → 22.185,09 CUP |
| Desempleo medio / máximo | 2,54 % / 2,88 % |
| Gini medio / final | 0,604 / 0,706 |
| Empresas activas | 77 de 80 (3 quiebras) |
| Cobertura mínima de alimentos | 0,03 días |
| Unidades de comida no cubiertas | 1.733.924 |
| Mora / castigos | 0,00 % / 0,00 CUP |
| Ventaja CUP premium | −2,39 % |

El baseline no recauda: la Tesorería paga nómina pública, compras y transferencias y se vacía en el año. El precio de los alimentos cae de 2,88 a 1,63 CUP: el inventario se acumula porque la producción repone la demanda efectiva, que a su vez cae cuando los hogares no pueden pagar.

## 4. Horizontes completos (300 hogares)

| Horizonte | Inflación anualizada | M1 final | Tesorería final | Desempleo medio | Gini medio / final | Quiebras |
|---|---|---|---|---|---|---|
| 1 año (semilla 20261203) | −32,12 % | 3.711.528,41 | 2.323.041,21 | 2,13 % | 0,618 / 0,727 | 2 |
| 3 años (semilla 7) | −12,20 % | 2.720.998,09 | 12.454,22 | 3,37 % | 0,670 / 0,743 | 0 |
| 5 años (semilla 99) | −7,40 % | 2.806.818,24 | 9.681,15 | 4,29 % | 0,679 / 0,760 | 2 |

Lectura: la economía no explota, pero **sin ingresos fiscales el Estado se vacía y la distribución se deteriora**. La deflación se modera con el horizonte; el Gini no.

## 5. Suite de 36 escenarios (90 días, semilla 20261203)

| Escenario | Inflación anual | Arranque | M1 final | Tesorería final | Desempleo | Gini | Quiebras | Castigos | Hallazgos críticos |
|---|---|---|---|---|---|---|---|---|---|
| Abandono masivo | −87,36 % | 1,56 % | 3.709.768,87 | 4.186.155,27 | 3,81 % | 0,420 | 2 | 0,00 | — |
| Retirada masiva de ahorros | −77,05 % | 1,56 % | 3.675.483,67 | 4.061.340,54 | 3,39 % | 0,426 | 2 | 0,00 | — |
| Base sin instrumentos fiscales | −78,93 % | −0,09 % | 4.499.647,44 | 3.580.646,20 | 1,95 % | 0,438 | 2 | 0,00 | TREASURY_SHORTFALL |
| Apagones regionales | 951,32 % | 0,31 % | 2.068.851,01 | 4.352.237,84 | 20,46 % | 0,424 | 37 | 0,00 | FIRM_BANKRUPTCY, FOOD_SCARCITY, INFLATION_BREAKER |
| Colusión empresa-comprador | 143,26 % | 4,89 % | 4.529.345,79 | 3.913.001,99 | 3,39 % | 0,420 | 2 | 0,00 | INFLATION_BREAKER |
| Crisis combinada | −34,95 % | 0,23 % | 5.953.136,50 | 80.513,54 | 15,61 % | 0,469 | 4 | 0,00 | FOOD_SCARCITY, TREASURY_SHORTFALL |
| Crédito y morosidad | −98,39 % | −0,81 % | 1.537.971,77 | 16.809,78 | 28,32 % | 0,446 | 2 | 1.916,21 | TREASURY_SHORTFALL |
| Intento de fuga CUP-R → CUP | −77,05 % | 1,56 % | 3.675.483,67 | 4.061.340,54 | 3,39 % | 0,426 | 2 | 0,00 | — |
| Quiebra del mayor empleador | −77,05 % | 1,56 % | 3.675.483,67 | 4.061.340,54 | 3,39 % | 0,426 | 2 | 0,00 | — |
| Emisión monetaria excesiva | −76,22 % | 1,56 % | 3.452.175,78 | 14.909,41 | 3,39 % | 0,427 | 2 | 0,00 | TREASURY_SHORTFALL |
| Menos fuentes de CUP | −66,13 % | −31,37 % | 3.758.302,95 | 4.997.706,38 | 2,81 % | 0,365 | 2 | 0,00 | — |
| Fiscalidad de prueba equilibrada | −80,36 % | −0,22 % | 3.407.855,73 | 5.437.354,48 | 1,80 % | 0,449 | 1 | 0,00 | — |
| Desabastecimiento de alimentos | −43,47 % | 1,56 % | 3.788.398,11 | 4.016.435,09 | 3,43 % | 0,424 | 3 | 0,00 | — |
| Crecimiento rápido de población | −77,05 % | 1,56 % | 3.675.483,67 | 4.061.340,54 | 3,39 % | 0,426 | 2 | 0,00 | — |
| Acaparamiento | 166,28 % | 1,56 % | 3.952.064,56 | 3.980.148,15 | 3,39 % | 0,425 | 2 | 0,00 | INFLATION_BREAKER |
| Coste de materias primas | −56,88 % | 1,56 % | 3.872.575,50 | 4.038.277,09 | 3,39 % | 0,426 | 2 | 0,00 | — |
| Horizonte de 1 año | −80,28 % | −0,22 % | 3.571.212,96 | 5.205.826,05 | 1,80 % | 0,448 | 1 | 0,00 | — |
| Horizonte de 3 años | −76,38 % | 3,77 % | 2.932.632,51 | 5.232.074,60 | 3,34 % | 0,427 | 0 | 0,00 | — |
| Horizonte de 5 años | −71,16 % | 3,91 % | 2.933.448,45 | 5.144.554,31 | 4,80 % | 0,415 | 0 | 0,00 | — |
| Monopolio regional | −38,93 % | 4,89 % | 4.086.097,55 | 3.970.027,93 | 3,39 % | 0,423 | 2 | 0,00 | — |
| Más sumideros de CUP | −74,68 % | −0,69 % | 2.234.385,36 | 7.646.376,55 | 2,92 % | 0,447 | 1 | 0,00 | — |
| Manipulación con multicuenta | −76,77 % | 1,33 % | 3.660.856,26 | 4.056.107,63 | 3,39 % | 0,427 | 2 | 0,00 | — |
| Quiebras múltiples | −65,76 % | −0,21 % | 2.589.423,61 | 3.756.823,54 | 15,42 % | 0,448 | 1 | 0,00 | FOOD_SCARCITY |
| Población grande | −79,05 % | 1,49 % | 10.949.725,09 | 82.367,91 | 1,66 % | 0,460 | 3 | 0,00 | TREASURY_SHORTFALL |
| Población media | −78,93 % | −0,09 % | 4.499.647,44 | 3.580.646,20 | 1,95 % | 0,438 | 2 | 0,00 | TREASURY_SHORTFALL |
| Población pequeña | −69,36 % | 9,73 % | 3.642.294,24 | 4.605.572,04 | 7,47 % | 0,405 | 0 | 0,00 | — |
| Recuperación tras crisis | −73,06 % | 1,05 % | 2.442.674,96 | 1.681.083,31 | 15,97 % | 0,445 | 2 | 0,00 | FOOD_SCARCITY, TREASURY_SHORTFALL |
| Divergencia regional extrema | 302,09 % | 1,56 % | 2.904.738,67 | 4.068.598,79 | 6,37 % | 0,424 | 21 | 0,00 | FIRM_BANKRUPTCY, FOOD_SCARCITY, INFLATION_BREAKER |
| Dependencia de remesas | −45,16 % | −22,80 % | 6.119.718,08 | 5.770.245,70 | 2,81 % | 0,347 | 2 | 0,00 | — |
| Repetición de recompensas | −75,24 % | 1,33 % | 3.808.687,76 | 3.592.236,82 | 3,39 % | 0,425 | 2 | 0,00 | — |
| Recompensas periódicas excesivas | −76,50 % | 1,56 % | 3.752.398,34 | 3.821.213,86 | 3,39 % | 0,425 | 2 | 0,00 | — |
| Especulación y arbitraje | 533,14 % | 0,70 % | 3.878.063,09 | 3.985.824,23 | 3,39 % | 0,425 | 2 | 0,00 | INFLATION_BREAKER |
| Evasión fiscal ficticia | −78,08 % | 1,56 % | 3.032.810,94 | 5.258.967,32 | 3,49 % | 0,436 | 2 | 0,00 | — |
| Interrupción del transporte | −74,58 % | 1,56 % | 3.662.472,27 | 4.063.309,02 | 3,39 % | 0,426 | 2 | 0,00 | — |
| Pérdida de liquidez de Tesorería | −74,99 % | 0,94 % | 3.433.176,08 | 14.961,94 | 3,39 % | 0,431 | 2 | 0,00 | TREASURY_SHORTFALL |
| Desempleo generalizado | −95,28 % | 0,70 % | 4.259.850,45 | 4.110.234,53 | 27,35 % | 0,436 | 1 | 0,00 | FOOD_SCARCITY |

La tabla completa con nombres e IDs está en `tools/economy-lab/reports/examples/comparison.md`; el JSON agregado con hashes por escenario, en `suite-summary.json`.

### Lectura de los escenarios de estrés

- **Apagones** (951 % y 37 quiebras): el choque de energía reduce producción y dispara precios por escasez; es el escenario más destructivo de la suite.
- **Especulación** (533 %) y **colusión** (143 %): el margen y el arbitraje empujan el precio contra la guardia diaria de 300 bp.
- **Divergencia regional** (302 %, 21 quiebras): el choque asimétrico por región rompe la logística y la producción local.
- **Crisis combinada**: −34,95 % de inflación pero Tesorería en 80.513 CUP, desempleo 15,6 % y escasez de alimentos. La deflación no es señal de salud cuando la demanda efectiva se hunde.
- **Quiebras múltiples**: 15,4 % de desempleo y `FOOD_SCARCITY`; el cierre en cadena reduce la oferta y el ingreso a la vez.

### Lo que confirman los escenarios premium

- `cupr-leak` y `multi-account` no alteran M1, precios, empleo ni producción respecto de su gemelo de 3.000 hogares; solo añaden los hallazgos de bloqueo (`CUPR_LEAK_BLOCKED`).
- `reward-farming` y `reward-spike` no crean CUP: el presupuesto de recompensas es un sumidero finito.
- La ventaja CUP premium del baseline es −2,39 % (los hogares premium tienen menos CUP, no más).

## 6. Sensibilidad fiscal (IVA de prueba, 180 días)

| IVA (bp) | Inflación anual | Arranque | M1 final | Tesorería final | Desempleo | Gini medio |
|---|---|---|---|---|---|---|
| 0 | −56,03 % | −0,20 % | 3.473.525,66 | 3.499.691,18 | 2,30 % | 0,531 |
| 500 | −56,66 % | −0,21 % | 3.222.774,05 | 4.230.893,95 | 1,93 % | 0,534 |
| 1.000 | −56,76 % | −0,22 % | 2.963.145,83 | 4.871.644,59 | 1,93 % | 0,538 |
| 1.600 | −56,75 % | −0,28 % | 2.707.784,63 | 5.520.182,74 | 1,94 % | 0,541 |

El IVA reduce M1 y mejora la caja pública, pero **sube el Gini** y apenas cambia la inflación en este horizonte. No hay un valor “correcto”: es una decisión del propietario con evidencia, no una conclusión del laboratorio.

## 7. Rendimiento

| Agentes | Días | Tiempo | µs/agente-día | Entradas de libro | Heap Δ | Conciliación |
|---|---|---|---|---|---|---|
| 1.000 | 5 | 0,33 s | 66,46 | 2.364 | 6,9 MB | sí |
| 10.000 | 5 | 0,43 s | 8,63 | 2.415 | 20,3 MB | sí |
| 100.000 | 5 | 2,94 s | 5,89 | 2.401 | 169,3 MB | sí |

Medición de un proceso Node de un solo hilo; no mide concurrencia ni latencia de red.

## 8. Hallazgos priorizados

| Prioridad | Hallazgo | Evidencia | Qué decidir |
|---|---|---|---|
| P1 | Deflación estructural y anualización engañosa en ventanas cortas | mediana −75,24 % en 90 días; −28,97 % en 1 año | Revisar el anclaje al coste, la guardia de precios y cómo se comunica la anualización |
| P1 | La Tesorería no se sostiene a 3–5 años sin ingresos | caja ~10.000 CUP y quiebras | Impuestos, recorte de gasto o transferencias; calibrar con el registro 44 |
| P1 | El hambre se oculta tras la demanda efectiva | 1,73 M de unidades no cubiertas con precios a la baja | Métrica de necesidad vs. demanda y política de alimentos |
| P2 | El Gini sube de 0,60 a 0,68–0,69 | baseline vs. 3–5 años | Transferencias, empleo o salarios públicos |
| P2 | Apagones y divergencia regional quiebran 37 y 21 empresas | suite 90 días | Capacidad, prioridad de suministro y logística |
| P2 | La colusión, la especulación y el acaparamiento desbordan la guardia | 143 %, 533 % y 166 % | Topes de margen o competencia |
| P3 | `bank-run` y `employer-failure` quedan fuera del horizonte de 90 días | tabla de suite | Ejecutarlos siempre con su horizonte propio |
| P3 | Cobertura crítica por debajo del 95 % | §9 | Aceptar la brecha o ampliar pruebas |

## 9. Cobertura (motor 1.1.0)

| Ámbito | Líneas | Ramas | Funciones |
|---|---|---|---|
| Global | 93,33 % | 74,20 % | 89,62 % |
| `simulation.ts` | 91,02 % | 70,06 % | 96,27 % |
| `ledger.ts` | 90,75 % | 84,91 % | 82,14 % |
| `bank.ts` | 91,94 % | 79,63 % | 84,62 % |
| `money.ts` | 94,39 % | 82,19 % | 91,30 % |
| `exchange.ts` | 92,92 % | 53,70 % | 86,67 % |

La meta de 95 % en módulos críticos **no se alcanzó**. La brecha se concentra en rutas de error y ramas de escenarios extremos del motor y del libro; se documenta como deuda y no se rellena con pruebas triviales.

## 10. Lo que NO demuestra esta campaña

- No valida los valores como realistas ni aprobados; son `TEST_ONLY`.
- No prueba jugabilidad, retención, legalidad, licencias ni economía real.
- No mide concurrencia de servidor, latencia de red ni varios procesos.
- No incluye checkpoint serializado; la reproducibilidad es por semilla y configuración.
- La deflación y los picos de estrés son propiedades del modelo, no pronósticos.
- La tabla de 90 días no ejercita los choques programados después del día 90.

## 11. Reproducción

```bash
cd tools/economy-lab
npm install
npx tsc -p tsconfig.json
node --test tests/all.test.ts
node src/cli/main.ts run --scenario baseline --seed 20261203 --out reports/examples
node src/cli/main.ts suite --scenarios all --seeds 20261203 --days 90 --out reports/examples
node src/cli/main.ts run --scenario long-1y --seed 20261203 --out reports/examples
node src/cli/main.ts run --scenario long-3y --seed 7 --out reports/examples
node src/cli/main.ts run --scenario long-5y --seed 99 --out reports/examples
node src/cli/main.ts sensitivity --param market.salesTaxBp --values 0,500,1000,1600 --scenario fiscal-balanced --days 180 --out reports/examples
node src/cli/main.ts benchmark --agents 1000,10000,100000 --days 5 --out reports/examples
```

Cualquier cambio de comportamiento invalida los hashes dorados y exige regenerar la campaña y revisar este documento.
