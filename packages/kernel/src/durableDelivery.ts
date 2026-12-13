import { PostgresRuntimeStore, type SqlClient, type EventRecord } from '@nemesis/runtime';

export interface DeliveryKey {
  world: string;
  event: string;
  consumer: string;
}
export interface DeliveryLease extends DeliveryKey {
  fence: string;
}
const identity = (key: DeliveryKey) => [key.world, key.event, key.consumer];
const match = `world_id=$1 AND event_id=$2 AND consumer_id=$3`;
const held = `${match} AND state='CLAIMED' AND fence=$4 AND lease_until>clock_timestamp()`;

/** Dedicated connection. Only enqueue joins the caller’s runtime transaction. */
export class DurableDelivery {
  private readonly runtime: PostgresRuntimeStore;
  constructor(private readonly db: SqlClient) {
    this.runtime = new PostgresRuntimeStore(db);
  }

  async enqueueInRuntimeTransaction(
    world: string,
    record: EventRecord,
    consumers: readonly string[],
  ): Promise<void> {
    const stored = await this.db.query(
      'SELECT 1 FROM runtime_events WHERE world_id=$1 AND id=$2 AND hash=$3',
      [world, record.id, record.hash],
    );
    if (!stored.rows.length) throw new Error('Evento incompatible');
    await this.db.query(
      `INSERT INTO runtime_event_deliveries(world_id,event_id,consumer_id)
        SELECT $1,$2,consumer FROM unnest($3::text[]) AS consumer ON CONFLICT DO NOTHING`,
      [world, record.id, consumers],
    );
  }

  async claim(key: DeliveryKey, leaseMs: number): Promise<DeliveryLease | null> {
    if (!Number.isSafeInteger(leaseMs) || leaseMs < 1 || leaseMs > 300000)
      throw new RangeError('Duración de concesión inválida');
    const { rows } = await this.db.query(
      `UPDATE runtime_event_deliveries SET
      state=CASE WHEN attempts=5 THEN 'DEAD_LETTER' ELSE 'CLAIMED' END,
      lease_until=CASE WHEN attempts<5 THEN clock_timestamp()+$4::integer*interval '1 millisecond' END,
      attempts=least(5,attempts+1), fence=fence+1
      WHERE ${match} AND ((state IN ('PENDING','FAILED') AND available_at<=clock_timestamp())
        OR (state='CLAIMED' AND lease_until<=clock_timestamp())) RETURNING state,fence::text`,
      [...identity(key), leaseMs],
    );
    const row = rows[0] as { state: string; fence: string } | undefined;
    return row?.state === 'CLAIMED' ? { ...key, fence: row.fence } : null;
  }

  async fail(lease: DeliveryLease): Promise<boolean> {
    const result = await this.db.query(
      `UPDATE runtime_event_deliveries SET
      state=CASE WHEN attempts=5 THEN 'DEAD_LETTER' ELSE 'FAILED' END,
      available_at=clock_timestamp() + (attempts*attempts)*interval '1 second', lease_until=NULL
      WHERE ${held} RETURNING event_id`,
      [...identity(lease), lease.fence],
    );
    return result.rows.length === 1;
  }

  /** Maintenance only: a stale operator request cannot reopen a later failure. */
  async recoverDeadLetter(dead: DeliveryLease, reason: string): Promise<boolean> {
    if (!reason.trim() || reason.length > 500) throw new Error('Motivo inválido');
    const result = await this.db.query(
      `WITH recovered AS (
         UPDATE runtime_event_deliveries SET state='PENDING', attempts=0,
           available_at=clock_timestamp(), fence=fence+1
         WHERE ${match} AND state='DEAD_LETTER' AND fence=$4
         RETURNING world_id,event_id,consumer_id
       ) INSERT INTO runtime_delivery_recovery(world_id,event_id,consumer_id,dead_fence,reason)
         SELECT world_id,event_id,consumer_id,$4,$5 FROM recovered RETURNING event_id`,
      [...identity(dead), dead.fence, reason.trim()],
    );
    return result.rows.length === 1;
  }

  /** Only effects written through this connection can be atomic with the receipt. */
  async settle(
    lease: DeliveryLease,
    apply: (
      db: SqlClient,
      event: Pick<EventRecord, 'id' | 'type' | 'version' | 'producer' | 'payload'>,
    ) => Promise<void>,
  ): Promise<void> {
    const params = [...identity(lease), lease.fence];
    await this.runtime.transaction(async () => {
      const locked = await this.db.query(
        `SELECT 1 FROM runtime_event_deliveries WHERE ${held} FOR UPDATE`,
        params,
      );
      if (!locked.rows.length) throw new Error('Concesión perdida');
      const event = await this.db.query(
        `SELECT id,type,version,producer,payload FROM runtime_events WHERE world_id=$1 AND id=$2`,
        params.slice(0, 2),
      );
      if (!event.rows.length) throw new Error('Evento ausente');
      await apply(this.db, event.rows[0] as Parameters<typeof apply>[1]);
      const result = await this.db.query(
        `UPDATE runtime_event_deliveries SET state='PROCESSED',processed_at=clock_timestamp(),lease_until=NULL WHERE ${held} RETURNING event_id`,
        params,
      );
      if (!result.rows.length) throw new Error('Concesión perdida');
    });
  }
}

/** Opt-in store for DurableWorker. The existing worker owns the transaction. */
export class RoutedRuntimeStore extends PostgresRuntimeStore {
  readonly #delivery: DurableDelivery;
  #active = false;
  constructor(
    client: SqlClient,
    private readonly routes: readonly { type: string; version: number; consumer: string }[],
  ) {
    super(client);
    this.#delivery = new DurableDelivery(client);
  }

  override async transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (this.#active) throw new Error('Conexión ocupada');
    this.#active = true;
    try {
      return await super.transaction(fn);
    } finally {
      this.#active = false;
    }
  }

  override async appendEvents(world: string, records: readonly EventRecord[]): Promise<number> {
    if (!this.#active) throw new Error('Se requiere la transacción del runtime');
    const count = await super.appendEvents(world, records);
    for (const record of records) {
      const routes = this.routes.filter((r) => r.type === record.type);
      if (!routes.length) continue;
      const consumers = routes.filter((r) => r.version === record.version).map((r) => r.consumer);
      if (!consumers.length) throw new Error('Versión de evento no registrada');
      const p = record.payload;
      if (
        !p ||
        typeof p !== 'object' ||
        Array.isArray(p) ||
        !('correlationId' in p) ||
        !('causationId' in p) ||
        typeof p['correlationId'] !== 'string' ||
        !p['correlationId'].trim() ||
        !(
          p['causationId'] === null ||
          (typeof p['causationId'] === 'string' && p['causationId'].trim())
        )
      )
        throw new Error('Falta causalidad del evento');
      await this.#delivery.enqueueInRuntimeTransaction(world, record, consumers);
    }
    return count;
  }
}

/** Only explicitly registered projections may touch deliveries; no global worker switch. */
export function createProjectionConsumer(
  db: SqlClient,
  route: Readonly<{ type: string; version: number; consumer: string }>,
  apply: Parameters<DurableDelivery['settle']>[1],
) {
  const { type, version, consumer } = route;
  if (!type.trim() || !consumer.trim() || !Number.isSafeInteger(version) || version < 1)
    throw new Error('Ruta de consumidor inválida');
  const deliveries = new DurableDelivery(db);
  return async (world: string, leaseMs: number): Promise<boolean> => {
    // Discovery is advisory. Only the conditional claim below grants a lease.
    const { rows } = await db.query(
      `SELECT d.event_id FROM runtime_event_deliveries d
      JOIN runtime_events e ON (e.world_id,e.id)=(d.world_id,d.event_id)
      WHERE d.world_id=$1 AND d.consumer_id=$2 AND e.type=$3 AND e.version=$4
      AND ((d.state IN ('PENDING','FAILED') AND d.available_at<=clock_timestamp()) OR
        (d.state='CLAIMED' AND d.lease_until<=clock_timestamp()))
      ORDER BY e.sequence LIMIT 1`,
      [world, consumer, type, version],
    );
    const row = rows[0] as { event_id: string } | undefined;
    if (!row) return false;
    const lease = await deliveries.claim({ world, event: row.event_id, consumer }, leaseMs);
    if (!lease) return false;
    try {
      await deliveries.settle(lease, async (tx, event) => {
        if (event.type !== type || event.version !== version) throw new Error('Ruta incompatible');
        await apply(tx, event);
      });
    } catch (error) {
      await deliveries.fail(lease);
      throw error;
    }
    return true;
  };
}
