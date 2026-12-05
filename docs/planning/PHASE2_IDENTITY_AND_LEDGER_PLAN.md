# Plan técnico de Fase 2 — Identidad y Ledger financiero

**Estado:** Diseño técnico (sin implementación productiva)
**Prerequisito:** Fase 1 corregida y revisada (PR #6, Draft)
**Fecha:** 2026-12-05

---

## A. Identidad y permisos

### A.1 Cuentas y sesiones

**Modelo de cuenta:**
- `accounts` (id UUID PK, email UNIQUE, display_name, created_at, updated_at, status)
- `sessions` (id UUID PK, account_id FK, token_hash, created_at, expires_at, revoked_at, ip_address, user_agent)
- `auth_methods` (id, account_id FK, provider, provider_user_id, created_at) — soporte para múltiples métodos

**Autenticación:**
- Registro: email + contraseña (bcrypt/argon2) o proveedor externo (OAuth2).
- Login: verificación de credenciales, creación de sesión, emisión de token.
- Token: JWT firmado (HS256/RS256) con claims (sub=account_id, exp, iat, jti).
- Refresh: token de refresh rotativo, invalidación del anterior.
- Logout: revocación de sesión (revoked_at = now).
- Revocación masiva: revocar todas las sesiones de una cuenta.

**Protección contra suplantación y replay:**
- Nonce por sesión (jti) verificado en cada request.
- CSRF token para formularios web.
- Rate limiting por IP y por cuenta.
- Bloqueo temporal tras N intentos fallidos.
- Verificación de email antes de activar cuenta.
- 2FA opcional (TOTP).

### A.2 RBAC y ABAC

**Roles:**
| Rol | Descripción |
|---|---|
| `player` | Jugador estándar |
| `moderator` | Moderador de contenido |
| `admin` | Administrador del mundo |
| `system` | Proceso automatizado |
| `bank_operator` | Operador de Némesis Bank |
| `central_bank_operator` | Operador del Banco Central Némesis |
| `treasury_operator` | Operador de Tesorería |

**Permisos (operaciones):**
- `account.read`, `account.update`, `account.delete`
- `session.create`, `session.revoke`
- `world.read`, `world.write`, `world.admin`
- `job.schedule`, `job.cancel`
- `event.read`, `event.emit`
- `ledger.read`, `ledger.transfer`, `ledger.deposit`, `ledger.withdraw`
- `audit.read`

**ABAC (atributos):**
- Jurisdicción del jugador (territorio dentro del juego).
- Nivel de reputación.
- Estado de la cuenta (activa, suspendida, baneada).
- Propiedad del objeto (owner_id == account_id).

**Autorización por objeto:**
- Cada recurso tiene `owner_id`. Solo el owner o un admin puede modificarlo.
- Los recursos compartidos requieren membership explícita.

### A.3 Auditoría

- `audit_log` (id, actor_id, action, resource_type, resource_id, timestamp, ip_address, details JSONB).
- Inmutable: append-only.
- Cada acción administrativa genera entrada.
- Consulta por actor, recurso o rango temporal.

### A.4 Matriz de roles/permisos/operaciones

| Operación | player | moderator | admin | system | bank_op | cb_op | treasury_op |
|---|---|---|---|---|---|---|---|
| account.read (propio) | ✓ | ✓ | ✓ | — | — | — | — |
| account.read (otros) | — | ✓ | ✓ | — | — | — | — |
| session.revoke (propio) | ✓ | ✓ | ✓ | — | — | — | — |
| session.revoke (otros) | — | — | ✓ | — | — | — | — |
| world.read | ✓ | ✓ | ✓ | ✓ | — | — | — |
| world.write | — | — | ✓ | ✓ | — | — | — |
| world.admin | — | — | ✓ | — | — | — | — |
| job.schedule | — | — | ✓ | ✓ | — | — | — |
| ledger.read (propio) | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| ledger.transfer | ✓ | — | ✓ | ✓ | ✓ | — | — |
| ledger.deposit | — | — | — | ✓ | ✓ | ✓ | ✓ |
| audit.read | — | — | ✓ | ✓ | ✓ | ✓ | ✓ |

### A.5 Privacidad de datos de jugadores

- PII (email, IP, nombre real) cifrada en reposo.
- Solo el propio jugador y admins autorizados pueden ver PII.
- Logs de auditoría no incluyen PII sin necesidad.
- Derecho a eliminación (soft delete + anonimización).
- Consentimiento explícito para datos opcionales.

---

## B. Ledger financiero

### B.1 Separación de entidades e instituciones territoriales

El sistema monetario nacional usa CUP, pero la banca y las tesorerías tienen libros separados por institución y territorio.

| Entidad | Cantidad | Función |
|---|---:|---|
| Gobierno Central | 1 | Marco nacional, presupuesto y coordinación política |
| Gobierno provincial | 15 | Administración autónoma dentro de competencias nacionales |
| Administración de Isla de la Juventud | 1 | Equivalente territorial, sin cambiar su condición de municipio especial |
| Banco Central Némesis | 1 | Autoridad monetaria, reservas, supervisión y compensación |
| Bancos provinciales Némesis Bank | 15 | Cuentas, depósitos, préstamos y pagos con libros propios |
| Banco territorial de Isla de la Juventud | 1 | Institución bancaria equivalente, con libro propio |
| Tesorería Nacional | 1 | Presupuesto, ingresos y gastos nacionales |
| Tesorerías provinciales | 15 | Presupuesto y libro fiscal de cada provincia |
| Tesorería territorial de Isla de la Juventud | 1 | Libro fiscal de la jurisdicción especial |

Némesis Bank es la **red comercial**, no una única institución con un balance común. Los 16 bancos conservan balances, depósitos, cartera, liquidez, riesgos y estadísticas separados. El BCN es único y supervisa/compensa el sistema completo. Las tesorerías son instituciones fiscales separadas de los bancos.

CUP es una moneda nacional única; no hay tipos de cambio provinciales. La separación consiste en libros, presupuestos, balances e indicadores regionales. NEM y CUP-R permanecen en libros independientes conforme a docs/25 y 41.

La base de datos inicial será compartida, con aislamiento lógico por `institution_id`, `territory_id` y `ledger_book_id`; no se crearán 16 bases de datos ni 16 backends independientes.

### B.1.1 Libros y ámbitos

- Cada banco tiene un libro CUP propio.
- Cada tesorería tiene su libro fiscal propio.
- El BCN mantiene sus libros nacionales de reservas y liquidación.
- Cada cuenta pertenece a un único libro y a una única institución.
- Cada asiento se registra en el libro de su transacción.
- Cada libro concilia por separado y por moneda.
- El consolidado nacional se calcula desde los libros segregados; no los fusiona ni permite escritura cruzada.

### B.1.2 Operaciones interprovinciales

Una transferencia entre dos bancos territoriales requiere una entidad coordinadora global (`interbank_settlements`) con idempotencia global y movimientos internos balanceados por libro:

1. Validar origen, destino, titularidad, moneda, saldo, permisos y límites.
2. Crear la operación de transferencia con identificador único.
3. Registrar los asientos del banco de origen.
4. Registrar los asientos del banco de destino.
5. Liquidar/compensar las posiciones entre bancos mediante cuentas del BCN.
6. Conciliar todos los participantes con el mismo identificador de liquidación.

No se permite que un banco escriba directamente en el libro de otro. Una caída parcial no puede dejar una transferencia confirmada solo en uno de los bancos; se debe usar una transacción coordinada/saga durable con estados explícitos, idempotencia, reconciliación y reverso/compensación cuando corresponda.

### B.2 Monedas

| Moneda | Código | Naturaleza | Entidad emisora |
|---|---|---|---|
| CUP | CUP | Moneda económica nacional única; no hay CUP provinciales ni tipos de cambio locales | Los bancos provinciales de Némesis Bank crean depósitos mediante crédito dentro de sus libros, sujetos a autorización y límites del BCN |
| NEM | NEM | Moneda del metaverso | Banco Central Némesis |
| CUP-R | CUP-R | Crédito/recurso | Tesorería |

El CUP es flexible: toda emisión, gasto o creación de crédito debe tener
contrapartida contable, autorización y auditoría. Un préstamo genera el activo
por cobrar y el depósito correspondiente dentro de una misma operación atómica.

### B.3 Plan de cuentas

```
1000 Activos
  1100 Caja y equivalentes
  1200 Cuentas por cobrar (préstamos)
  1300 Reservas
2000 Pasivos
  2100 Depósitos de clientes
  2200 Cuentas por pagar
3000 Patrimonio
  3100 Capital
  3200 Resultados acumulados
4000 Ingresos
  4100 Comisiones
  4200 Intereses ganados
5000 Gastos
  5100 Intereses pagados
  5200 Provisiones
```

Cuentas de sistema (no pertenecen a jugadores):
- `SYSTEM_CUP_ISSUER`: cuenta de emisión de CUP
- `SYSTEM_NEM_ISSUER`: cuenta de emisión de NEM
- `SYSTEM_CUPR_ISSUER`: cuenta de emisión de CUP-R
- `SYSTEM_NATIONAL_TREASURY`: cuenta de sistema de la Tesorería Nacional (en su propio libro).
- `SYSTEM_PROVINCIAL_TREASURY`: cuenta de sistema de cada tesorería provincial (en el libro de esa provincia).
- `SYSTEM_SPECIAL_TERRITORY_TREASURY`: cuenta de sistema de la tesorería territorial de Isla de la Juventud.

### B.4 Estructura de tablas (diseño conceptual)

La migración real se diseñará después de aprobar el modelo territorial. El esquema siguiente es conceptual, no una migración ejecutable. Presupone que `territories` ya contiene el país, las 15 provincias y el municipio especial.

```sql
CREATE TABLE financial_institutions (
  id UUID PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  institution_type TEXT NOT NULL CHECK (
    institution_type IN (
      'central_bank',
      'provincial_bank',
      'special_territory_bank',
      'national_treasury',
      'provincial_treasury',
      'special_territory_treasury'
    )
  ),
  territory_id UUID NOT NULL REFERENCES territories(id),
  status TEXT NOT NULL,
  UNIQUE (institution_type, territory_id),
  UNIQUE (id, territory_id)
);

CREATE TABLE ledger_books (
  id UUID PRIMARY KEY,
  institution_id UUID NOT NULL,
  territory_id UUID NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('CUP','NEM','CUP-R')),
  status TEXT NOT NULL,
  UNIQUE (institution_id, currency),
  UNIQUE (id, institution_id, territory_id, currency),
  FOREIGN KEY (institution_id, territory_id)
    REFERENCES financial_institutions(id, territory_id) ON DELETE RESTRICT
);

CREATE TABLE ledger_accounts (
  id UUID PRIMARY KEY,
  institution_id UUID NOT NULL,
  territory_id UUID NOT NULL,
  ledger_book_id UUID NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
  currency TEXT NOT NULL CHECK (currency IN ('CUP','NEM','CUP-R')),
  owner_id UUID,
  balance BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (ledger_book_id, code),
  UNIQUE (id, ledger_book_id, currency),
  FOREIGN KEY (ledger_book_id, institution_id, territory_id, currency)
    REFERENCES ledger_books(id, institution_id, territory_id, currency) ON DELETE RESTRICT
);

CREATE TABLE ledger_transactions (
  id UUID PRIMARY KEY,
  idempotency_key TEXT NOT NULL,
  institution_id UUID NOT NULL,
  territory_id UUID NOT NULL,
  ledger_book_id UUID NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('CUP','NEM','CUP-R')),
  type TEXT NOT NULL CHECK (type IN ('transfer','deposit','withdrawal','payment','loan','reversal','fee','adjustment')),
  description TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','committed','reversed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  committed_at TIMESTAMPTZ,
  UNIQUE (ledger_book_id, idempotency_key),
  UNIQUE (id, ledger_book_id, currency),
  FOREIGN KEY (ledger_book_id, institution_id, territory_id, currency)
    REFERENCES ledger_books(id, institution_id, territory_id, currency) ON DELETE RESTRICT
);

CREATE TABLE ledger_entries (
  id UUID PRIMARY KEY,
  transaction_id UUID NOT NULL,
  account_id UUID NOT NULL,
  ledger_book_id UUID NOT NULL,
  currency TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('debit','credit')),
  amount BIGINT NOT NULL CHECK (amount > 0),
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (transaction_id, ledger_book_id, currency)
    REFERENCES ledger_transactions(id, ledger_book_id, currency) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, ledger_book_id, currency)
    REFERENCES ledger_accounts(id, ledger_book_id, currency) ON DELETE RESTRICT
);

CREATE INDEX idx_ledger_entries_transaction ON ledger_entries(transaction_id);
CREATE INDEX idx_ledger_entries_account ON ledger_entries(account_id);
CREATE INDEX idx_ledger_transactions_book_status ON ledger_transactions(ledger_book_id, status);
```

Invariantes del esquema:
- `financial_institutions` registra el BCN único, los 16 bancos territoriales y las 17 tesorerías (una nacional, 15 provinciales y una territorial especial). La unicidad por tipo/jurisdicción evita duplicar la institución de una misma jurisdicción.
- Cada libro pertenece a una institución y territorio.
- Una cuenta y una transacción pertenecen al mismo libro e institución; la FK compuesta también exige que coincida la moneda.
- Cada asiento debe referenciar una transacción y una cuenta del mismo libro y moneda. Las FK compuestas impiden mezclar libros.
- La clave idempotente de una operación interna se scopea por libro. Las operaciones que cruzan varios libros tienen una entidad coordinadora global con idempotencia propia (B.13).
- `balance` es una proyección/snapshot; el historial de asientos es la autoridad contable.
### B.5 Invariantes

1. **Doble partida**: toda transacción tiene al menos 2 asientos; suma de débitos = suma de créditos.
2. **Balance = 0 inicial**: toda cuenta nueva empieza con balance 0.
3. **Append-only**: no se modifican ni eliminan asientos. Las correcciones se hacen con asientos de reverso.
4. **Idempotencia**: `idempotency_key` único por transacción. Reintentar devuelve el mismo resultado.
5. **Atomicidad**: una transacción se aplica completamente o no se aplica.
6. **Auditoría**: toda transacción tiene actor, timestamp y descripción.
7. **Separación de monedas**: una transacción solo opera en una moneda.
8. **Cuentas de sistema**: no se pueden eliminar ni modificar su tipo.

### B.6 Operaciones

**Transferencia:**
```
1. Verificar saldo suficiente en cuenta origen.
2. Crear transaction (idempotency_key).
3. Crear 2 entries: debit origen, credit destino.
4. Actualizar balances (dentro de la misma transacción DB).
5. Marcar transaction como committed.
```

**Depósito:**
```
1. Crear transaction en el libro de la institución competente.
2. Crear 2 entries: debit de la cuenta de contrapartida autorizada, credit cuenta destino.
3. Actualizar balances dentro de la misma transacción.
4. Marcar committed.
```

La cuenta emisora/contrapartida pertenece al mismo libro; un depósito entre libros se modela como operación coordinada, no como asiento que cruza libros.

**Préstamo CUP concedido por el banco provincial correspondiente:**
```
Dr  Cuentas por cobrar — préstamo (activo del banco)      X
Cr  Depósito del prestatario (pasivo del banco)           X
```

La contrapartida del depósito es el derecho de cobro del banco. No se añade un segundo par de asientos que vuelva a acreditar/cancelar la cuenta por cobrar. Si el banco necesita fondearse con reservas del BCN, esa es otra operación separada: débito de reservas y crédito de la obligación/préstamo del banco frente al BCN. Ambas operaciones usan libros y referencias coordinadas, sin mezclar sus contrapartidas.

**Reverso:**
```
1. Crear transaction de tipo 'reversal' referenciando la original.
2. Crear asientos inversos (debit↔credit).
3. Actualizar balances.
4. Marcar original como 'reversed', nueva como 'committed'.
```

### B.7 Conciliación

- Verificación periódica por `ledger_book_id` y moneda: suma firmada de saldos contables = 0 en cada libro.
- Conciliación adicional del consolidado nacional por moneda, conservando identificación de cada institución y eliminando posiciones interinstitucionales según reglas de consolidación.
- La compensación interbancaria se concilia por separado en el BCN; no se compensa ocultando diferencias entre bancos.
- Reporte de discrepancias.
- Log de conciliación con timestamp y resultado.

### B.8 Límites

- Límite de transferencia por transacción (configurable, TEST_ONLY).
- Límite diario por cuenta (configurable, TEST_ONLY).
- Saldo mínimo (configurable, TEST_ONLY).
- Máximo de cuentas por jugador (configurable, TEST_ONLY).

### B.9 Eventos del ledger

Cada operación financiera emite un evento en el EventLog del mundo:
- `ledger.transfer.completed`
- `ledger.deposit.completed`
- `ledger.withdrawal.completed`
- `ledger.loan.created`
- `ledger.loan.repaid`
- `ledger.reversal.created`

Los eventos incluyen: transaction_id, from_account, to_account, amount, currency, timestamp.

### B.10 Plan de pruebas

1. **Unitarias**: validación de argumentos, cálculo de balances, verificación de doble partida.
2. **Integración**: transacción completa (transfer, deposit, loan, reversal) contra PGlite.
3. **Idempotencia**: reintento de la misma transacción no duplica asientos.
4. **Concurrencia**: dos transferencias simultáneas no corrompen balances.
5. **Reverso**: reversar una transacción restaura balances.
6. **Conciliación**: verificación de suma de balances = 0.
7. **Auditoría**: toda operación genera entrada de auditoría.

### B.11 Contratos (interfaces)

```ts
interface LedgerService {
  createAccount(ownerId: string, currency: Currency, type: AccountType): Promise<Account>;
  getBalance(accountId: string): Promise<bigint>;
  transfer(from: string, to: string, amount: bigint, currency: Currency, idempotencyKey: string): Promise<Transaction>;
  deposit(to: string, amount: bigint, currency: Currency, idempotencyKey: string): Promise<Transaction>;
  withdraw(from: string, amount: bigint, currency: Currency, idempotencyKey: string): Promise<Transaction>;
  createLoan(borrower: string, amount: bigint, currency: Currency, idempotencyKey: string): Promise<Transaction>;
  reverse(transactionId: string, idempotencyKey: string): Promise<Transaction>;
  reconcile(currency: Currency): Promise<ReconciliationReport>;
}
```

---

### B.12 Invariantes multiinstitución

1. Una cuenta pertenece exactamente a un `ledger_book_id` y una institución.
2. Un asiento y su transacción deben pertenecer al mismo libro y moneda; aplicar FK compuestas o triggers para impedir cruces.
3. Ningún banco puede leer/escribir directamente el libro de otro.
4. Un banco no puede escribir cuentas de una tesorería, ni una tesorería puede escribir depósitos de un banco.
5. Cada banco y tesorería concilia por institución, libro y moneda; el consolidado nacional se calcula sin borrar la separación.
6. Las transferencias interbancarias usan una operación coordinadora y cuentas de compensación/liquidación del BCN.
7. Una misma operación interprovincial no puede acreditarse dos veces aunque se reintente en distintos servicios.
8. Los libros y reglas mantienen historial inmutable, versión y auditoría.

### B.13 Requisitos de base para la liquidación interbancaria

El diseño productivo deberá añadir entidades de referencia para `financial_institutions`, `ledger_books` e `interbank_settlements`. La operación coordinadora tendrá clave idempotente global, bancos participantes, importe, moneda, estado, fechas, eventos y referencia a las transacciones internas de cada libro. Las cuentas de compensación del BCN se concilian separadamente. No se implementa una transferencia multi-libro mediante escritura directa entre tablas.

### B.14 Reglas provinciales y aislamiento

Los parámetros económicos por provincia usan `territory_id`, versión, vigencia, autor, motivo y límites delegados por reglas nacionales. Un cambio local no puede afectar otra jurisdicción. Los cambios con efectos entre provincias requieren operación, contrato o política nacional explícita. No hay valores numéricos aprobados en este plan; siguen sujetos al registro de parámetros y simulación.

## C. Secuencia de implementación (cuando Fase 1 esté aprobada)

1. Esquema de base de datos (migración 0002).
2. Servicio de identidad (cuentas, sesiones, auth).
3. Servicio de permisos (RBAC/ABAC).
4. Servicio de ledger (cuentas, transacciones, asientos).
5. Integración con EventLog del runtime.
6. Pruebas unitarias + integración.
7. Auditoría.
8. Documentación de API.

**No se implementa nada hasta que Fase 1 esté corregida, revisada y aprobada.**
