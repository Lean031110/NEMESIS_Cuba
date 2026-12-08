import { canonicalJson, type JsonValue, type SqlClient } from '@nemesis/runtime';
import {
  EventBusError,
  type DeliveryClaim,
  type DeliveryConfirmation,
  type DeliveryFailure,
  type DeliveryFailureOutcome,
  type EventDelivery,
  type EventDeliveryStore,
  type KernelEvent,
} from './eventBus.js';

interface Row {
  [key: string]: unknown;
}

const integer = (value: unknown, label: string): number => {
  const result = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(result)) throw new EventBusError(`${label} inválido`);
  return result;
};

const optionalString = (value: unknown): string | undefined =>
  value === null || value === undefined ? undefined : String(value);
const optionalNumber = (value: unknown, label: string): number | undefined =>
  value === null || value === undefined ? undefined : integer(value, label);

/** Adaptador durable. El caller debe usar una conexión dedicada dentro de su transacción. */
export class PostgresEventDeliveryStore implements EventDeliveryStore {
  constructor(
    private readonly client: SqlClient,
    private readonly worldId: string,
  ) {
    if (worldId.trim().length === 0) throw new EventBusError('el mundo no puede estar vacío');
  }

  async registerEvent(event: KernelEvent): Promise<void> {
    const existing = await this.client.query(
      'SELECT type, version, producer, payload FROM runtime_events WHERE world_id = $1 AND id = $2',
      [this.worldId, event.eventId],
    );
    const row = existing.rows[0] as Row | undefined;
    if (!row)
      throw new EventBusError(
        `el evento ${event.eventId} no existe en runtime_events de ${this.worldId}`,
      );
    if (
      String(row.type) !== event.type ||
      integer(row.version, 'version') !== event.version ||
      String(row.producer) !== event.producer ||
      canonicalJson(row.payload as JsonValue) !== canonicalJson(event.payload as JsonValue)
    ) {
      throw new EventBusError(`el evento ${event.eventId} no coincide con runtime_events`);
    }
    const result = await this.client.query(
      `UPDATE runtime_events
          SET aggregate_id = $3,
              aggregate_version = $4,
              occurred_at = $5::timestamptz,
              correlation_id = $6,
              causation_id = $7,
              visibility = $8
        WHERE world_id = $1 AND id = $2
        RETURNING id`,
      [
        this.worldId,
        event.eventId,
        event.aggregateId,
        event.aggregateVersion,
        event.occurredAt,
        event.correlationId,
        event.causationId,
        event.visibility,
      ],
    );
    if (result.rows.length !== 1)
      throw new EventBusError(`no se pudieron registrar los metadatos del evento ${event.eventId}`);
  }

  async getEvent(eventId: string): Promise<KernelEvent | undefined> {
    const result = await this.client.query(
      `SELECT id, type, version, aggregate_id, aggregate_version, occurred_at,
              correlation_id, causation_id, producer, visibility, payload
         FROM runtime_events
        WHERE world_id = $1 AND id = $2 AND aggregate_id IS NOT NULL`,
      [this.worldId, eventId],
    );
    const row = result.rows[0] as Row | undefined;
    return row ? this.eventFromRow(row) : undefined;
  }

  async listEvents(): Promise<readonly KernelEvent[]> {
    const result = await this.client.query(
      `SELECT id, type, version, aggregate_id, aggregate_version, occurred_at,
              correlation_id, causation_id, producer, visibility, payload
         FROM runtime_events
        WHERE world_id = $1 AND aggregate_id IS NOT NULL
        ORDER BY sequence ASC`,
      [this.worldId],
    );
    return result.rows.map((row) => this.eventFromRow(row as Row));
  }

  async get(eventId: string, consumer: string): Promise<EventDelivery | undefined> {
    const result = await this.client.query(
      'SELECT * FROM runtime_event_deliveries WHERE world_id = $1 AND event_id = $2 AND consumer_id = $3',
      [this.worldId, eventId, consumer],
    );
    const row = result.rows[0] as Row | undefined;
    return row ? this.deliveryFromRow(row) : undefined;
  }

  async claim(input: DeliveryClaim): Promise<EventDelivery | undefined> {
    const result = await this.client.query(
      `INSERT INTO runtime_event_deliveries
         (world_id, event_id, consumer_id, state, attempts, lease_owner, lease_token, lease_until_ms, next_attempt_ms)
       VALUES ($1, $2, $3, 'CLAIMED', 1, $4, $5, $6, $7)
       ON CONFLICT (world_id, event_id, consumer_id) DO UPDATE
          SET state = 'CLAIMED',
              attempts = runtime_event_deliveries.attempts + 1,
              lease_owner = EXCLUDED.lease_owner,
              lease_token = EXCLUDED.lease_token,
              lease_until_ms = EXCLUDED.lease_until_ms,
              updated_at = now()
        WHERE (runtime_event_deliveries.state IN ('PENDING', 'FAILED')
           OR (runtime_event_deliveries.state = 'CLAIMED' AND runtime_event_deliveries.lease_until_ms <= $7))
          AND runtime_event_deliveries.next_attempt_ms <= $7
       RETURNING *`,
      [
        this.worldId,
        input.eventId,
        input.consumer,
        input.owner,
        input.token,
        input.nowMs + input.leaseMs,
        input.nowMs,
      ],
    );
    const row = result.rows[0] as Row | undefined;
    return row ? this.deliveryFromRow(row) : undefined;
  }

  async confirm(input: DeliveryConfirmation): Promise<boolean> {
    const result = await this.client.query(
      `UPDATE runtime_event_deliveries
          SET state = 'PROCESSED', processed_at = $5::timestamptz,
              lease_owner = NULL, lease_token = NULL, lease_until_ms = NULL, updated_at = now()
        WHERE world_id = $1 AND event_id = $2 AND consumer_id = $3
          AND state = 'CLAIMED' AND lease_owner = $4 AND lease_token = $6
        RETURNING event_id`,
      [this.worldId, input.eventId, input.consumer, input.owner, input.processedAt, input.token],
    );
    return result.rows.length === 1;
  }

  async fail(input: DeliveryFailure): Promise<DeliveryFailureOutcome> {
    const result = await this.client.query(
      `UPDATE runtime_event_deliveries
          SET state = CASE WHEN attempts >= $7 THEN 'DEAD_LETTER' ELSE 'FAILED' END,
              next_attempt_ms = CASE WHEN attempts >= $7 THEN next_attempt_ms ELSE $5 END,
              last_error = $6,
              lease_owner = NULL, lease_token = NULL, lease_until_ms = NULL, updated_at = now()
        WHERE world_id = $1 AND event_id = $2 AND consumer_id = $3
          AND state = 'CLAIMED' AND lease_owner = $4 AND lease_token = $8
        RETURNING state`,
      [
        this.worldId,
        input.eventId,
        input.consumer,
        input.owner,
        input.nextAttemptMs,
        input.error,
        input.maxAttempts,
        input.token,
      ],
    );
    if (result.rows.length !== 1) return 'LOST';
    return (result.rows[0] as Row).state === 'DEAD_LETTER' ? 'DEAD_LETTER' : 'RETRY';
  }

  async recoverExpired(nowMs: number): Promise<number> {
    const result = await this.client.query(
      `UPDATE runtime_event_deliveries
          SET state = 'FAILED', last_error = COALESCE(last_error, 'lease expirado'),
              lease_owner = NULL, lease_token = NULL, lease_until_ms = NULL, updated_at = now()
        WHERE world_id = $1 AND state = 'CLAIMED' AND lease_until_ms <= $2
        RETURNING event_id`,
      [this.worldId, nowMs],
    );
    return result.rows.length;
  }

  async pending(eventId?: string): Promise<readonly EventDelivery[]> {
    const result = await this.client.query(
      `SELECT * FROM runtime_event_deliveries
        WHERE world_id = $1 AND state IN ('PENDING', 'FAILED', 'CLAIMED')
          AND ($2::text IS NULL OR event_id = $2)
        ORDER BY next_attempt_ms ASC, event_id ASC, consumer_id ASC`,
      [this.worldId, eventId ?? null],
    );
    return result.rows.map((row) => this.deliveryFromRow(row as Row));
  }

  async list(eventId?: string): Promise<readonly EventDelivery[]> {
    const result = await this.client.query(
      `SELECT * FROM runtime_event_deliveries
        WHERE world_id = $1 AND ($2::text IS NULL OR event_id = $2)
        ORDER BY event_id ASC, consumer_id ASC`,
      [this.worldId, eventId ?? null],
    );
    return result.rows.map((row) => this.deliveryFromRow(row as Row));
  }

  private eventFromRow(row: Row): KernelEvent {
    return {
      eventId: String(row.id),
      type: String(row.type),
      version: integer(row.version, 'version'),
      aggregateId: String(row.aggregate_id),
      aggregateVersion: integer(row.aggregate_version, 'aggregate_version'),
      occurredAt: new Date(String(row.occurred_at)).toISOString(),
      correlationId: String(row.correlation_id),
      causationId: optionalString(row.causation_id) ?? null,
      producer: String(row.producer),
      visibility: String(row.visibility) as KernelEvent['visibility'],
      payload: row.payload,
    };
  }

  private deliveryFromRow(row: Row): EventDelivery {
    const leaseUntilMs = optionalNumber(row.lease_until_ms, 'lease_until_ms');
    return {
      eventId: String(row.event_id),
      consumer: String(row.consumer_id),
      state: String(row.state) as EventDelivery['state'],
      attempts: integer(row.attempts, 'attempts'),
      nextAttemptMs: integer(row.next_attempt_ms, 'next_attempt_ms'),
      createdAt: new Date(String(row.created_at)).toISOString(),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
      ...(optionalString(row.lease_owner) ? { leaseOwner: String(row.lease_owner) } : {}),
      ...(optionalString(row.lease_token) ? { leaseToken: String(row.lease_token) } : {}),
      ...(leaseUntilMs === undefined ? {} : { leaseUntilMs }),
      ...(optionalString(row.last_error) ? { lastError: String(row.last_error) } : {}),
      ...(row.processed_at === null || row.processed_at === undefined
        ? {}
        : { processedAt: new Date(String(row.processed_at)).toISOString() }),
    };
  }
}
