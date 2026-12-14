# Economía, banco y monetización

Fuentes canónicas: `../04_ECONOMY_AND_STATE_AI.md`, `../15_CURRENCY_CUP_NEM_GAMBLING.md` (histórico parcial), `../25_ECONOMY_NEM_CUPR_EXCHANGE_AND_MARKETS.md`, `../31_ECONOMY_MARKETS_SUPPLY_CHAINS_AND_REMITTANCES_2026-12-02.md`, `37_NEMESIS_BANK_SAVINGS_AND_PLAYER_LOANS.md` y `41_MONETIZATION_AND_REVENUE_WITHOUT_PAY_TO_WIN.md`.

CUP libre es la moneda económica. NEM y CUP-R son circuitos premium separados. CUP-R no sustituye gastos necesarios en CUP ni libera CUP para competer. Némesis Bank es banco comercial; BCN autoridad monetaria; Tesorería entidad fiscal. Ningún saldo aparece sin asiento y contrapartida.

## Implementación del núcleo económico (rama `feature/economy-core`)

- `77_ECONOMY_AUDIT_AND_CURRENT_STATE.md` — auditoría con evidencia ejecutada.
- `78_ECONOMY_CORE_ARCHITECTURE_AND_LEDGER.md` — arquitectura, modelo de tres saldos, plan de cuentas, idempotencia.
- `79_CADECA_MARKETS_AND_TREASURY.md` — CADECA NEM→CUP-R, mercado estatal, Revolico, impuestos y ciclos del Estado.
- `80_ECONOMY_MODULE_CONTRACT_AND_INTEGRATION.md` — ficha de módulo (doc 45) con API, eventos y flujos.
- `81_ECONOMY_SIMULATION_RESULTS.md` — suite de misión: 14 escenarios × 12 meses × 2 semillas.
- `82_ECONOMY_ADMIN_AND_OBSERVABILITY_GUIDE.md` — guía de administración y diagnóstico.
- `83_ECONOMY_SECURITY_AND_TEST_REPORT.md` — resultados exactos de pruebas y seguridad.
- `84_ECONOMY_LIMITATIONS_AND_PENDING_DECISIONS.md` — limitaciones y decisiones pendientes.

Las especificaciones macroeconómicas del laboratorio y sus campañas siguen en
la rama `feature/economy-simulation-lab` (docs 54/55/56 de esa rama; ver
colisión de numeración en el doc 77 §4). El laboratorio mismo ya vive en
`tools/economy-lab` (v1.2.0) dentro de esta rama.

## Economía nacional viva (misión OMEGA ECONOMY)

- `85_LIVING_NATIONAL_ECONOMY_ARCHITECTURE.md` — arquitectura, persistencia,
  ciclos, API, seguridad y límites.
- `86_PRODUCTION_COMPANIES_EMPLOYMENT_AND_HOUSEHOLDS.md` — catálogo, recetas,
  producción, empresas, empleo, nómina y hogares.
- `87_LOGISTICS_PRICES_FOREIGN_TRADE_AND_INDICATORS.md` — proveedores,
  transporte, precios, comercio exterior, presupuesto e indicadores.
- `88_ECONOMY_WORLD_TEST_AND_BENCHMARK_REPORT.md` — 20/20 pruebas del
  laboratorio, 7/7 HTTP, 13/13 worker, 9/9 dominio, conciliación y benchmark.
- `89_ECONOMY_WORLD_LIMITATIONS_AND_PENDING_DECISIONS.md` — parámetros
  `TEST_ONLY`, deuda técnica y siguientes pasos.
- `90_OMEGA_ECONOMY_FINAL_INTEGRATION_REPORT.md` — informe final, evidencia y
  estado de integración del commit local.
- `91_OMEGA_II_HARDENING_AND_FUNCTIONAL_CLOSURE.md` — correcciones OMEGA II:
  orden de producción, límite de precio, reloj persistido, ciclos atrasados,
  concurrencia de nómina, cancelación de outbox, vacantes, precios y
  proveedores en el teléfono.

Inventario con reservas durables (`reserve`/`release`) que bloquean ventas,
producción y exportaciones sin alterar la cantidad física del lote.

Implementación: `packages/economy-world`, migración
`db/migrations/0030_economy_production.sql` (precedida por 0027–0029 de
metabolismo e instituciones), rutas
`services/api/src/economy-world.ts`, ciclos `services/worker/src/economy.ts` y
laboratorio `tools/economy-world/run.mjs`.
