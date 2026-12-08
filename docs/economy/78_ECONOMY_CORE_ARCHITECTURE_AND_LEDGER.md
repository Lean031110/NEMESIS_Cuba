# 78 — Arquitectura del núcleo económico, modelo monetario y contabilidad

**Estado:** IMPLEMENTED + VERIFIED (laboratorio `tools/economy-core`, 46/46).
**Implementa:** docs 25 (tres saldos), 30 §3 (impuesto de transmisión), 56 §10
(instituciones), plan B del PHASE2_IDENTITY_AND_LEDGER_PLAN.
**Código:** `db/migrations/0005_economy_core.sql`, `packages/economy`,
`packages/economy-store`, `services/api/src/economy.ts`.

## 1. Principios

1. **El ledger es la única autoridad de saldos** (doc 45 §7). Ningún módulo
   escribe balances: pide un asiento con motivo y cuentas esperadas.
2. **Doble partida con importes con signo**: la suma de las líneas de un diario
   es 0 por divisa. Los saldos son proyección; la autoridad son los asientos.
   La vista `economy_ledger_reconciliation` comprueba la igualdad (0 filas con
   deriva = libro cuadrado).
3. **Nada se crea ni se destruye sin asiento**: la suma de TODOS los saldos de
   una divisa es 0. La masa monetaria en circulación es el negativo de las
   cuentas de emisión (igual que M1 del laboratorio macroeconómico).
4. **Enteros siempre**: unidades menores (`*_minor`), jamás coma flotante.
5. **El cliente nunca decide economía**: envía cantidades e identificadores;
   precios, impuestos, comisiones y saldos los calcula el servidor.

## 2. Modelo monetario (tres saldos, doc 25)

| Divisa | Libro | Emisión | Uso | P2P |
|---|---|---|---|---|
| CUP | `BANK_CUP` (Némesis Bank) + `TREASURY_CUP` + `BCN_CUP_CLEARING` | `SYSTEM_CUP_ISSUER` (BCN) | economía general: transferencias, mercado estatal, Revolico, vivienda | limitado (SOCIAL-001) |
| NEM | `BCN_NEM` | `SYSTEM_NEM_ISSUER` (BCN) | catálogo premium y conversión CADECA | prohibido |
| CUP-R | `TREASURY_CUPR` | `SYSTEM_CUPR_ISSUER` (Tesorería) | catálogo restringido cosmético (doc 41 §12) | prohibido |

No existe ruta NEM→CUP, CUP-R→CUP ni CUP-R→NEM: ni en la API, ni en los tipos
del dominio, ni en el laboratorio (el intento es un caso de prueba que falla).

## 3. Instituciones y libros

`economy_institution` (BCN, NEMESIS_BANK, TREASURY; `territory_code='national'`
hoy, preparado para la segregación provincial del PR #8) → `economy_ledger_book`
(un libro por institución y divisa) → `economy_account`. Cuentas de sistema:

| Código | Libro | Papel | ¿Negativo? |
|---|---|---|---|
| `SYSTEM_CUP_ISSUER` | BCN_CUP_CLEARING | contrapartida de la emisión de CUP | sí (absorbe M1) |
| `SYSTEM_NEM_ISSUER` | BCN_NEM | contrapartida de NEM | sí |
| `SYSTEM_CUPR_ISSUER` | TREASURY_CUPR | contrapartida de CUP-R | sí |
| `TREASURY_MAIN` | TREASURY_CUP | caja fiscal (nómina, compras, subsidios) | no |
| `TREASURY_TAXES_INCOME` | TREASURY_CUP | recauda de impuestos y comisiones | no |
| `STATE_MARKET_MAIN` | BANK_CUP | caja del mercado estatal y comisiones Revolico | no |
| `EXTERNAL_SECTOR` | BCN_CUP_CLEARING | contrapartida de importaciones: el CUP pagado por reposición sale de circulación (sumidero real frente a las becas) | sí |

Carteras de personaje: `WALLET_CUP` (BANK_CUP), `WALLET_NEM` (BCN_NEM),
`WALLET_CUPR` (TREASURY_CUPR); únicas por `(world, book, owner, divisa)` e
inventarios por producto en `economy_inventory`.

## 4. Diarios y asientos

- `economy_journal`: operación tipada, regla aplicada (`rule_set`), actor,
  `idempotency_key` única por mundo.
- `economy_posting`: líneas con importe con signo, una divisa por diario, FK
  compuesta que impide mezclar libros.
- **Trigger diferido `economy_posting_balanced`**: al COMMIT comprueba que el
  diario suma 0 por divisa. Un diario a medias no puede confirmarse.
- Aplicación de saldos: `UPDATE ... balance_minor = balance_minor + delta
  WHERE allow_negative OR balance_minor + delta >= 0`, tras bloquear las
  cuentas en orden estable (`SELECT ... FOR UPDATE` por id).

## 5. Idempotencia y concurrencia

- `economy_operation` `(world, actor, key)`: misma clave + mismo contenido →
  recibo original con `replayed: true`; misma clave + otro contenido → 409.
  La huella incluye un formato versionado para poder evolucionar el contrato.
- **Advisory locks por actor** (`pg_advisory_xact_lock(hashtextextended(...))`)
  adquiridos en orden lexicográfico ANTES del chequeo de idempotencia: dos
  peticiones simultáneas del mismo personaje se serializan y la segunda
  reproduce el recibo; dos operaciones cruzadas (A→B y B→A) no pueden
  interbloquearse.
- Verificado con carreras reales: 20 transferencias paralelas con saldo para
  10 → exactamente 10 se aplican, el saldo nunca es negativo y el libro
  cuadra; 8 peticiones paralelas con la misma clave → un solo diario.

## 6. Reglas versionadas (doc 44 §3)

`economy_rule_set` persiste `economy-v0` con estado **TEST_ONLY**. Cada diario
registra la regla que aplicó. Cambiar una tasa exige: nueva versión, fecha
efectiva y ninguna retroactividad. Los valores v0 (tasa CADECA 120,00 CUP-R/NEM,
spread 300 bp, impuesto estatal 500 bp, impuesto inmobiliario 400 bp, comisión
Revolico 300 bp, beca 50,00 CUP única) son arranque para balance, no parámetros
aprobados.

## 7. Ciclo de vida del dinero en el mundo

Faucets (crean CUP en circulación, todos con diario e `issuance` de
contrapartida): emisión inicial de Tesorería y flotante del mercado (una vez
por mundo), beca única de bienvenida por personaje, ajustes administrativos
auditados.

Sumideros (retiran CUP): impuestos (estatal de ventas, transmisión
inmobiliaria) hacia la Tesorería, comisión de Revolico al mercado estatal,
compras exteriores de reposición hacia `EXTERNAL_SECTOR`, y futuras tarifas
cuando se aprueben (ECON-005).

La masa monetaria es observable en todo momento:
`SELECT -sum(balance_minor) FROM economy_account WHERE kind='issuance'` y el
endpoint de administración la expone por divisa.
