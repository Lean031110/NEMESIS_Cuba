# 61 — Revisión del plan de Fase 2: identidad y ledger

**Objeto revisado:** `docs/planning/PHASE2_IDENTITY_AND_LEDGER_PLAN.md` (diseño, no aprobado).
**Estado:** revisión documental. No implementa tablas ni endpoints productivos.
**Fecha:** 2026-12-05.

---

## Resumen de veredicto

El plan es un buen punto de partida, pero tiene **errores contables conceptuales** (uno grave en el ejemplo de préstamo) y varios vacíos que impedirían implementarlo de forma segura. La identidad está razonablemente cubierta pero con decisiones de sesión/revocación que hay que fijar antes de codificar. Ninguna parte se declara apta para producción.

Estados: `PROPOSED` (diseño) / `PARTIAL` (cubierto con huecos) / `FAILED` (incorrecto, requiere corrección).

---

# Parte A — Identidad y permisos

| Área | Estado | Observación |
|---|---|---|
| Hash de contraseñas | PARTIAL | El plan dice bcrypt/argon2 "sin parámetros". Fijar **argon2id** (memoria ≥ 64 MiB, iteraciones ≥ 3, paralelismo 1) o bcrypt coste ≥ 12; nunca SHA/MD5. Rehash al iniciar sesión si cambian parámetros. |
| Sesiones persistentes | PARTIAL | Hay `sessions`, pero el token JWT "stateless" choca con revocación. Decisión: sesión con estado en servidor (id + token_hash) y JWT sólo como referencia; validar contra la fila en cada request (o denylist de `jti`). |
| Refresh tokens rotativos | PARTIAL | Debe ser rotación con **detección de reutilización**: si se presenta un refresh ya usado, revocar toda la familia de sesiones. Guardar hash, no el token. |
| Revocación | PARTIAL | `revoked_at` bien; faltan revocación por familia, por cuenta, y propagación (caché de sesión con TTL corto). |
| Protección contra replay | PARTIAL | Faltan: TLS obligatorio, `jti` de un solo uso por request sensible, ventana de validez corta, CSRF para cookies, `SameSite`/`HttpOnly`/`Secure`. |
| Rate limiting | PARTIAL | Definir límites por IP y por cuenta, con backoff exponencial y bloqueo temporal; almacenamiento (Redis) no especificado. |
| RBAC | PARTIAL | Roles listados; falta matriz operación→permiso cerrada y prueba por rol. |
| ABAC | PARTIAL | Atributos listados; falta motor de políticas y orden de evaluación (deny-overrides). |
| Privacidad / datos personales | PARTIAL | Cifrado en reposo y minimización mencionados; faltan retención, derecho de supresión, seudonimización en logs. |
| Auditoría | PARTIAL | `audit_log` append-only; falta garantizar inmutabilidad (revocar UPDATE/DELETE) y no incluir PII innecesaria. |
| Suplantación | PARTIAL | Falta binding de token a dispositivo/`jti`, verificación de email y 2FA obligatoria para roles privilegiados. |

**Correcciones obligatorias de identidad antes de implementar:**
1. Sesión con estado + revocación efectiva (no JWT puramente stateless).
2. Refresh con detección de reutilización.
3. Parámetros criptográficos explícitos y rehash.
4. 2FA obligatoria para `admin`, `bank_operator`, `central_bank_operator`, `treasury_operator`.
5. Auditoría inmutable a nivel de base (privilegios denegados).

---

# Parte B — Ledger financiero

## B.0 Conclusión contable

El diseño de tablas es una base válida, pero **el ejemplo de préstamo es contablemente incorrecto** y varios invariantes no están garantizados por el esquema. Abajo se corrigen los 10 puntos solicitados.

## B.1 ERROR GRAVE — el préstamo actual cancela el activo por cobrar

**Plan actual (incorrecto):**
> «Asientos: debit cuenta por cobrar, credit depósito del prestatario. También: debit SYSTEM_ISSUER, credit cuenta por cobrar (creación del activo).»

El segundo par **acredita** la cuenta por cobrar, que el primero había debitado: se anulan. El activo del préstamo desaparece y el depósito queda sin contrapartida → el balance global se rompe.

**Corrección (contrapartida correcta):** el préstamo crea un activo (derecho a cobrar) y un pasivo (depósito del cliente) por el mismo importe. Dos asientos, no cuatro:

```
Préstamo de importe X (libro del banco provincial correspondiente de la red Némesis Bank, moneda nacional CUP):
  Dr  Cuentas por cobrar — préstamo (activo)      X
  Cr  Depósito del prestatario (pasivo)            X
```

- El activo aumenta (Dr) y el pasivo aumenta (Cr): balanceado.
- El depósito **no se crea de la nada**: su contrapartida es el derecho a cobrar. Esto es dinero endógeno (crédito bancario), coherente con un CUP flexible sin bóveda física.
- Si el banco debe fondearse con reservas del banco central, eso es **una transacción aparte** (el banco toma reservas): `Dr Reservas (activo) / Cr Préstamo del banco central (pasivo)`. No se mezcla con la creación del depósito.
- La autorización y la auditoría son el control de la emisión, no un patrón oro.

## B.2 Naturaleza deudora/acreedora y saldo con signo

- **Activo y gasto:** naturaleza deudora; aumentan con **débito**.
- **Pasivo, patrimonio e ingreso:** naturaleza acreedora; aumentan con **crédito**.
- Convención de signo única para toda la contabilidad: `saldo_firmado = Σdébitos − Σcréditos`.
  - Activo/gasto: saldo firmado ≥ 0 normal.
  - Pasivo/patrimonio/ingreso: saldo firmado ≤ 0 normal (o se muestra el opuesto).
- Guardar `balance` como entero con signo; interpretar según `type`. No guardar dos columnas débito/crédito por cuenta (evita divergencia).

## B.3 Qué significa saldo cero y cuándo es válida la conciliación global

- **Por transacción:** `Σ débitos = Σ créditos` (siempre; es el invariante de doble partida).
- **Global:** con la convención firmada, `Σ saldo_firmado` sobre **todas** las cuentas de **una misma moneda** = 0. Si se suman monedas distintas, el resultado no tiene sentido.
- La conciliación global es válida sólo si:
  1. el ledger está **cerrado** (no hay importaciones desbalanceadas),
  2. se calcula **por moneda**,
  3. todas las transacciones incluidas están `committed` (las `pending` no cuentan),
  4. no hay asientos huérfanos (todos tienen FK a transacción).
- «Saldo cero» de una cuenta concreta no significa «conciliada»: una cuenta puede tener saldo cero y aun así tener movimientos. La conciliación es sobre el agregado, no sobre cuentas individuales.

## B.4 Cada asiento pertenece a una transacción mediante FK real

El plan no declaraba FK en `ledger_entries.transaction_id`. **Debe existir:**

```sql
CREATE TABLE ledger_entries (
  id             uuid PRIMARY KEY,
  transaction_id uuid NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
  account_id     uuid NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
  type           text NOT NULL CHECK (type IN ('debit','credit')),
  amount         bigint NOT NULL CHECK (amount > 0),
  -- sin `currency`: se deriva de la transacción (ver B.5)
  created_at     timestamptz NOT NULL DEFAULT now()
);
```

`ON DELETE RESTRICT` impide borrar transacciones con asientos. Sin esta FK no se puede garantizar atomicidad ni conciliación.

## B.5 No mezclar monedas dentro de una transacción

- La moneda vive en la **transacción** (`ledger_transactions.currency NOT NULL`), no en el asiento.
- Cada asiento hereda la moneda de su transacción por la FK; no puede tener otra.
- Además, la cuenta debe ser de la misma moneda: `ledger_accounts(id, currency)` con `UNIQUE (id, currency)` y `ledger_entries` con FK compuesta `(account_id, currency) REFERENCES ledger_accounts(id, currency)` —o un trigger equivalente— para impedir usar una cuenta CUP en una transacción NEM.
- Resultado: es **imposible** mezclar monedas dentro de una transacción.

## B.6 Impedir el doble reverso

- `ledger_transactions` gana `reverses_transaction_id uuid UNIQUE REFERENCES ledger_transactions(id)`.
- `UNIQUE` garantiza **como máximo un reverso** por transacción original.
- Reglas:
  - Sólo se revierte una transacción `committed`.
  - Una transacción `reversed` no se vuelve a revertir.
  - Un reverso no puede revertirse a su vez por la misma vía (o se permite cadena pero cada original tiene un único reverso).
- Transición atómica: al crear el reverso, marcar la original `reversed` en la **misma** transacción de base.

## B.7 Inmutabilidad de asientos y tratamiento de transacciones

- `ledger_entries`: **append-only**. Revocar `UPDATE`/`DELETE` al rol de aplicación y/o trigger que lance excepción. No hay correcciones por edición; sólo por asiento de reverso.
- `ledger_transactions`: no se borra. Campos mutables limitados a `status` (`pending → committed → reversed`) y `committed_at`. Importes, tipo, moneda y clave de idempotencia son **inmutables**. Todo cambio de estado se audita.
- Cualquier "corrección" es una transacción nueva (`reversal` o `adjustment`), nunca una edición.

## B.8 Naturaleza de CUP-R

Definición propuesta (a decidir por el propietario antes de implementar):

- **CUP-R = unidad de crédito/recurso NO monetaria.** No es moneda de curso legal, no es redimible por CUP, no se multiplica como depósito bancario.
- Es un **derecho de recurso** (entitlement) emitido por la **Tesorería** contra un recurso o autorización concreta.
- Contablemente: es un pasivo de la Tesorería hacia el titular (o un activo/entitlement del titular), en un ledger **segregado** con su propio código.
- Regla: no se crea CUP-R sin contrapartida (recurso o autorización) y sin auditoría.

Si en cambio se decide que CUP-R sea una moneda plena, debe tratarse como las demás (emisión con contrapartida y conciliación por moneda). **No dejar la ambigüedad**: hoy el plan la deja abierta.

## B.9 Emisión y contrapartidas de CUP y NEM

**CUP (Némesis Bank, con autorización del Banco Central):**
- Creación por crédito (endógena): `Dr Cuentas por cobrar / Cr Depósito` (B.1).
- Inyección de reservas del banco central (si aplica): `Dr Reservas / Cr Préstamo del banco central`.
- Todo CUP en circulación tiene contrapartida: un activo por cobrar o reservas. Nunca se acredita un depósito sin un asiento compensatorio.

**NEM (Banco Central Némesis, emisión exclusiva):**
- Emisión: `Dr Cuenta de emisión (contra-activo/patrimonio del BC) / Cr Cuenta NEM del destinatario (pasivo del BC)`.
- La cuenta de emisión acumula el total emitido; es la contrapartida que hace balancear el sistema.
- Quema (si existiera): asiento inverso, con autorización y auditoría.

**CUP-R (Tesorería):** ver B.8.

Ninguna emisión se ejecuta sin: (1) contrapartida contable, (2) autorización de la entidad competente, (3) registro de auditoría.

## B.10 Entidad autorizada a crear cada saldo

| Tipo de saldo | Entidad autorizada | Contrapartida |
|---|---|---|
| Depósitos CUP de jugadores | Banco provincial correspondiente de la red Némesis Bank (bajo regulación del BCN) | Cuentas por cobrar / reservas |
| Reservas / dinero de banco central (CUP) | Banco Central Némesis | Préstamo al banco / emisión |
| NEM | Banco Central Némesis | Cuenta de emisión |
| CUP-R | Tesorería | Recurso/autorización |
| Cuentas de sistema (emisor, tesorería) | Sólo la entidad dueña, con doble control | — |

Control: RBAC + ABAC + **doble autorización** para emisión y para cuentas de sistema. Ningún operador individual puede emitir sin segunda aprobación.

## B.11 Otros vacíos del ledger

- **Concurrencia de transferencias:** bloquear las cuentas en **orden determinista** (por `id`) para evitar interbloqueos; o `SELECT ... FOR UPDATE` ordenado. Verificar saldo y aplicar asientos en la misma transacción de base.
- **Atomicidad:** una transacción de ledger = una transacción de base (BEGIN…COMMIT). Nunca asientos parciales.
- **Idempotencia:** `idempotency_key UNIQUE`; un reintento devuelve la transacción existente, no crea otra.
- **Depósitos/retiros:** siempre con contrapartida (emisor/tesorería), nunca ajuste directo de saldo.
- **Conciliación:** job periódico por moneda; reporte de `Σ saldo_firmado` y de transacciones `pending` antiguas.
- **Límites:** parámetros TEST_ONLY, no inventar valores económicos (doc 44).

## B.12 Invariantes que el esquema debe hacer cumplir (no sólo documentar)

1. `Σ débitos = Σ créditos` por transacción (trigger de cierre).
2. `transaction_id` FK real y `ON DELETE RESTRICT`.
3. Moneda única por transacción (B.5).
4. Un solo reverso por transacción (`UNIQUE`).
5. Asientos inmutables (privilegios/trigger).
6. `amount > 0` (ya está) y `currency` coherente con cuenta y transacción.
7. `idempotency_key UNIQUE` (ya está).
8. Saldo firmado por moneda suma cero (verificación de conciliación, no constraint).

---

# Parte B.13 — Revisión adicional multiinstitución provincial (NC-098)

El plan de Fase 2 no puede implementar un único `bank` genérico y luego dividir sus saldos. Desde el modelo inicial debe distinguir:
- Un único BCN nacional.
- 15 bancos provinciales y un banco territorial equivalente para Isla de la Juventud.
- Una Tesorería Nacional, 15 tesorerías provinciales y una tesorería territorial equivalente.
- Un Gobierno Central y 15 gobiernos provinciales, más administración territorial especial.

Requisitos de esquema:
1. `institution_id`, `territory_id` y `ledger_book_id` forman parte del contexto contable.
2. Cada cuenta y asiento pertenece a un solo libro.
3. Claves únicas y restricciones se scopean al libro cuando corresponda.
4. Un asiento no puede cruzar libros ni monedas.
5. La compensación entre dos bancos se coordina mediante una operación global y cuentas del BCN; cada banco conserva sus propios asientos.
6. Los libros de tesorerías permanecen separados de los libros de Némesis Bank.
7. Los agregados nacionales se calculan desde libros segregados y no sustituyen su contabilidad.
8. El scope territorial se valida en permisos, API, eventos, consultas y trabajos asíncronos.

**Estado:** PROPOSED para implementación; requisito arquitectónico aprobado por NC-098. Se necesitan pruebas multi-banco, multi-tesorería, liquidación interbancaria, aislamiento y conciliación nacional/territorial. Nada de esto se declara implementado por esta revisión.

# Parte C — Recomendaciones antes de implementar Fase 2

1. Corregir el ejemplo de préstamo (B.1) y fijar la contrapartida correcta.
2. Decidir la naturaleza de CUP-R (B.8) — bloquea el diseño de la Tesorería.
3. Añadir FK de asiento→transacción y la regla de moneda única (B.4/B.5).
4. Definir sesión con estado + refresh con detección de reutilización (A).
5. Especificar parámetros criptográficos y 2FA para roles privilegiados.
6. Incorporar `institution_id`, `territory_id` y `ledger_book_id` y probar aislamiento entre bancos/tesorerías.
7. Diseñar compensación interbancaria con operación global idempotente y conciliación independiente por libro.
8. Escribir las pruebas de invariantes (doble partida, reverso único, concurrencia) **antes** de cualquier endpoint.

Nada de esto se implementa en esta misión. La Fase 2 sigue bloqueada hasta que Fase 1 esté aprobada (doc 62).
