import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

import {
  EventError,
  EventLog,
  Inbox,
  Outbox,
  RuntimeEngine,
  RuntimeError,
  RngStream,
  advanceClock,
  canonicalJson,
  clockToUtcMs,
  createJob,
  createWorldClock,
  dueJobs,
  formatHavana,
  formatUtc,
  hashJson,
  havanaOffsetMinutes,
  claimJob,
  completeJob,
  failJob,
  PostgresRuntimeStore,
  applySchema,
  OptimisticConcurrencyError,
  type JobContext,
  type PersistedRuntimeState,
  type ScheduledJob,
  type SqlClient,
} from '../index.js';

const SCHEMA_SQL = readFileSync(new URL('../../../../db/migrations/0001_runtime_core.sql', import.meta.url), 'utf8');
const OUTBOX_LEASE_SQL = readFileSync(
  new URL('../../../../db/migrations/0002_outbox_durable_lease.sql', import.meta.url),
  'utf8',
);
const KERNEL_DELIVERIES_SQL = readFileSync(
  new URL('../../../../db/migrations/0003_kernel_event_deliveries.sql', import.meta.url),
  'utf8',
);

describe('reloj del mundo', () => {
  it('avanza por ticks sin mutar el reloj original', () => {
    const clock = createWorldClock({ tickMs: 60_000 });
    const next = advanceClock(clock, 90);

    expect(clock.tick).toBe(0);
    expect(next.tick).toBe(90);
    expect(clockToUtcMs(next) - clockToUtcMs(clock)).toBe(90 * 60_000);
  });

  it('presenta UTC y La Habana de forma estable', () => {
    const clock = advanceClock(createWorldClock({ tickMs: 3_600_000 }), 5);

    expect(formatUtc(clock)).toBe('2026-01-01T05:00:00');
    // Enero en La Habana es UTC-5.
    expect(formatHavana(clock)).toBe('2026-01-01T00:00:00');
    expect(havanaOffsetMinutes(clock)).toBe(-300);
  });

  it('rechaza ticks y duraciones inválidas', () => {
    expect(() => createWorldClock({ tickMs: 0 })).toThrow();
    expect(() => createWorldClock({ tickMs: 1.5 })).toThrow();
    expect(() => advanceClock(createWorldClock(), -1)).toThrow();
  });
});

describe('RNG determinista por streams', () => {
  it('reproduce la misma secuencia con la misma semilla', () => {
    const a = RngStream.create('seed-1', 'market');
    const b = RngStream.create('seed-1', 'market');
    const drawsA = Array.from({ length: 8 }, () => a.nextUint32());

    expect(drawsA).toEqual(Array.from({ length: 8 }, () => b.nextUint32()));
  });

  it('separa streams: uno nuevo no altera la secuencia de otro', () => {
    const base = RngStream.create('seed-1', 'market');
    const withExtra = RngStream.create('seed-1', 'market');
    RngStream.create('seed-1', 'logistics').nextUint32();

    expect(withExtra.nextUint32()).toBe(base.nextUint32());
  });

  it('restaura el estado exacto desde un snapshot', () => {
    const stream = RngStream.create('seed-2', 'households');
    stream.nextUint32();
    stream.nextUint32();
    const snapshot = stream.snapshot();
    const expected = [stream.nextUint32(), stream.nextUint32()];

    const restored = RngStream.fromSnapshot(snapshot);
    expect([restored.nextUint32(), restored.nextUint32()]).toEqual(expected);
    expect(restored.draws).toBe(snapshot.draws + 2);
  });

  it('nextInt permanece dentro del rango y nextBool respeta los extremos', () => {
    const stream = RngStream.create('seed-3', 'misc');
    for (let index = 0; index < 500; index += 1) {
      const value = stream.nextInt(3, 7);
      expect(value).toBeGreaterThanOrEqual(3);
      expect(value).toBeLessThanOrEqual(7);
    }
    expect(stream.nextBool(0)).toBe(false);
    expect(stream.nextBool(1)).toBe(true);
  });
});

describe('hash canónico', () => {
  it('ignora el orden de claves y rechaza números no enteros', () => {
    expect(canonicalJson({ b: 1, a: [{ y: 2, x: 1 }] })).toBe(
      canonicalJson({ a: [{ x: 1, y: 2 }], b: 1 }),
    );
    expect(hashJson({ a: 1 })).toBe(hashJson({ a: 1 }));
    expect(() => hashJson({ a: 1.5 })).toThrow();
  });
});

describe('eventos y mensajería', () => {
  it('encadena hashes y detecta manipulación', () => {
    const log = new EventLog();
    const first = log.append({
      type: 'world.started',
      version: 1,
      producer: 'runtime',
      tick: 0,
      payload: { seed: 'x' },
      idempotencyKey: 'world-started',
    });
    log.append({
      type: 'world.ticked',
      version: 1,
      producer: 'runtime',
      tick: 1,
      payload: { tick: 1 },
      idempotencyKey: 'tick-1',
    });

    expect(first.duplicate).toBe(false);
    expect(log.verify()).toBeNull();
    expect(log.records[1]?.previousHash).toBe(log.records[0]?.hash);

    const tampered = log.records.map((record, index) =>
      index === 0 ? { ...record, payload: { seed: 'y' } } : record,
    );
    const broken = new EventLog();
    expect(() => broken.load(tampered)).toThrow();
  });

  it('deduplica por clave de idempotencia sin avanzar la secuencia', () => {
    const log = new EventLog();
    const draft = {
      type: 'payroll.paid',
      version: 1,
      producer: 'treasury',
      tick: 4,
      payload: { amount: 100 },
      idempotencyKey: 'payroll-4',
    } as const;

    const first = log.append(draft);
    const second = log.append(draft);

    expect(second.duplicate).toBe(true);
    expect(second.record.sequence).toBe(first.record.sequence);
    expect(log.length).toBe(1);
  });

  it('el inbox aplica una sola vez un mensaje repetido', () => {
    const inbox = new Inbox();
    expect(inbox.accept('msg-1')).toBe(true);
    expect(inbox.accept('msg-1')).toBe(false);
  });

  it('el outbox deduplica y registra publicación e intentos', () => {
    const outbox = new Outbox();
    const message = outbox.enqueue({
      topic: 'events',
      payload: { a: 1 },
      createdAtMs: 1000,
      dedupeKey: 'out-1',
    });
    const duplicate = outbox.enqueue({
      topic: 'events',
      payload: { a: 1 },
      createdAtMs: 1000,
      dedupeKey: 'out-1',
    });

    expect(duplicate.id).toBe(message.id);
    // La misma clave con otro contenido es un error de programación, no un dedupe.
    expect(() =>
      outbox.enqueue({
        topic: 'events',
        payload: { a: 2 },
        createdAtMs: 1000,
        dedupeKey: 'out-1',
      }),
    ).toThrow(EventError);
    expect(outbox.pending()).toHaveLength(1);
    outbox.fail(message.id);
    expect(outbox.pending()[0]?.attempts).toBe(1);
    outbox.markPublished(message.id, 2000);
    expect(outbox.pending()).toHaveLength(0);
  });
});

describe('scheduler durable', () => {
  const baseJob = createJob({
    id: 'job-a',
    subsystem: 'production',
    handler: 'runLine',
    runAtTick: 10,
    payload: { line: 1 },
    dedupeKey: 'production-line-1',
  });

  it('no ejecuta antes del tick programado', () => {
    expect(dueJobs([baseJob], 9, 0)).toHaveLength(0);
    expect(dueJobs([baseJob], 10, 0)).toHaveLength(1);
  });

  it('ordena por tick, prioridad y id', () => {
    const low = createJob({
      id: 'b',
      subsystem: 's',
      handler: 'h',
      runAtTick: 5,
      priority: 0,
      payload: {},
      dedupeKey: 'b',
    });
    const high = createJob({
      id: 'a',
      subsystem: 's',
      handler: 'h',
      runAtTick: 5,
      priority: 9,
      payload: {},
      dedupeKey: 'a',
    });

    expect(dueJobs([low, high], 5, 0).map((job) => job.id)).toEqual(['a', 'b']);
  });

  it('un lease vigente bloquea y un lease vencido recupera', () => {
    const leased = claimJob(baseJob, 'worker-1', 1_000, 5_000);

    expect(dueJobs([leased], 10, 2_000)).toHaveLength(0);
    expect(() => claimJob(leased, 'worker-2', 2_000, 5_000)).toThrow();
    expect(dueJobs([leased], 10, 6_000)).toHaveLength(1);
    expect(claimJob(leased, 'worker-2', 6_000, 5_000).leaseOwner).toBe('worker-2');
  });

  it('reintenta con retraso determinista y termina en dead', () => {
    let job: ScheduledJob = claimJob(baseJob, 'worker-1', 1_000, 5_000);
    job = failJob(job, 'fallo 1');
    expect(job.status).toBe('pending');
    expect(job.runAtTick).toBe(11);
    expect(job.attempts).toBe(1);

    job = claimJob(job, 'worker-1', 2_000, 5_000);
    job = failJob(job, 'fallo 2');
    expect(job.runAtTick).toBe(13);

    job = claimJob(job, 'worker-1', 3_000, 5_000);
    job = failJob(job, 'fallo 3');
    expect(job.status).toBe('dead');
    expect(job.attempts).toBe(3);

    const done = completeJob(claimJob(baseJob, 'worker-1', 1_000, 5_000));
    expect(done.status).toBe('done');
  });
});

describe('motor de ejecución', () => {
  function productionHandlers(log: string[]): Parameters<RuntimeEngine['advance']>[1] {
    return {
      produce: (job: ScheduledJob, ctx: JobContext) => {
        const output = ctx.rng('production').nextInt(10, 20);
        ctx.emit({
          type: 'production.completed',
          version: 1,
          payload: { job: job.id, output },
          key: `production:${job.id}`,
          subject: 'factory-1',
        });
        ctx.publish({
          topic: 'production.completed',
          payload: { output },
          key: `production:${job.id}`,
        });
        log.push(`${job.id}:${output}`);
      },
    };
  }

  it('produce el mismo hash con la misma versión, estado y semilla', () => {
    const run = (): string => {
      const engine = RuntimeEngine.create({ seed: 'determinism' });
      for (let tick = 1; tick <= 10; tick += 1) {
        engine.schedule({
          id: `p-${tick}`,
          subsystem: 'production',
          handler: 'produce',
          runAtTick: tick,
          payload: { tick },
          dedupeKey: `p-${tick}`,
        });
      }
      return engine.advance(10, productionHandlers([])).stateHash;
    };

    expect(run()).toBe(run());
  });

  it('restaurar un checkpoint equivale a ejecución continua', () => {
    const seed = 'checkpoint';
    const cont = RuntimeEngine.create({ seed });
    for (let tick = 1; tick <= 20; tick += 1) {
      cont.schedule({
        id: `p-${tick}`,
        subsystem: 'production',
        handler: 'produce',
        runAtTick: tick,
        payload: { tick },
        dedupeKey: `p-${tick}`,
      });
    }
    cont.advance(20, productionHandlers([]));

    const first = RuntimeEngine.create({ seed });
    for (let tick = 1; tick <= 10; tick += 1) {
      first.schedule({
        id: `p-${tick}`,
        subsystem: 'production',
        handler: 'produce',
        runAtTick: tick,
        payload: { tick },
        dedupeKey: `p-${tick}`,
      });
    }
    first.advance(10, productionHandlers([]));
    for (let tick = 11; tick <= 20; tick += 1) {
      first.schedule({
        id: `p-${tick}`,
        subsystem: 'production',
        handler: 'produce',
        runAtTick: tick,
        payload: { tick },
        dedupeKey: `p-${tick}`,
      });
    }

    const checkpoint = first.checkpoint();
    const resumed = RuntimeEngine.restore(checkpoint);
    first.advance(10, productionHandlers([]));
    resumed.advance(10, productionHandlers([]));

    expect(resumed.stateHash()).toBe(first.stateHash());
    expect(cont.stateHash()).toBe(first.stateHash());
    expect(resumed.events.map((event) => event.hash)).toEqual(cont.events.map((event) => event.hash));
  });

  it('rechaza un checkpoint manipulado', () => {
    const engine = RuntimeEngine.create({ seed: 'tamper' });
    const checkpoint = engine.checkpoint();
    const corrupted = {
      ...checkpoint,
      state: { ...checkpoint.state, applied: ['inyectado'] },
    };

    expect(() => RuntimeEngine.restore(corrupted)).toThrow(RuntimeError);
  });

  it('un reintento no duplica el efecto del trabajo', () => {
    const executions: string[] = [];
    let failures = 0;
    const handlers = {
      flaky: (_job: ScheduledJob, ctx: JobContext) => {
        ctx.emit({
          type: 'flaky.ran',
          version: 1,
          payload: { attempt: failures },
          key: 'flaky-effect',
        });
        if (failures < 2) {
          failures += 1;
          throw new Error('fallo simulado');
        }
        executions.push('ok');
      },
    };

    const engine = RuntimeEngine.create({ seed: 'retry' });
    engine.schedule({
      id: 'flaky-1',
      subsystem: 'test',
      handler: 'flaky',
      runAtTick: 1,
      payload: {},
      dedupeKey: 'flaky-1',
      maxAttempts: 3,
    });

    const report = engine.advance(10, handlers);

    expect(report.failed).toBe(2);
    expect(executions).toEqual(['ok']);
    expect(engine.events.filter((event) => event.type === 'flaky.ran')).toHaveLength(1);
    expect(engine.pendingOutbox()).toHaveLength(0);
  });

  it('revierte eventos, RNG y outbox cuando el handler falla', () => {
    const engine = RuntimeEngine.create({ seed: 'rollback' });
    let attempt = 0;
    engine.schedule({
      id: 'fail-once',
      subsystem: 'test',
      handler: 'handler',
      runAtTick: 1,
      payload: {},
      dedupeKey: 'fail-once',
      maxAttempts: 2,
    });

    const report = engine.advance(3, {
      handler: (_job, ctx) => {
        attempt += 1;
        ctx.rng('x').nextUint32();
        ctx.emit({ type: 'side.effect', version: 1, payload: {}, key: 'effect' });
        ctx.publish({ topic: 't', payload: {}, key: 'effect' });
        if (attempt === 1) {
          throw new Error('boom');
        }
      },
    });

    expect(report.failed).toBe(1);
    expect(engine.events.filter((event) => event.type === 'side.effect')).toHaveLength(1);
    expect(engine.pendingOutbox()).toHaveLength(1);
  });

  it('marca dead al agotar intentos sin bucle infinito', () => {
    const engine = RuntimeEngine.create({ seed: 'dead' });
    engine.schedule({
      id: 'always-fails',
      subsystem: 'test',
      handler: 'handler',
      runAtTick: 1,
      payload: {},
      dedupeKey: 'always-fails',
      maxAttempts: 2,
    });

    const report = engine.advance(20, {
      handler: () => {
        throw new Error('siempre falla');
      },
    });

    expect(report.dead).toBe(1);
    expect(engine.jobs[0]?.status).toBe('dead');
  });

  it('el país avanza sin jugadores conectados', () => {
    const log: string[] = [];
    const engine = RuntimeEngine.create({ seed: 'offline' });

    for (let tick = 1; tick <= 30; tick += 1) {
      engine.schedule({
        id: `day-${tick}`,
        subsystem: 'production',
        handler: 'produce',
        runAtTick: tick,
        payload: { tick },
        dedupeKey: `day-${tick}`,
      });
    }

    const report = engine.advance(30, productionHandlers(log));

    expect(report.executed).toBe(30);
    expect(report.endTick).toBe(30);
    expect(log).toHaveLength(30);
    expect(engine.pendingJobs()).toHaveLength(0);
  });

  it('impide programar dos trabajos vivos con la misma clave', () => {
    const engine = RuntimeEngine.create({ seed: 'dedupe' });
    engine.schedule({
      id: 'a',
      subsystem: 's',
      handler: 'h',
      runAtTick: 1,
      payload: {},
      dedupeKey: 'same',
    });

    expect(() =>
      engine.schedule({
        id: 'b',
        subsystem: 's',
        handler: 'h',
        runAtTick: 2,
        payload: {},
        dedupeKey: 'same',
      }),
    ).toThrow(RuntimeError);
  });
});

describe('persistencia PostgreSQL (PGlite)', () => {
  async function createStore(): Promise<{ store: PostgresRuntimeStore; db: PGlite }> {
    const db = new PGlite();
    const client: SqlClient = {
      async query(text, params) {
        const result = await db.query(text, params === undefined ? undefined : [...params]);
        return { rows: result.rows };
      },
      async exec(text) {
        await db.exec(text);
      },
    };
    await applySchema(client, SCHEMA_SQL);
    return { store: new PostgresRuntimeStore(client), db };
  }

  it('aplica el esquema y persiste el mundo con versión optimista', async () => {
    const { store, db } = await createStore();
    const engine = RuntimeEngine.create({ seed: 'db' });
    const state = engine.persistedState();

    const first = await store.saveWorld('w1', state, engine.stateHash(), 0);
    expect(first).toBe(1);

    const loaded = await store.loadWorld('w1');
    expect(loaded?.state.seed).toBe('db');
    expect(loaded?.version).toBe(1);

    const second = await store.saveWorld('w1', state, engine.stateHash(), 1);
    expect(second).toBe(2);

    await expect(store.saveWorld('w1', state, engine.stateHash(), 1)).rejects.toBeInstanceOf(
      OptimisticConcurrencyError,
    );

    await db.close();
  });

  it('inserta eventos de forma idempotente y los restaura en orden', async () => {
    const { store, db } = await createStore();
    const engine = RuntimeEngine.create({ seed: 'events' });
    await store.saveWorld('w1', engine.persistedState(), engine.stateHash(), 0);

    engine.schedule({
      id: 'p-1',
      subsystem: 'production',
      handler: 'produce',
      runAtTick: 1,
      payload: {},
      dedupeKey: 'p-1',
    });
    engine.advance(1, {
      produce: (_job, ctx) => {
        ctx.emit({ type: 'production.completed', version: 1, payload: { qty: 3 }, key: 'p-1' });
      },
    });

    const inserted = await store.appendEvents('w1', engine.events);
    const repeated = await store.appendEvents('w1', engine.events);

    expect(inserted).toBe(1);
    expect(repeated).toBe(0);

    const restored = await store.loadEvents('w1');
    expect(restored).toHaveLength(1);
    expect(restored[0]?.hash).toBe(engine.events[0]?.hash);

    await store.saveWorld('w1', engine.persistedState(), engine.stateHash(), 1);
    const world = await store.loadWorld('w1');
    expect(world).not.toBeNull();
    const resumed = RuntimeEngine.restore({
      state: world?.state as PersistedRuntimeState,
      stateHash: world?.stateHash ?? '',
      events: restored,
    });
    expect(resumed.clock.tick).toBe(1);

    await db.close();
  });

  it('aplica el esquema durable del Kernel sin mezclarlo con runtime_events', async () => {
    const db = new PGlite();
    const client: SqlClient = {
      async query(text, params) {
        const result = await db.query(text, params === undefined ? undefined : [...params]);
        return { rows: result.rows };
      },
      async exec(text) {
        await db.exec(text);
      },
    };

    await applySchema(client, SCHEMA_SQL);
    await applySchema(client, OUTBOX_LEASE_SQL);
    await applySchema(client, KERNEL_DELIVERIES_SQL);
    await db.query(
      `INSERT INTO runtime_world (id, tick, epoch_ms, tick_ms, seed, state_hash, state)
       VALUES ('kernel-test', 0, 0, 1000, 'seed', repeat('a', 64), '{}'::jsonb)`,
    );
    await db.query(
      `INSERT INTO kernel_events (
         world_id, event_id, type, version, aggregate_id, aggregate_version,
         occurred_at, correlation_id, producer, visibility, payload
       ) VALUES (
         'kernel-test', 'evt-1', 'energy.available', 1, 'grid', 1,
         '2026-01-01T00:00:00Z', 'corr-1', 'energy', 'internal', '{}'::jsonb
       )`,
    );
    await db.query(
      `INSERT INTO kernel_event_deliveries
         (world_id, event_id, consumer, state, attempts, claimed_at)
       VALUES ('kernel-test', 'evt-1', 'factory', 'CLAIMED', 1, now())`,
    );

    const result = await db.query<{ state: string; consumer: string }>(
      `SELECT state, consumer
         FROM kernel_event_deliveries
        WHERE world_id = 'kernel-test' AND event_id = 'evt-1'`,
    );
    expect(result.rows).toEqual([{ state: 'CLAIMED', consumer: 'factory' }]);
    await expect(
      db.query(
        `INSERT INTO kernel_event_deliveries
           (world_id, event_id, consumer, state, attempts)
         VALUES ('kernel-test', 'evt-1', 'inventory', 'PROCESSED', 1)`,
      ),
    ).rejects.toThrow();

    await db.close();
  });

  it('reclama trabajos sin duplicarlos y recupera leases vencidos', async () => {
    const { store, db } = await createStore();
    const engine = RuntimeEngine.create({ seed: 'jobs' });
    await store.saveWorld('w1', engine.persistedState(), engine.stateHash(), 0);

    const job = createJob({
      id: 'job-1',
      subsystem: 'production',
      handler: 'produce',
      runAtTick: 1,
      payload: {},
      dedupeKey: 'job-1',
    });
    await store.upsertJob('w1', job);

    const claimed = await store.claimNextJob('w1', 1, 'worker-1', 1_000, 5_000);
    expect(claimed?.id).toBe('job-1');
    expect(claimed?.status).toBe('leased');

    const second = await store.claimNextJob('w1', 1, 'worker-2', 1_000, 5_000);
    expect(second).toBeNull();

    const recovered = await store.claimNextJob('w1', 1, 'worker-2', 6_000, 9_000);
    expect(recovered?.leaseOwner).toBe('worker-2');

    await db.close();
  });
});
