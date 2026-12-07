# 79 — CADECA, mercados, impuestos y ciclos del Estado

**Estado:** IMPLEMENTED + VERIFIED.
**Implementa:** docs 25 §3/§6/§7, 30 §3, 31, 56 §8.1/§8.2.
**Código:** `packages/economy/src/{cadeca,stateMarket,revolico,taxes}.ts`, ciclos en
`services/worker/src/economy.ts` y `EconomyStore.apply*`.

## 1. CADECA (NEM→CUP-R)

**Ruta única.** No existe conversión inversa ni hacia CUP. La cita es
bruto = NEM × tasa − spread publicado; el spread no se emite (queda retenido
por la Tesorería como emisor de CUP-R), así que una conversión nunca puede
financiar la siguiente: el arbitraje pierde por diseño el spread completo.

| Regla | Valor v0 (TEST_ONLY) | Mecanismo |
|---|---|---|
| Tasa | 120,00 CUP-R por NEM | fila `economy_cadeca_rate` versionada; una sola `active` por mundo |
| Spread | 300 bp | publicado en la cita; el neto es el 97 % |
| Banda de variación | 500 bp entre revisiones | `assertRateWithinBand` rechaza saltos mayores |
| Mín/máx por operación | 1 / 100 NEM | `cadeca_amount_out_of_range` |
| Tope diario | 200 NEM por personaje | suma de conversiones del día UTC |
| Vigencia de cita | 60 s | `cadeca_rate_expired` |

Contabilidad: libro NEM (cartera −NEM, emisión +NEM) y libro CUP-R (emisión
−neto, cartera +neto) en la misma transacción con dos diarios. Ninguna cuenta
CUP participa. Los intentos prohibidos (`cupr-leak` en el laboratorio
macro, y pruebas de exploit en `tools/economy-core`) quedan bloqueados.

**Tasa automática/manual:** el ciclo `economy.cadeca.rate-review` (worker)
propone una deriva determinista dentro de banda; el aplicador valida la banda
contra la tasa vigente y versiona. La revisión manual de dos aprobadores
(doc 25 §3) queda PENDING (doc 84).

## 2. Mercado estatal

Precios administrados por catálogo versionado, existencias reales y acopio
presupuestado:

- Compra: `plan = precio×unidades + impuesto(salesTaxBp)`, pago contra la
  cartera CUP; `STATE_MARKET_MAIN` recibe el bruto, `TREASURY_TAXES_INCOME`
  el impuesto; el stock baja y el inventario del comprador sube.
- Límites: máximo por comprador, stock real (`stock_exceeded`), producto
  activo, fondos.
- Reposición: `planRestock` nunca supera `restock_units` ni el nivel de
  referencia del catálogo (no es un grifo), y la Tesorería paga el coste al
  `EXTERNAL_SECTOR` (sumidero).

## 3. Revolico (P2P con escrow)

- **Publicar** exige existencias reales: las unidades pasan del inventario del
  vendedor al escrow del anuncio (`owner_kind='listing'`); se validan la
  banda de precio (25 %–400 % del precio de referencia del catálogo:
  impide mover valor entre cuentas propias a precio simbólico y las tarifas
  absurdas) y el máximo de anuncios activos por vendedor.
- **Comprar** (parcial permitido): el comprador paga el bruto; el vendedor
  recibe bruto menos comisión (300 bp) que va al mercado estatal. El escrow
  se entrega al comprador. La última unidad solo se vende a un comprador
  (bloqueo de fila + revalidación: verificado con carrera real).
- **Cancelar** devuelve el escrow y cierra el anuncio sin movimiento de
  dinero (no hubo pago). Un anuncio cerrado exige `closed_at`.

## 4. Impuestos (todos TEST_ONLY v0, registrados en doc 44)

| Impuesto | Base | Tasa v0 | Quién paga | Quién recibe | Momento | Excepciones |
|---|---|---|---|---|---|---|
| Ventas del mercado estatal | bruto de la compra | 500 bp | comprador | Tesorería | al confirmar la compra | ninguno (cupo cero es decisión pendiente) |
| Transmisión inmobiliaria (ECON-004) | precio pactado | 400 bp | comprador (por defecto, doc 30 §3) | Tesorería | escrow atómico del cierre | venta fallida/cancelada no recauda; auto-compra rechazada |
| Comisión Revolico | bruto de la venta | 300 bp | vendedor (se descuenta del neto) | mercado estatal | al liquidar la compra | sin comisión si no hay venta |

Cada impuesto viaja como línea propia del diario con `memo` identificable, por
lo que el cierre de período puede agregar la recauda exacta. El abuso posible
(evasión entre cuentas) se mitiga con la banda de precio y el tope de
transferencias P2P (SOCIAL-001).

## 5. Tesorería y períodos

`TREASURY_MAIN` (caja) y `TREASURY_TAXES_INCOME` (recauda) separadas. El ciclo
`economy.treasury.period` agrega por mes UTC la recauda y el gasto de
reposición en `economy_treasury_period` con invariantes
(`closing = opening + revenue − spending`). No hay emisión automática para
tapar déficit: si la caja no llega, la operación de gasto se rechaza (igual
que el laboratorio registra impagos). El modelo de deuda explícito queda
PENDING por decisión del propietario (doc 56 §10 lo permite solo registrado y
limitado; no se introduce deuda innecesaria).

## 6. Ciclos del worker (arquitectura decisión/aplicación)

1. El **motor determinista** ejecuta los handlers
   `economy.state-market.restock`, `economy.cadeca.rate-review` y
   `economy.treasury.period` (programados con `scheduleJob` del runtime,
   deduplicados por ventana) y emite evento versionado + outbox con la
   decisión (intensidad, deriva) del RNG del mundo.
2. El **consumidor de outbox** aplica en el ledger con clave idempotente
   derivada de la del mensaje: un reintento del transporte nunca duplica
   efectos. Hoy publica además a JSONL; un broker real sustituye el
   transporte sin tocar el motor.

Este reparto mantiene el runtime determinista (sin SQL) y el ledger como
única autoridad de saldos: no hay una segunda economía.
