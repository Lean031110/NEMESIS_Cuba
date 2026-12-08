import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import type { SqlClient } from '@nemesis/runtime';
import { PostgresEventDeliveryStore, type KernelEvent } from './index.js';

const schema = (name: string): string =>
  readFileSync(new URL(`../../../db/migrations/${name}`, import.meta.url), 'utf8');

const event: KernelEvent<{ value: number }> = {
  eventId: 'evt-pg-1',
  type: 'test.persisted',
  version: 1,
  aggregateId: 'aggregate-1',
  aggregateVersion: 1,
  occurredAt: '2026-12-08T14:00:00.000Z',
  correlationId: 'corr-pg-1',
  causationId: null,
  producer: 'test',
  visibility: 'internal',
  payload: { value: 1 },
};

async function prepare(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(
    `${schema('0001_runtime_core.sql')}\n${schema('0002_outbox_durable_lease.sql')}\n${schema('0003_kernel_event_deliveries.sql')}`,
  );
  await db.query(
    `INSERT INTO runtime_world (id, tick, epoch_ms, tick_ms, seed, state_hash, state) VALUES ('world-test', 0, 0, 1000, 'seed', repeat('0', 64), '{}'::jsonb)`,
  );
  await db.query(
    `INSERT INTO runtime_events (world_id, sequence, id, type, version, producer, tick, payload, idempotency_key, previous_hash, hash) VALUES ('world-test', 1, $1, $2, 1, 'test', 0, $3::jsonb, $1, repeat('0', 64), repeat('1', 64))`,
    [event.eventId, event.type, JSON.stringify(event.payload)],
  );
  return db;
}

const clientFor = (db: PGlite): SqlClient => ({
  query: async (text, params) => {
    const result = await db.query(text, params === undefined ? undefined : [...params]);
    return { rows: result.rows };
  },
  exec: async (text) => {
    await db.exec(text);
  },
});

describe('PostgresEventDeliveryStore — PGlite', () => {
  it('persiste entregas independientes y aplica fencing después de expirar un lease', async () => {
    const db = await prepare();
    const store = new PostgresEventDeliveryStore(clientFor(db), 'world-test');
    await store.registerEvent(event);
    expect(await store.getEvent(event.eventId)).toMatchObject({
      eventId: event.eventId,
      aggregateId: event.aggregateId,
      correlationId: event.correlationId,
    });

    const first = await store.claim({
      eventId: event.eventId,
      consumer: 'consumer-a',
      owner: 'worker-a',
      token: 'token-a',
      nowMs: 100,
      leaseMs: 10,
    });
    const other = await store.claim({
      eventId: event.eventId,
      consumer: 'consumer-b',
      owner: 'worker-b',
      token: 'token-b',
      nowMs: 100,
      leaseMs: 10,
    });
    expect(first?.state).toBe('CLAIMED');
    expect(other?.state).toBe('CLAIMED');
    expect(
      await store.confirm({
        eventId: event.eventId,
        consumer: 'consumer-a',
        owner: 'worker-a',
        token: 'token-a',
        processedAt: '2026-12-08T14:00:01.000Z',
      }),
    ).toBe(true);
    expect(
      await store.confirm({
        eventId: event.eventId,
        consumer: 'consumer-b',
        owner: 'worker-a',
        token: 'token-a',
        processedAt: '2026-12-08T14:00:01.000Z',
      }),
    ).toBe(false);

    expect(await store.recoverExpired(111)).toBe(1);
    const reclaimed = await store.claim({
      eventId: event.eventId,
      consumer: 'consumer-b',
      owner: 'worker-c',
      token: 'token-c',
      nowMs: 111,
      leaseMs: 10,
    });
    expect(reclaimed?.leaseToken).toBe('token-c');
    expect(
      await store.confirm({
        eventId: event.eventId,
        consumer: 'consumer-b',
        owner: 'worker-b',
        token: 'token-b',
        processedAt: '2026-12-08T14:00:02.000Z',
      }),
    ).toBe(false);
    expect(
      await store.confirm({
        eventId: event.eventId,
        consumer: 'consumer-b',
        owner: 'worker-c',
        token: 'token-c',
        processedAt: '2026-12-08T14:00:02.000Z',
      }),
    ).toBe(true);
    expect((await store.list(event.eventId)).map((delivery) => delivery.consumer).sort()).toEqual([
      'consumer-a',
      'consumer-b',
    ]);
    await db.close();
  });

  it('rechaza registrar un evento que no existe en el historial canónico', async () => {
    const db = await prepare();
    const store = new PostgresEventDeliveryStore(clientFor(db), 'world-test');
    await expect(store.registerEvent({ ...event, eventId: 'missing' })).rejects.toThrow(
      /no existe en runtime_events/,
    );
    await db.close();
  });
});
