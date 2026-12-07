# 82 — Guía de administración y diagnóstico de la economía

**Estado:** IMPLEMENTED + VERIFIED (endpoints en `services/api/src/economy.ts`,
queries en `EconomyStore`).
**Audiencia:** administración del juego con token del proveedor admin
(`EconomyAdminResolver`; en producción `DenyAllAdminResolver` hasta que exista
RBAC real — deny-by-default, doc 45 §6).

## 1. Consulta de estado

`GET /worlds/:w/economy/admin/overview` devuelve en una respuesta:

- **moneySupply** por divisa (CUP/NEM/CUP-R): masa en circulación (negativo de
  las cuentas de emisión).
- **treasury**: caja (`TREASURY_MAIN`) y recauda acumulada
  (`TREASURY_TAXES_INCOME`).
- **stateMarket**: número de productos y unidades de stock.
- **revolico**: anuncios activos.
- **cadeca**: versión de tasa activa y conversiones totales.
- **journals**: total de diarios y **cuentas con deriva** (debe ser 0;
  cualquier valor distinto activa investigación inmediata).
- **suspicious**: últimos 20 diarios con importes ≥ 100 000,00 CUP, con
  operación y fecha, para revisión antifraude.

## 2. Reconstruir una operación

`GET /worlds/:w/economy/admin/journals/:id` devuelve el diario completo:
operación, regla aplicada, actor, memo y cada línea con libro, cuenta,
titular, divisa e importe. La suma de importes es 0: la traza cuadra por
construcción. Para encontrar el diario de una operación de jugador, la
columna `economy_operation.result` guarda el recibo con `journalId`.

Consultas SQL de diagnóstico habituales:

```sql
-- ¿Está el libro cuadrado? (0 filas = sano)
SELECT * FROM economy_ledger_reconciliation WHERE drift_minor <> 0;

-- Masa monetaria por divisa
SELECT currency, -sum(balance_minor) FROM economy_account
WHERE kind = 'issuance' GROUP BY currency;

-- ¿Alguna cartera negativa? (imposible por CHECK; verificar igualmente)
SELECT * FROM economy_account WHERE balance_minor < 0 AND NOT allow_negative;

-- Operaciones de un personaje hoy
SELECT operation, created_at FROM economy_journal
WHERE world_id = $1 AND actor_id = $2
  AND created_at >= date_trunc('day', now() AT TIME ZONE 'utc');

-- Series de precios observadas (índice de precios)
SELECT channel, product_id, avg_price_minor, units
FROM economy_market_observation WHERE world_id = $1 ORDER BY recorded_at DESC;
```

## 3. Ajustes administrativos

`POST /worlds/:w/economy/admin/adjustments` con
`{targetCharacterId, currency, deltaMinor≠0, reason≥8, category≥3}` y
`Idempotency-Key`. Reglas:

1. **No existe edición directa de saldos**: un ajuste es un diario contra la
   cuenta de emisión de la divisa, con actor admin, categoría y motivo
   obligatorios, registrado en `economy_admin_adjustment`.
2. La repetición con la misma clave devuelve el recibo (nunca duplica).
3. `deltaMinor` negativo retira; positivo inyecta. Todo queda auditado con
   identidad, motivo, fecha y diario reconstruible.

## 4. Qué NO puede hacer la administración

- Editar `balance_minor` a mano (no hay endpoint; el CHECK y la vista de
  conciliación lo detectarían).
- Cambiar precios, tasas o impuestos sin versión nueva de regla
  (`economy_rule_set` es append-only por versión).
- Mover la tasa CADECA fuera de banda (el aplicador la rechaza).
- Ajustar sin motivo: el endpoint lo exige.

## 5. Interpretación de indicadores

| Indicador | Dónde | Lectura sana inicial (TEST_ONLY) |
|---|---|---|
| Deriva contable | `journals.driftAccounts` | 0 siempre |
| Masa CUP | `moneySupply.CUP` | crece solo por beca/ajustes autorizados |
| Caja fiscal | `treasury.cashMinor` | > 0; meses de caja en `economy_treasury_period` |
| Conversión premium | `cadeca.conversionsTotal` | acotada por tope diario × jugadores |
| Anuncios activos | `revolico.activeListings` | acotado por límite por vendedor |
| Operaciones grandes | `suspicious` | revisar categoría/motivo del diario asociado |
