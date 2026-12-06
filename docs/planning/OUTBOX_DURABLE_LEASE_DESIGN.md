# Diseño e implementación — Outbox durable con lease

**Estado:** `IMPLEMENTED` (rama `hardening/outbox-durable-lease-pg17`, 2026-12-05). Implementado y probado contra PostgreSQL 17.12 real; **no desplegado** en ningún entorno.
**Documento de evidencia:** `docs/status/62_RUNTIME_HARDENING_EVIDENCE.md` §10.
**Migración:** `db/migrations/0002_outbox_durable_lease.sql` (aditiva, expand-only).

---

## 1. Problema

`DurableWorker.drainOutbox()` leía los mensajes pendientes sin reclamarlos. Dos publicadores concurrentes podían enviar el mismo mensaje y un publicador obsoleto podía confirmarlo. La única protección era el dedupe del consumidor (inbox).

## 2. Objetivo y límite explícito

Permitir varios publicadores concurrentes con exclusión durable por mensaje:

- reclamar con `FOR UPDATE SKIP LOCKED`;
- identificar al publicador (`lease_owner`) **y** la reclamación concreta (`lease_token`);
- recuperar mensajes de publicadores caídos (lease vencido);
- impedir que un publicador obsoleto confirme o libere;
- reintentar con backoff determinista y terminar en dead-letter;
- mantener aislamiento por `world_id` e idempotencia por `message_id`.

**Límite:** los leases **no eliminan toda duplicación externa**. Un envío lento que supere la expiración puede solaparse con un nuevo intento; incluso un envío correcto puede repetirse si el proceso muere antes del ack. La entrega es **al-menos-una-vez** y la unicidad del efecto la garantiza el inbox del consumidor.

## 3. Esquema (`0002_outbox_durable_lease.sql`)

Añade a `runtime_outbox`:

| Columna | Tipo | Notas |
|---|---|---|
| `lease_owner` | `text` | publicador que tiene la concesión |
| `lease_token` | `text` | **nuevo en cada reclamación**; fencing real |
| `lease_until_ms` | `bigint` | vencimiento en milisegundos |
| `next_attempt_ms` | `bigint not null default 0` | backoff; `0` = reclamable ya |
| `max_attempts` | `integer not null default 10` | límite de reclamos |
| `last_error` | `text` | último fallo (transporte u otro) |
| `dead_lettered_at_ms` | `bigint` | estado terminal inspeccionable |

Restricciones e índices:

- `runtime_outbox_lease_coherence_chk`: `(owner, token, until)` presentes **los tres** o ausentes **los tres**.
- `runtime_outbox_lease_bounds_chk`: `next_attempt_ms >= 0 AND max_attempts >= 1`.
- `runtime_outbox_terminal_chk`: `published_at_ms IS NULL OR dead_lettered_at_ms IS NULL`.
- `runtime_outbox_claim_idx` (parcial, pendientes no terminales).
- `runtime_outbox_dead_idx` (parcial, dead-letter).

Compatibilidad: columnas nuevas con `NULL`/`DEFAULT`; las filas existentes quedan con `lease_* = NULL`, `next_attempt_ms = 0` y `max_attempts = 10`. No se edita `0001` y la migración se reaplica sin error (`ADD COLUMN IF NOT EXISTS` + `DROP CONSTRAINT IF EXISTS` antes de `ADD`).

## 4. Reclamo (claim)

`PostgresRuntimeStore.claimOutboxMessage({ worldId, owner, token, nowMs, leaseMs })`

1. Promueve a dead-letter los pendientes con `attempts >= max_attempts` cuyo lease no esté vigente.
2. Reclama **un** mensaje:

```sql
UPDATE runtime_outbox AS m
   SET lease_owner = $3,
       lease_token = $4,
       lease_until_ms = $5,
       attempts = m.attempts + 1
 WHERE m.world_id = $1
   AND m.id = (
     SELECT c.id
       FROM runtime_outbox AS c
      WHERE c.world_id = $1
        AND c.published_at_ms IS NULL
        AND c.dead_lettered_at_ms IS NULL
        AND c.attempts < c.max_attempts
        AND c.next_attempt_ms <= $2
        AND (c.lease_until_ms IS NULL OR c.lease_until_ms <= $2)
      ORDER BY c.next_attempt_ms ASC, c.created_at_ms ASC, c.id ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
   )
 RETURNING m.*;
```

- `attempts` se incrementa **al reclamar**: una caída del publicador consume intento.
- El `token` lo genera el llamador (por defecto `randomUUID()`), uno por reclamación.
- `leaseMs` por defecto 30 s; los tests inyectan el reloj (`nowMs`) para no depender del tiempo real.

## 5. Renovación, confirmación y liberación (fencing por token)

Todas exigen `lease_owner = $owner AND lease_token = $token`:

Frontera única, idéntica al claim: **activo si `lease_until_ms > nowMs`**, **vencido si `lease_until_ms <= nowMs`**.

- **Renovar** (`renewOutboxLease`): exige `lease_until_ms > nowMs`; un lease vencido no se prolonga aunque el token siga siendo el mismo y nadie lo haya reclamado.
- **Confirmar** (`markOutboxDelivered`): exige `lease_until_ms > nowMs` y escribe `published_at_ms = nowMs` (la hora de **quien confirma**, no una hora congelada). Devuelve `false` sin efectos si el token ya no es el vigente o el lease venció.
- **Liberar tras fallo** (`releaseFailedOutboxLease`): exige `lease_until_ms > nowMs`; limpia el lease, guarda `last_error` y aplica backoff o dead-letter. Devuelve `'retry' | 'dead' | 'lost'`; `'lost'` = otro publicador ya reclamó o el lease venció.

Además, todos los tiempos y opciones se validan antes de llegar a SQL: enteros seguros, `leaseMs > 0`, `maxMessages >= 0`, backoff no negativo, `maxBackoffMs >= baseBackoffMs`, `heartbeatIntervalMs > 0` y vencimiento sin desbordar `Number.MAX_SAFE_INTEGER`.

Reutilizar el mismo `lease_owner` no basta para confirmar: el token viejo falla aunque el nombre coincida.

## 6. Backoff y dead-letter

`next_attempt_ms = nowMs + min(maxBackoffMs, baseBackoffMs * 2^(attempts-1))`, calculado solo con constantes y `attempts` (sin azar). Valores por defecto del worker: `baseBackoffMs = 1000`, `maxBackoffMs = 60000`.

Al liberar con `attempts >= max_attempts`, el mensaje pasa a dead-letter (`dead_lettered_at_ms = nowMs`) en la misma sentencia. Nunca se borra: queda inspeccionable y fuera del claim.

## 7. Flujo del publicador (`DurableWorker.drainOutboxLeased`)

```
reclamar (token nuevo) ──► publicar + heartbeat ──► confirmar con token y hora actual
        │                         │
        │                         ├─ renovación rechazada ─► abortar, no ack, leasesLost
        │                         ├─ fallo de BD ──────────► PersistenceError (lease expira)
        │                         └─ fallo de transporte ──► liberar + backoff / dead
        └─ sin mensaje ─► fin
```

Reglas implementadas:

- **Reloj inyectable**: `clock()` se consulta en el reclamo, en cada renovación, al liberar y al confirmar. El parámetro `nowMs` congelado desapareció de la API.
- **Heartbeat**: mientras `publish()` está pendiente se renueva el lease cada `heartbeatIntervalMs` (por defecto `leaseMs / 3`). Las renovaciones se serializan y el temporizador se limpia con `clearInterval` + `await` de la renovación en vuelo, incluso si `publish()` lanza.
- **Señal de cancelación**: `publish(message, signal)` recibe un `AbortSignal` que se aborta al perder el lease o al fallar PostgreSQL.
- **Pérdida de autoridad**: si la renovación devuelve `false`, no se confirma ni se libera; se cuenta `leasesLost`, se aborta la señal y se corta el drenaje para no reclamar en caliente el mismo mensaje.
- Ninguna transacción queda abierta mientras se habla con el transporte: no se mezcla I/O externo con locks.
- Un fallo de PostgreSQL **en el heartbeat o al confirmar** no se trata como fallo de transporte: se propaga como `PersistenceError` (el mensaje puede haberse enviado; no se reenvía a ciegas y el lease queda para que venza).
- Si el ack devuelve `false` (lease vencido o reclamado por otro), el envío ya ocurrió: se cuenta `leasesLost` y el mensaje se reentrega.
- El reporte devuelve `{ published, failed, dead, leasesLost }`.

`drainOutbox()` (sin lease) se conserva por compatibilidad y para el escenario H; el camino recomendado es `drainOutboxLeased()`.

## 8. Invariantes

1. **Exclusión:** un mensaje pendiente tiene como mucho un lease vigente.
2. **Fencing:** solo el token vigente renueva, confirma o libera.
3. **Al-menos-una-vez:** un envío puede repetirse (fallo tras enviar, lease vencido al publicar). El consumidor deduplica por `message_id` estable en el inbox.
4. **Intento al reclamar:** `attempts` cuenta reclamos, incluidas caídas.
5. **Backoff determinista:** solo `attempts` y constantes.
6. **Recuperación:** un lease vencido se vuelve a reclamar; un publicador caído no bloquea el mensaje.
7. **Mundos aislados:** claim, renovación, ack, liberación y dead-letter filtran por `world_id`.
8. **Sin pérdida:** un mensaje no se marca publicado sin ack del token vigente; si el proceso muere antes, sigue pendiente.
9. **Efecto único del consumo:** `processIncoming` es único **solo si** el efecto local y el registro del inbox se confirman en la misma transacción PostgreSQL; los efectos externos deben pasar por el outbox, no ejecutarse dentro del consumidor.

## 9. Pruebas implementadas (módulo `i-outbox-lease`)

Todas contra PostgreSQL 17 y 18 reales (`tools/runtime-hardening-pg17`), 13 pruebas:

| Prueba | Escenario | Resultado |
|---|---|---|
| Migración | 0002 desde cero y upgrade de 0001 con mensajes pendientes; defaults, CHECK, índices, reaplicación | pass |
| Claim concurrente con contención | trigger `pg_sleep(0.12)` en `runtime_outbox`; 2 publicadores, 12 mensajes; ventanas de reclamo solapadas medidas | pass (0 duplicados) |
| Lease vigente / vencido | reclamo bloqueado antes del vencimiento, recuperado al vencer | pass |
| Vencimiento con el mismo token | renovar/confirmar/liberar en `lease_until_ms` fallan y **no escriben la fila**; en `lease_until_ms - 1` sí funcionan | pass |
| Fencing | token viejo no renueva/confirma/libera aunque reutilice `lease_owner` | pass |
| Validación de parámetros | 11 combinaciones inválidas rechazadas antes de SQL, sin tocar filas | pass |
| Fallo + backoff + dead-letter | `next_attempt_ms` exacto con reloj inyectado, reintento, agotamiento inspeccionable | pass |
| Caída antes del ack | SIGKILL del publicador con lease; reentrega; efecto único de consumo | pass |
| Aislamiento / orden / rollback | mismo id en dos mundos, orden `created_at_ms,id`, ack con token erróneo | pass |
| Heartbeat | envío de 600 ms con lease de 150 ms: renueva ≥ 4 veces, confirma y no deja temporizadores | pass |
| Pérdida del lease | otro publicador roba el token: `AbortSignal` abortado, sin ack, `leasesLost: 1` | pass |
| Fallo de BD en heartbeat | error de persistencia (no de transporte); fila sin confirmar, lease intacto | pass |
| Carrera de publicador lento | el lease vence al publicar; otro confirma; se documenta at-least-once | pass |

## 10. Lo que queda fuera

- **Despliegue**: no se aplicó en Neon ni en producción; solo en bases desechables del laboratorio.
- **CI**: los workflows están versionados en `.github/workflows/`; su ejecución real depende del permiso `workflows` de la GitHub App (ver `docs/status/66`).
- **Durabilidad física**: el laboratorio usa `fsync=off` salvo `NEMESIS_PG_FSYNC=on`; no se declara supervivencia a corte de energía.
- **Broker real**: el "envío" es un marcador de archivo/callback; no hay broker ni confirmación de terceros.
- **Confirmación exactamente-una-vez**: no existe ni se promete. El heartbeat reduce (no elimina) las ventanas de reentrega; el contrato es al-menos-una-vez con inbox idempotente.
