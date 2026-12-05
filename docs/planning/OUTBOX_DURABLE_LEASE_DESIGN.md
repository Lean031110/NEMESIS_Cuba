# Diseño — Outbox durable con lease (propuesta)

**Estado:** `PROPOSED`. No integrado en el runtime. No modifica la migración `0001` ni el código existente.
**Fecha:** 2026-12-05.
**Documento de evidencia asociado:** `docs/status/62_RUNTIME_HARDENING_EVIDENCE.md`.

---

## 1. Problema

`DurableWorker.drainOutbox()` lee todos los mensajes pendientes (`loadOutbox`) sin reclamarlos. Dos publicadores concurrentes pueden leer y enviar el mismo mensaje. Además, un publicador lento u obsoleto puede marcar como publicado un mensaje que otro ya reclamó. La entrega es al menos una vez; hoy la única protección es el dedupe del consumidor (inbox), no una exclusión del publicador.

## 2. Objetivo

Permitir varios publicadores concurrentes con exclusión durable por mensaje:

- Reclamar mensajes con `SELECT ... FOR UPDATE SKIP LOCKED`.
- Identificar al publicador propietario (`lease_owner`).
- Fecha de vencimiento de lease (`lease_until_ms`).
- Recuperar mensajes de publicadores caídos (lease vencido).
- Impedir que un publicador obsoleto marque como publicado un mensaje reclamado por otro.
- Mantener idempotencia del consumidor.
- Reintentar con backoff.
- Varios publicadores concurrentes sin doble envío *simultáneo* (el reenvío tras fallo sigue siendo at-least-once).

## 3. Migración aditiva propuesta (`0002_outbox_lease.sql`)

**No se aplica en esta misión.** Es aditiva y compatible con datos existentes.

```sql
BEGIN;

ALTER TABLE runtime_outbox
  ADD COLUMN IF NOT EXISTS lease_owner    text,
  ADD COLUMN IF NOT EXISTS lease_until_ms bigint,
  ADD COLUMN IF NOT EXISTS next_attempt_ms bigint NOT NULL DEFAULT 0;

-- Pendientes reclamables por un publicador.
CREATE INDEX IF NOT EXISTS runtime_outbox_claim_idx
  ON runtime_outbox (world_id, published_at_ms, next_attempt_ms, created_at_ms)
  WHERE published_at_ms IS NULL;

-- Un mensaje no puede tener lease sin dueño y vencimiento coherentes.
ALTER TABLE runtime_outbox
  ADD CONSTRAINT runtime_outbox_lease_chk
  CHECK (lease_owner IS NULL OR lease_until_ms IS NOT NULL);

COMMIT;
```

Compatibilidad: columnas nuevas con `DEFAULT`/`NULL`; las filas existentes quedan con `lease_owner = NULL` (reclamables) y `next_attempt_ms = 0` (inmediatas). Ningún `NOT NULL` rompe datos previos.

## 4. Reclamo (claim)

```sql
UPDATE runtime_outbox AS m
   SET lease_owner = $3,
       lease_until_ms = $4,
       attempts = m.attempts + 1
 WHERE m.world_id = $1
   AND m.id = (
     SELECT c.id
       FROM runtime_outbox AS c
      WHERE c.world_id = $1
        AND c.published_at_ms IS NULL
        AND c.next_attempt_ms <= $2
        AND (c.lease_until_ms IS NULL OR c.lease_until_ms <= $2)
      ORDER BY c.next_attempt_ms ASC, c.created_at_ms ASC, c.id ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
   )
   RETURNING m.*;
```

- `FOR UPDATE SKIP LOCKED`: dos publicadores nunca reclaman la misma fila.
- `attempts` se incrementa **al reclamar** (mismo criterio que los trabajos): una caída del publicador consume intento.
- Un mensaje con lease vigente (`lease_until_ms > nowMs`) no se reclama.
- Un mensaje con `next_attempt_ms > nowMs` (backoff) no se reclama todavía.

## 5. Confirmación con fencing

```sql
-- Marcar publicado: exige ser el dueño del lease.
UPDATE runtime_outbox
   SET published_at_ms = $3,
       lease_owner = NULL,
       lease_until_ms = NULL
 WHERE world_id = $1 AND id = $2
   AND published_at_ms IS NULL
   AND lease_owner = $4
RETURNING id;
```

Si no afecta filas, el llamador obsoleto recibe error y **no** puede marcar el mensaje. Es la garantía contra un publicador antiguo cuyo lease venció y otro ya reclamó.

## 6. Fallo y backoff

```sql
-- Liberar tras fallo, programar reintento determinista.
UPDATE runtime_outbox
   SET lease_owner = NULL,
       lease_until_ms = NULL,
       next_attempt_ms = $4,
       last_error = $5
 WHERE world_id = $1 AND id = $2
   AND published_at_ms IS NULL
   AND lease_owner = $3
RETURNING id;
```

Backoff determinista (sin azar): `next_attempt_ms = nowMs + baseBackoffMs * 2^(attempts-1)`, acotado por `maxBackoffMs`. Si `attempts >= maxAttempts`, el mensaje pasa a estado terminal (ver §7) en lugar de reintentarse sin fin.

## 7. Estado terminal (dead-letter de outbox)

Añadir en `0002` (opcional, recomputable): una vista o columna `poisoned_at_ms` para mensajes con `attempts >= max_attempts`. Alternativa sin columna: seleccionar `published_at_ms IS NULL AND attempts >= max_attempts` para inspección y excluirlos del claim con `AND c.attempts < c.max_attempts` (requiere columna `max_attempts`, añadible con `DEFAULT 10`).

## 8. Invariantes

1. **Exclusión:** en cualquier instante, un mensaje pendiente tiene como mucho un `lease_owner` vigente.
2. **Fencing:** solo el dueño del lease puede marcar publicado o liberar; un dueño obsoleto falla.
3. **Al-menos-una-vez:** un mensaje puede enviarse más de una vez (fallo tras enviar y antes de confirmar). El consumidor deduplica por `message_id` estable en el inbox.
4. **Intento al reclamar:** `attempts` cuenta reclamos, incluidas caídas del publicador.
5. **Backoff determinista:** `next_attempt_ms` se calcula solo con `attempts` y constantes; sin azar.
6. **Recuperación:** un lease vencido se vuelve a reclamar; un publicador caído no bloquea el mensaje para siempre.
7. **Mundos aislados:** el claim y el fencing incluyen `world_id`.
8. **Sin pérdida:** un mensaje no se marca publicado sin que el transporte haya aceptado el envío; si el proceso muere antes, sigue pendiente.

## 9. Identidad estable del mensaje (idempotencia del consumidor)

- `runtime_outbox.id` es el identificador estable del mensaje (derivado de la operación, no del intento).
- El consumidor llama `processIncoming(id, apply)`; el inbox registra `id` y aplica el efecto una sola vez aunque el mensaje se entregue N veces.
- El transporte debe preservar `id` entre reenvíos (cabecera `message-id`).

## 10. Plan de pruebas (para la futura implementación)

| Prueba | Escenario | Esperado |
|---|---|---|
| Claim concurrente | 2 publicadores, 1 mensaje | solo uno lo reclama (`SKIP LOCKED`) |
| Claim múltiple | 2 publicadores, N mensajes | reparto sin duplicados |
| Lease vigente | publicador B intenta reclamar mientras A tiene lease | B no lo obtiene |
| Lease vencido | A cae, pasa el lease | B lo reclama |
| Fencing | A (obsoleto) intenta `markPublished` | falla; B sí puede |
| Fallo + backoff | publish lanza | `next_attempt_ms` futuro; no se reclama antes |
| Intento al reclamar | caída tras claim | `attempts` incrementado |
| Dead-letter | `attempts >= max` | no se reclama; inspeccionable |
| Dedupe consumidor | misma entrega 2 veces | efecto una sola vez |
| Aislamiento de mundos | mismo id en 2 mundos | independientes |

## 11. Lo que esta misión entrega y lo que no

- **Entrega:** este diseño, invariantes y plan de pruebas.
- **No entrega:** implementación en `worker.ts`/`postgres.ts` ni migración aplicada. El runtime actual sigue con `drainOutbox` sin lease; la protección real hoy es el dedupe del consumidor (verificado en `h-outbox-crash`, doc 62).
