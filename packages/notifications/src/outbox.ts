/**
 * Publicador de eventos de notificación.
 *
 * El dominio lo invoca con **su propio** `PoolClient` dentro de la misma
 * transacción que confirma la operación. La clave de deduplicación es única por
 * mundo: reintentar la operación no crea un segundo evento y, por tanto, no
 * puede crear una segunda notificación.
 */
import type {
  NotificationEventDraft,
  NotificationEventPort,
  NotificationQueryable,
} from './types.js';

const EVENT_TYPE_PATTERN = /^[a-z][a-z0-9]*(?:\.[a-z0-9_]+)+$/;
const DEDUPE_KEY_PATTERN = /^[\w:./@-]{1,200}$/;

export class NotificationEventPublisher implements NotificationEventPort {
  async publish(queryable: NotificationQueryable, draft: NotificationEventDraft): Promise<boolean> {
    if (!EVENT_TYPE_PATTERN.test(draft.eventType)) {
      throw new Error(`tipo de evento de notificación inválido: ${draft.eventType}`);
    }
    if (!DEDUPE_KEY_PATTERN.test(draft.dedupeKey)) {
      throw new Error('clave de deduplicación de notificación inválida');
    }
    if (draft.worldId.length === 0 || draft.worldId.length > 64) {
      throw new Error('mundo inválido para el evento de notificación');
    }
    const result = await queryable.query(
      `INSERT INTO notification_event
         (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload, occurred_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, COALESCE($7::timestamptz, now()))
       ON CONFLICT (world_id, dedupe_key) DO NOTHING`,
      [
        draft.worldId,
        draft.eventType,
        draft.actorId ?? null,
        draft.aggregateId ?? null,
        draft.dedupeKey,
        JSON.stringify(draft.payload),
        draft.occurredAt?.toISOString() ?? null,
      ],
    );
    return (result.rowCount ?? 0) > 0;
  }
}

/** Implementación nula para pruebas y composiciones sin notificaciones. */
export const NOOP_NOTIFICATION_EVENT_PORT: NotificationEventPort = {
  async publish() {
    return false;
  },
};
