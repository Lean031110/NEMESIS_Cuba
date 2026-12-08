import { describe, expect, it } from 'vitest';

import {
  CanonicalJsonError,
  ClockError,
  EventError,
  EventLog,
  RngError,
  RngStream,
  SchedulerError,
  RuntimeEngine,
  RuntimeError,
  Outbox,
  advanceClock,
  canonicalJson,
  claimJob,
  clockToUtcMs,
  completeJob,
  createJob,
  createWorldClock,
  failJob,
  formatHavana,
  havanaOffsetMinutes,
  sha256Hex,
  validateClock,
} from '../index.js';

describe('validación del reloj', () => {
  it('rechaza epoch negativo y relojes corruptos', () => {
    expect(() => createWorldClock({ epochMs: -1 })).toThrow(ClockError);
    expect(() => validateClock({ epochMs: 0, tickMs: 0, tick: 0 })).toThrow(ClockError);
    expect(() => validateClock({ epochMs: 0, tickMs: 1000, tick: -5 })).toThrow(ClockError);
  });

  it('calcula el horario de verano de La Habana', () => {
    // Julio: La Habana está en UTC-4.
    const clock = advanceClock(createWorldClock({ tickMs: 3_600_000 }), 24 * 180);
    expect(formatHavana(clock)).toBe('2026-06-29T20:00:00');
    expect(havanaOffsetMinutes(clock)).toBe(-240);
    expect(clockToUtcMs(clock)).toBeGreaterThan(0);
  });
});

describe('validación de serialización', () => {
  it('rechaza tipos no serializables, NaN e Infinity', () => {
    expect(() => canonicalJson(undefined as never)).toThrow(CanonicalJsonError);
    expect(() => canonicalJson({ a: Number.NaN })).toThrow(CanonicalJsonError);
    expect(() => canonicalJson({ a: Number.POSITIVE_INFINITY })).toThrow(CanonicalJsonError);
    expect(() => canonicalJson({ a: () => 1 } as never)).toThrow(CanonicalJsonError);
  });

  it('serializa booleanos y arreglos anidados', () => {
    expect(canonicalJson([true, false, null])).toBe('[true,false,null]');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('validación del RNG', () => {
  it('rechaza semillas, streams y rangos inválidos', () => {
    expect(() => RngStream.create('', 'x')).toThrow(RngError);
    expect(() => RngStream.create('seed', '')).toThrow(RngError);

    const stream = RngStream.create('seed', 'x');
    expect(() => stream.nextInt(5, 4)).toThrow(RngError);
    expect(() => stream.nextInt(0, 5_000_000_000)).toThrow(RngError);
    expect(() => stream.nextBool(1.5)).toThrow(RngError);
    expect(() => stream.fork('')).toThrow(RngError);
  });

  it('rechaza snapshots corruptos', () => {
    expect(() =>
      RngStream.fromSnapshot({ seed: 's', stream: 'x', state: [1, 2, 3] as never, draws: 0 }),
    ).toThrow(RngError);
    expect(() =>
      RngStream.fromSnapshot({
        seed: 's',
        stream: 'x',
        state: [1, 2, 3, 4],
        draws: -1,
      }),
    ).toThrow(RngError);
  });

  it('fork es reproducible e independiente del consumo del padre', () => {
    const parent = RngStream.create('seed', 'parent');
    const childA = parent.fork('child');
    parent.nextUint32();
    const childB = parent.fork('child');

    expect(childA.nextUint32()).toBe(childB.nextUint32());
    expect(childA.stream).toBe('parent/child');
  });
});

describe('validación de eventos y mensajería', () => {
  const validDraft = {
    type: 'x',
    version: 1,
    producer: 'p',
    tick: 0,
    payload: {},
    idempotencyKey: 'k',
  } as const;

  it('rechaza eventos mal formados', () => {
    const log = new EventLog();
    expect(() => log.append({ ...validDraft, type: ' ' })).toThrow(EventError);
    expect(() => log.append({ ...validDraft, version: 0 })).toThrow(EventError);
    expect(() => log.append({ ...validDraft, producer: '' })).toThrow(EventError);
    expect(() => log.append({ ...validDraft, tick: -1 })).toThrow(EventError);
    expect(() => log.append({ ...validDraft, idempotencyKey: '' })).toThrow(EventError);
  });

  it('detecta secuencias no contiguas y claves duplicadas al cargar', () => {
    const log = new EventLog();
    const first = log.append(validDraft).record;

    const brokenSequence = new EventLog();
    expect(() => brokenSequence.load([{ ...first, sequence: 5 }])).toThrow(EventError);

    const brokenChain = new EventLog();
    expect(() => brokenChain.load([{ ...first, previousHash: 'f'.repeat(64) }])).toThrow(
      EventError,
    );

    const duplicated = new EventLog();
    const second = { ...first, sequence: 2, previousHash: first.hash };
    expect(() => duplicated.load([first, second])).toThrow(EventError);
  });

  it('el outbox rechaza topic vacío y recortes inválidos', () => {
    const outbox = new Outbox();
    expect(() =>
      outbox.enqueue({ topic: ' ', payload: {}, createdAtMs: 0, dedupeKey: 'a' }),
    ).toThrow(EventError);

    const message = outbox.enqueue({ topic: 't', payload: {}, createdAtMs: 0, dedupeKey: 'a' });
    expect(() => outbox.truncate(5)).toThrow(EventError);
    expect(() => outbox.markPublished('desconocido', 0)).toThrow(EventError);
    expect(() => outbox.fail('desconocido')).toThrow(EventError);

    outbox.truncate(0);
    expect(outbox.messages).toHaveLength(0);
    expect(message.id.startsWith('out_')).toBe(true);
  });
});

describe('validación del scheduler', () => {
  const valid = {
    id: 'job',
    subsystem: 's',
    handler: 'h',
    runAtTick: 1,
    payload: {},
    dedupeKey: 'd',
  } as const;

  it('rechaza trabajos mal formados', () => {
    expect(() => createJob({ ...valid, id: ' ' })).toThrow(SchedulerError);
    expect(() => createJob({ ...valid, subsystem: '' })).toThrow(SchedulerError);
    expect(() => createJob({ ...valid, handler: '' })).toThrow(SchedulerError);
    expect(() => createJob({ ...valid, runAtTick: -1 })).toThrow(SchedulerError);
    expect(() => createJob({ ...valid, dedupeKey: ' ' })).toThrow(SchedulerError);
    expect(() => createJob({ ...valid, maxAttempts: 0 })).toThrow(SchedulerError);
  });

  it('rechaza transiciones inválidas y leases inválidos', () => {
    const job = createJob(valid);
    expect(() => claimJob(job, ' ', 0, 1000)).toThrow(SchedulerError);
    expect(() => claimJob(job, 'w', 0, 0)).toThrow(SchedulerError);
    expect(() => completeJob(job)).toThrow(SchedulerError);
    expect(() => failJob(job, 'x')).toThrow(SchedulerError);
  });
});

describe('validación del motor', () => {
  it('rechaza semilla vacía, ticks negativos y trabajos duplicados', () => {
    expect(() => RuntimeEngine.create({ seed: '' })).toThrow(RuntimeError);

    const engine = RuntimeEngine.create({ seed: 's' });
    expect(() => engine.advance(-1, {})).toThrow(RuntimeError);

    engine.schedule({
      id: 'a',
      subsystem: 's',
      handler: 'h',
      runAtTick: 1,
      payload: {},
      dedupeKey: 'd',
    });
    expect(() =>
      engine.schedule({
        id: 'a',
        subsystem: 's',
        handler: 'h',
        runAtTick: 1,
        payload: {},
        dedupeKey: 'd2',
      }),
    ).toThrow(RuntimeError);
  });

  it('marca dead un trabajo sin handler registrado', () => {
    const engine = RuntimeEngine.create({ seed: 's' });
    engine.schedule({
      id: 'a',
      subsystem: 's',
      handler: 'inexistente',
      runAtTick: 1,
      payload: {},
      dedupeKey: 'd',
      maxAttempts: 1,
    });

    const report = engine.advance(1, {});
    expect(report.dead).toBe(1);
    expect(engine.metrics.dead).toBe(1);
  });

  it('restaurar rechaza versiones de estado no soportadas', () => {
    const engine = RuntimeEngine.create({ seed: 's' });
    const checkpoint = engine.checkpoint();
    expect(() =>
      RuntimeEngine.restore({
        ...checkpoint,
        state: { ...checkpoint.state, version: 2 as never },
      }),
    ).toThrow(RuntimeError);
  });
});
