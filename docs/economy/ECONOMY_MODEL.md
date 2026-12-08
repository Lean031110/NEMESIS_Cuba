# Modelo económico

**Regla vigente:** `economy-v0`, estado **TEST_ONLY**.
**Fuente de parámetros:** `packages/economy/src/ruleSet.ts` y documentos 25/31/44.
**Advertencia:** los valores de `economy-v0` alimentan pruebas, laboratorio y
simulación. No son parámetros aprobados para producción. Una regla `APPROVED`
debe crear una versión nueva con su propia revisión y checksum.

## 1. Monedas

| Moneda | Papel | Ruta |
|---|---|---|
| CUP | moneda principal del juego | mercado, salarios, impuestos, precios |
| NEM | moneda premium | CADECA NEM→CUP-R; nunca obligatoria para progresar |
| CUP-R | CUP de convertibilidad controlada | emitido por CADECA con spread y banda |

CADECA es **unidireccional** en la regla vigente: NEM → CUP-R. No existe ruta
CUP→NEM ni NEM→CUP directa. Las rutas inversas se rechazan con
`cadeca_no_reverse_path`.

## 2. Anti pay-to-win

- NEM no desbloquea progreso obligatorio.
- El tipo de cambio tiene banda, spread y tope diario por personaje.
- Cada conversión guarda la tasa aplicada; un cambio futuro no reescribe el
  histórico.
- La pasarela de pago real no existe; cualquier adaptador futuro debe quedar
  desactivado hasta tener credenciales, autorización y pruebas.

## 3. Mercado estatal

- Catálogo con precio, stock, máximo por comprador y unidades de reposición.
- Compra: el comprador paga el bruto; se aplica impuesto de venta; el stock se
  descuenta de forma atómica.
- Reposición: consume presupuesto de la Tesorería y acredita al sector externo.
  La intensidad del ciclo (0–10 000 bp) se aplica al déficit, limitada por
  `restockUnits`, stock de referencia y presupuesto real.

## 4. Revolico

- Mercado informal entre jugadores con escrow de existencias.
- Precio dentro de una banda alrededor de la referencia; evita fraude entre
  cuentas propias y especulación extrema.
- Comisión para la plataforma/Tesorería; el vendedor recibe el neto.
- Cancelación y compra son idempotentes.

## 5. Tesorería y período fiscal

- `TREASURY_MAIN` recibe impuestos y paga reposición/gasto público.
- `applyTreasuryPeriod` cierra un período una sola vez por clave.
- El período se calcula con el **calendario del mundo** (epoch + tick ×
  duración), no con el reloj UTC del host. Mismo tick y misma regla producen el
  mismo período.

## 6. Ciclos del worker

| Ciclo | Período (ticks) | Acción |
|---|---|---|
| Reposición | 1 440 | repone stock con intensidad determinista |
| Revisión CADECA | 10 080 | ajusta la tasa según presión de precios observada, dentro de banda |
| Cierre fiscal | 43 200 | agrega recaudación y gasto del período |

`scheduleEconomyCycleJobs` programa la ventana actual y la siguiente. Los
trabajos viven en PostgreSQL: una caída del worker no pierde el ciclo. La clave
de deduplicación impide duplicados.

## 7. Invariantes

1. La suma de saldos de una moneda es cero (la emisión absorbe el signo).
2. Ningún diario mezcla monedas.
3. Ninguna cuenta no-emisora queda negativa.
4. Un reintento no duplica dinero, stock ni asientos.
5. Una conversión usa exactamente la tasa vigente al ejecutarse.
6. El stock no se repone por encima del stock de referencia.
7. La Tesorería no gasta por encima de su saldo disponible.
8. Los precios y tasas son enteros; no hay punto flotante.

## 8. Simulación

Los escenarios económicos viven en `tools/economy-lab` y en el laboratorio
`tools/economy-core`. Los resultados históricos se conservan en
`docs/economy/81_ECONOMY_SIMULATION_RESULTS.md` y
`docs/economy/77_ECONOMY_AUDIT_AND_CURRENT_STATE.md`. No se elimina un escenario
negativo para obtener un resultado verde.

Escenarios requeridos y estado:

| Escenario | Estado |
|---|---|
| normal | cubierto por laboratorio |
| inflación | cubierto por escenarios de simulación |
| escasez | cubierto por reposición/stock |
| baja actividad | pendiente de escenario dedicado |
| crecimiento acelerado | pendiente de escenario dedicado |
| déficit fiscal | cubierto por cierre de tesorería |
| quiebra empresarial | no implementado (no hay servicio de empresas) |
| cambio de tipo de cambio | cubierto por CADECA y banda |
| grandes transferencias | cubierto por límites y auditoría |
| manipulación económica | cubierto por pruebas de seguridad/ledger |

## 9. Política de activación

`resolveEconomyRuleSet` aplica:

- `development` y `test`: acepta TEST_ONLY.
- `staging`: solo con `ECONOMY_RULE_SET_ALLOW_TEST_ONLY=true`.
- `production`: solo `APPROVED`; la bandera está prohibida.

El checksum canónico de la regla se guarda en `economy_world_bootstrap`; API y
worker deben ejecutar exactamente la misma versión.
