# Contabilidad y libro mayor

**Implementación:** `packages/economy` (reglas puras) + `packages/economy-store`
(PostgreSQL) + migraciones `0006_ledger_integrity.sql` y `0009_missions_core.sql`.
**Estado:** verificado con 17 pruebas de ledger y 46 de economía contra
PostgreSQL 17.12 real.

## 1. Principios

1. **Doble partida:** todo diario tiene al menos dos líneas y suma exactamente
   cero por moneda.
2. **Inmutabilidad:** asientos y diarios confirmados no se actualizan ni se
   borran. Un error se corrige con un diario compensatorio nuevo.
3. **Atomicidad:** el diario, sus líneas, los saldos y la respuesta idempotente
   se confirman o se revierten juntos.
4. **Idempotencia:** `(world_id, actor_id, idempotency_key)` identifica una
   operación. Un reintento devuelve la respuesta guardada; un payload distinto
   con la misma clave se rechaza.
5. **Trazabilidad:** cada asiento referencia su diario, cuenta, moneda y la regla
   económica aplicada.
6. **Sin punto flotante:** importes enteros en unidades menores y aritmética
   `BigInt` para puntos básicos (`mulBp`, `ratioBp`).

## 2. Cuentas

Tipos:

- `asset`, `liability`, `equity`, `income`, `expense`, `issuance`.
- Las cuentas de emisión (`SYSTEM_*_ISSUER`) admiten saldo negativo; representa
  la masa monetaria emitida.
- Las carteras de personaje no admiten saldo negativo salvo la cuenta de
  emisión correspondiente.

Metadatos inmutables: mundo, libro, código, tipo, propietario, moneda y
`allow_negative`. Solo cambian `balance_minor`, `version` y `updated_at` como
proyección.

## 3. Flujo de confirmación

```text
BEGIN
  lock de cuentas en orden estable
  validar regla pura (validateJournal)
  INSERT economy_journal
  INSERT economy_posting (líneas)
  UPDATE economy_account (delta y guarda de no negativo)
  INSERT economy_operation (respuesta idempotente)
COMMIT
  triggers diferidos:
    - diario >= 2 líneas y una moneda
    - suma por moneda = 0
    - saldo de cada cuenta = suma de sus asientos
    - sellado del diario
```

Si cualquier comprobación falla, el `COMMIT` se rechaza y no queda ningún
efecto. El cliente recibe un código estable; el detalle interno queda en logs.

## 4. Reversiones

No se edita ni se borra un asiento. Se crea un diario nuevo con las líneas
invertidas y una referencia en el memo. El diario original permanece visible
para auditoría.

## 5. Bootstrap

`EconomyStore.bootstrap(worldId)`:

1. toma `pg_advisory_xact_lock` por mundo;
2. si existe `economy_world_bootstrap`, compara regla, versión y checksum y
   verifica que instituciones, libros, cuentas y tasa existan;
3. si no existe, crea instituciones, libros, cuentas, tasa y dos diarios de
   emisión inicial;
4. inserta la marca en la misma transacción.

Una marca sin datos produce `bootstrap_corrupt`; una regla distinta produce
`rule_set_mismatch`. Las lecturas no crean la marca: devuelven
`world_not_bootstrapped` (503).

## 6. Monedas y compensación

- Cada diario usa **una sola moneda**. No se suman CUP, NEM y CUP-R.
- CADECA usa libros separados: NEM sale del libro NEM y CUP-R entra desde la
  Tesorería. La tasa aplicada se guarda en `economy_cadeca_conversion`.
- Un cambio posterior de tasa no altera conversiones históricas.
- Las cuentas de compensación (`SYSTEM_*_ISSUER`, `EXTERNAL_SECTOR`) absorben la
  contrapartida; nunca se crea dinero sin una línea de emisión.

## 7. Recompensas de misión

`EconomyStore.grantReward` registra `economy.reward` con contrapartida en
`SYSTEM_CUP_ISSUER` y clave de idempotencia
`mission:<world>:<character>:<mission>`. Es una faucet explícita: aumenta la masa
monetaria y siempre queda en el libro. La recompensa se congela en el reclamo.

## 8. Códigos de error relevantes

| Código | Significado |
|---|---|
| `journal_empty` | diario sin líneas |
| `journal_not_balanced` | suma distinta de cero |
| `journal_mixed_currency` | más de una moneda |
| `insufficient_funds` | saldo insuficiente |
| `idempotency_conflict` | misma clave con payload distinto |
| `world_not_bootstrapped` | lectura antes del bootstrap |
| `bootstrap_corrupt` | marca sin datos completos |
| `rule_set_mismatch` | regla o checksum distinto |
| `cadeca_rate_expired` | cotización fuera de TTL |
| `cadeca_daily_cap_exceeded` | tope diario de NEM |

## 9. Pruebas

`tools/ledger-hardening/run.mjs` verifica:

- diario vacío, de una línea, desbalanceado y con monedas mezcladas;
- inmutabilidad de asientos, diarios y cuentas;
- saldo manipulado directamente;
- diario compensatorio;
- conservación global;
- idempotencia por actor;
- bootstrap concurrente, corrupto y repetido.

```bash
npm run test:ledger
npm run test:economy-core
```


## 10. Aplicación de políticas dentro de la transacción (0013)

Las operaciones económicas sensibles (`economy.transfer`,
`economy.state_market.buy`, `economy.cadeca.convert` y
`economy.revolico.buy`) consultan las políticas activas del ámbito
correspondiente **antes** de escribir el diario. Si una política devuelve
`deny`, la transacción se revierte con `policy_denied` (HTTP 403) y no se
modifica ningún saldo.

Cada decisión coincidente se registra en `game_policy_decision` con política,
versión, ámbito, contexto, actor, operación, correlación y tick. Las decisiones
`allow` se guardan en la misma transacción que la operación; las decisiones
`deny` se guardan en una transacción independiente para que la traza sobreviva
al rollback. Las políticas pueden declarar `effective_to`; una política expirada
no se evalúa y una modificación posterior del tipo de cambio no altera los
asientos históricos.
