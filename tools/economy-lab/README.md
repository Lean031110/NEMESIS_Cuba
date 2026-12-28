# Laboratorio de simulación económica — NÉMESIS CUBA

> **v1.2.0** — portado a la cadena viva del monorepo (rama `feature/economy-core`) y alineado con su lint/formato/typecheck. Añade la **suite de misión** (14 escenarios de la economía integral, ≥ 12 meses, varias semillas): `node src/cli/main.ts mission --seeds 20261203,7 --days 365 --out reports/mission`. Informes: `reports/mission/`.

Herramienta **local, experimental y determinista** para encontrar problemas económicos antes de que los sufran los jugadores. No es el backend del juego, no se despliega y **ningún valor que contiene está aprobado para producción**.

- Resultados y benchmark vigentes: [`docs/economy/81_ECONOMY_SIMULATION_RESULTS.md`](../../docs/economy/81_ECONOMY_SIMULATION_RESULTS.md) y [`docs/economy/88_ECONOMY_WORLD_TEST_AND_BENCHMARK_REPORT.md`](../../docs/economy/88_ECONOMY_WORLD_TEST_AND_BENCHMARK_REPORT.md).
- Los documentos históricos `54_ECONOMIC_SIMULATION_LAB.md` y `55_ECONOMIC_SCENARIO_RESULTS.md` solo existen en `docs/archive/branch-salvage/`; no son fuente normativa.
- Autorización y límites: `NC-074` y `NC-075` en [`docs/DECISION_LOG.md`](../../docs/DECISION_LOG.md)
- Registro de parámetros y gates: [`docs/status/44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md`](../../docs/status/44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md)

## Qué prueba

1. **Balance macroeconómico**: masa monetaria, precios, empleo, producción, Tesorería, banca y hogares durante 1, 3 y 5 años.
2. **Circuitos separados**: CUP libre, NEM (premium) y CUP-R (solo ocio). El laboratorio verifica que NEM/CUP-R no alteran el CUP de los hogares y que CUP-R no se convierte en CUP.
3. **Estrés**: 36 escenarios (apagones, escasez, colusión, acaparamiento, quiebras, pánico bancario, emisión excesiva, fuga CUP-R, multicuenta, etc.) con semillas fijas.
4. **Invariantes contables**: doble partida, débitos = créditos, monedas nunca mezcladas, sin inventario inexistente, sin remesa duplicada, sin intereses activados, conciliación por región y nivel.

## Requisitos

- Node.js 24 o superior (usa *type stripping* nativo, sin `ts-node`).
- Dependencias de desarrollo: `typescript` y `@types/node`.

```bash
cd tools/economy-lab
npm install
npx tsc -p tsconfig.json
node --test tests/all.test.ts
```

## Comandos

```bash
node src/cli/main.ts list
node src/cli/main.ts parameters

node src/cli/main.ts run --scenario baseline --seed 20261203 --days 365 --households 5000 --out reports/examples
node src/cli/main.ts suite --scenarios all --seeds 20261203,7,99 --days 365 --out reports/examples
node src/cli/main.ts sensitivity --param market.salesTaxBp --values 0,500,1000,1600 --scenario fiscal-balanced --days 180 --out reports/examples
node src/cli/main.ts benchmark --agents 1000,10000,100000 --days 5 --out reports/examples
node src/cli/main.ts method --out reports/examples
```

`run` escribe tres artefactos por ejecución: Markdown legible, CSV de la serie diaria y JSON con resumen, hallazgos y configuración. `suite` añade `comparison.md` y `suite-summary.json`.

Cobertura:

```bash
node --test --experimental-test-coverage --test-coverage-include='src/**/*.ts' tests/all.test.ts
```

## Estructura

```text
tools/economy-lab/
  src/config.ts              configuración TEST_ONLY y valores por defecto
  src/parameters/registry.ts enlace con el registro 44
  src/core/                  dinero entero, PRNG, libro, reloj, colas, estadística
  src/domain/                geografía, catálogo de cuentas, dotación inicial
  src/households/            agentes, consumo, empleo, ahorro, NEM/CUP-R
  src/businesses/            empresas, producción, precios, quiebras
  src/markets/               mercado regional, escasez, importación
  src/energy/                generación, demanda y cobertura eléctrica
  src/banking/               Némesis Bank: reservas, depósitos, préstamos
  src/treasury/              Tesorería: impuestos, salarios, compras, transferencias
  src/monetary/              remesas, CADECA y separación de circuitos
  src/engine/simulation.ts   motor diario, fases, conciliación y hallazgos
  src/scenarios/             36 escenarios, suite, sensibilidad y benchmark
  src/reporting/             JSON, CSV y Markdown
  src/cli/main.ts            interfaz de línea de comandos
  tests/                     unit, property, fuzz, integration, scenarios, regression, performance
  fixtures/test-only/        configuración experimental con procedencia
  reports/examples/          informes reproducibles de la campaña inicial
```

## Determinismo

- PRNG propio con semilla y flujos independientes por módulo. Sin `Math.random`, sin tiempo real, sin LLM.
- Orden de iteración estable; los agentes son arrays tipados, no objetos con orden dependiente del motor.
- Misma versión + configuración + semilla + orden ⇒ misma serie. La prueba de regresión fija `seriesHash`, M1 y CPI finales.
- Fechas y ciclos usan `America/Havana` mediante reglas explícitas, sin offsets fijos.

## Contabilidad

El libro es de doble partida y **fondos con saldos con signo**. Cada transacción referencia cuentas con moneda propia; el libro rechaza mezclar CUP, NEM y CUP-R. Las cuentas de emisión (`sys:cup:issued`, etc.) pueden ser negativas y representan el dinero emitido neto. Los hogares se contabilizan individualmente; la contabilidad agregada se lleva por región × nivel (free/premium) y se concilia cada tick contra los agentes.

Los préstamos se fondean con reservas existentes: el crédito **no crea CUP**. El ahorro se registra con cuatro asientos (efectivo, ahorro, reservas del banco y pasivo de depósitos). La caja de la Tesorería se deriva del libro, no de un contador paralelo.

## Límites conocidos

- Los valores son **TEST_ONLY**. El estado de los parámetros sigue siendo `PENDING_*`, `LOCKED` o `DISABLED`; el laboratorio no aprueba ninguno.
- No hay checkpoint/restauración serializada todavía; la repetición se garantiza con semilla + configuración. La creación de escenarios es determinista y repetible.
- La anualización de inflación en ventanas de estrés cortas es aritméticamente correcta pero muy sensible; los informes separan la inflación de arranque (primer 30 días) de la anualizada posterior.
- El benchmark mide un proceso Node de un solo hilo, no concurrencia de servidor.
- No sustituye pruebas de jugabilidad, economía real ni revisión legal.

## Añadir un escenario

1. Añade la definición en `src/scenarios/catalog.ts` con `id`, nombre, días, categoría y `overrides` explícitos.
2. Si el choque necesita un parámetro nuevo, añádelo a `ShocksConfig` o a la configuración correspondiente y regístralo en `fixtures/test-only/baseline.json` y en el registro 44.
3. Añade una prueba en `tests/scenarios/stress.test.ts` con la aserción económica esperada, no solo “no falla”.
4. Ejecuta `suite` y actualiza `docs/economy/81_ECONOMY_SIMULATION_RESULTS.md` o el informe de benchmark vigente si cambian las conclusiones.

## Evidencia de la campaña inicial

| Comprobación | Resultado |
|---|---|
| `npx tsc -p tsconfig.json` | sin errores |
| `node --test tests/all.test.ts` | 45 PASS, 0 FAIL |
| Cobertura de líneas | 93,48 % global; motor 90,33 %; libro 90,15 % |
| Suite de 36 escenarios × 1 semilla × 90 días | 36/36 con contabilidad cuadrada |
| Horizontes completos (300 hogares) | 1 año sin hallazgos críticos; 3 y 5 años con brecha de Tesorería y quiebras |
| Benchmark | 100 000 agentes × 5 días: 2,26 s, 2 469 entradas de libro, conciliación correcta |
