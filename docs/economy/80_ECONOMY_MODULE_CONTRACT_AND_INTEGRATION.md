# 80 — Contrato del módulo de economía e integración

**Estado:** IMPLEMENTED + VERIFIED (laboratorios p2/economy-core contra la app real).
**Formato:** ficha del doc 45.

## A. Identificación

- **ID:** `economy` · **Versión:** 0.1.0 · **Estado:** IMPLEMENTED (primer tramo jugable).
- **Criticidad:** alta (dinero e inventario).
- **Propósito:** autoridad única de saldos, pagos, mercados administrados e
  informales, conversión premium e impuestos del mundo.
- **No-alcance (sigue SPECIFIED):** economía nacional NPC completa (doc 56),
  banca de préstamos a jugadores (doc 37, BANK-002 PENDING), remesas
  (REM-003 PENDING), viviendas con módulo propio (aquí solo la liquidación
  contable), separación provincial de libros (PR #8).

## B. Datos que posee

Tablas `economy_*` (instituciones, libros, cuentas, diarios, asientos,
operaciones idempotentes, reglas, tasas CADECA, productos estatales, compras
estatales, inventarios, anuncios Revolico, transmisiones de vivienda, ajustes
administrativos, períodos fiscales, observaciones de mercado) y la vista
`economy_ledger_reconciliation`. Clasificación: **financiero**. Ningún otro
módulo escribe estas tablas.

## C. API pública (13 endpoints, todos con autenticación de sesión)

| Método | Ruta | Efecto |
|---|---|---|
| GET | `/worlds/:w/economy/me` | carteras CUP/NEM/CUP-R del personaje (crea carteras + beca la primera vez) |
| POST | `/worlds/:w/economy/transfers` | transferencia P2P de CUP (límites SOCIAL-001) |
| GET | `/worlds/:w/economy/cadeca/rate` | tasa activa |
| POST | `/worlds/:w/economy/cadeca/quotes` | cotización con TTL (sin efecto) |
| POST | `/worlds/:w/economy/cadeca/conversions` | NEM→CUP-R (dos diarios, sin tocar CUP) |
| GET | `/worlds/:w/economy/state-market/products` | catálogo administrado con stock |
| POST | `/worlds/:w/economy/state-market/purchases` | compra estatal con impuesto |
| GET | `/worlds/:w/economy/revolico/listings` | anuncios activos (filtro por producto) |
| POST | `/worlds/:w/economy/revolico/listings` | publicar con escrow de existencias |
| POST | `/worlds/:w/economy/revolico/listings/:id/purchases` | compra (parcial permitida) con comisión |
| POST | `/worlds/:w/economy/revolico/listings/:id/cancellation` | cancelar y devolver escrow |
| POST | `/worlds/:w/economy/housing/transfers` | escrow de compraventa + impuesto exactamente una vez |
| POST/GET | `/worlds/:w/economy/admin/*` | overview, traza de diario y ajustes (proveedor admin propio, deny-by-default) |

**Contrato de comando (todo mutador):** `Idempotency-Key` obligatoria
(8-128, `[A-Za-z0-9._:-]`); respuesta `accepted` con recibo o error tipado
(`{error: código}` con códigos estables); repetir la misma clave con el mismo
contenido devuelve el recibo con `replayed: true` y con otro contenido → 409.
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6ca37ab1e23e108479672865d3d26f3d1d437f1a832c467e37305fecd8e305ec -->

El cliente envía cantidades; nunca precios, impuestos ni saldos.

En CADECA, `quotes` devuelve también `quoteId`. El teléfono conserva ese identificador y la misma clave de idempotencia al reintentar `conversions` con `{nem, quoteId}`. El servidor recupera primero el recibo aunque la cotización haya vencido. Para una operación nueva recalcula los términos bajo bloqueo de la tasa: si han cambiado o ha pasado el vencimiento, responde 422 `cadeca_rate_expired` sin débito. Se debe volver a cotizar y confirmar. El identificador vincula la confirmación; no autoriza pagos ni sustituye los controles de cuenta. Por compatibilidad, `{nem}` sin identificador conserva la conversión directa a la tasa vigente.

<!-- /coderabbit-ai-generated:v1 -->

## D. Eventos y outbox

Eventos versionados del mundo: `economy.state_market.restock_decided`,
`economy.cadeca.rate_reviewed`, `economy.treasury.period_closed` (v1).
Outbox: `economy.state-market.restock`, `economy.cadeca.rate-review`,
`economy.treasury.period`. El consumidor aplica con idempotencia y publica al
transporte (JSONL hoy).

## E. Servicios para otros módulos

`EconomyService` (en `@nemesis/economy-store`) es la única vía de operaciones
monetarias para el resto del juego: misiones (recompensas), empleos (nómina),
transporte (tarifas), eventos y administración deben llamar a sus comandos —
jamás escribir saldos. Integraciones planeadas y su punto de enlace:

| Módulo | Integración prevista |
|---|---|
| Identidad/sesiones | YA integrado: el `playerId` sale del principal de sesión; sin sesión → 401 |
| Inventario de objetos | `economy_inventory` por producto; los ítems concretos deberán mapear a estos product_ids o subscribirse a eventos |
| Misiones/eventos (EVENT-001) | `adminAdjust`/servicio interno con categoría y motivo por recompensa, presupuestado |
| Vivienda | la liquidación ya existe; el módulo de propiedades llamará `housingTransfer` en el cierre |
| Transporte | el gasto de combustible se liquidará contra la cartera CUP vía `EconomyService` |
| Notificaciones | consumir outbox `economy.*` |

No hay dependencias circulares: economía depende de `@nemesis/domain` y
`pg`; runtime y auth permanecen agnósticos.

## F. Flujos completos (ejemplo canónico: compra en Revolico)

1. `POST /economy/revolico/listings/:id/purchases` con `Idempotency-Key`.
2. Rutas: valida mundo (404), sesión (401/403), clave (400), cuerpo (400).
3. Store: BEGIN → advisory locks (comprador, vendedor) → chequeo de
   idempotencia (replay o 409) → ensure carteras → `SELECT FOR UPDATE` del
   anuncio + revalidación de estado y unidades → diario (comprador −bruto,
   vendedor +neto, mercado +comisión) con validación pura → saldos guardados
   → escrow → inventario → observación de precio → `economy_operation` → COMMIT.
4. Respuesta: recibo con importes y saldo; cualquier fallo revierte TODO.

## G. Errores estables y códigos HTTP

`EconomyError` con códigos del doc (`insufficient_funds` 422,
`idempotency_conflict` 409, `cadeca_no_reverse_path` 422,
`listing_price_out_of_band` 422, `stock_exceeded` 422, `inventory_insufficient`
422, etc.); 500 solo para errores no de dominio (con id de petición, sin detalle).

## H. Pruebas y evidencia

28 pruebas de reglas puras (unitarias+propiedades), 42 de integración contra
PostgreSQL 17 real (`tools/economy-core`, incluidos concurrencia, doble gasto,
reinicio y exploits), regresión P1 19/19, P2 18/18, auth 16/16. Detalle exacto
en el doc 83.
