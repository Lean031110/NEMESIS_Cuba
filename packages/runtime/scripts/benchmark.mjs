/**
 * Benchmark experimental del núcleo de ejecución.
 *
 * No es un SLO: es una medición de una máquina concreta, con Node y sin
 * PostgreSQL real. Cada escenario declara qué mide y con qué carga.
 *
 * Uso: `npm run build && node scripts/benchmark.mjs`
 */
import { RuntimeEngine } from '../dist/index.js';

const results = {};

function measure(label, fn) {
  const started = process.hrtime.bigint();
  const value = fn();
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  return { label, elapsedMs: Number(elapsedMs.toFixed(2)), value };
}

function handlersFor(emitEvery = 1) {
  let executions = 0;
  return {
    handlers: {
      work: (job, ctx) => {
        executions += 1;
        ctx.rng('prices').nextUint32();
        if (executions % emitEvery === 0) {
          ctx.emit({
            type: 'work.done',
            version: 1,
            payload: { id: job.id, tick: job.runAtTick },
            key: `evt-${job.id}`,
          });
          ctx.publish({ topic: 'audit', payload: { id: job.id }, key: `out-${job.id}` });
        }
      },
    },
    get executions() {
      return executions;
    },
  };
}

// 1. Un trabajo por tick, 20.000 ticks.
{
  const engine = RuntimeEngine.create({ seed: 'bench-1', tickMs: 60_000 });
  const { handlers } = handlersFor(1);
  for (let tick = 1; tick <= 20_000; tick += 1) {
    engine.schedule({
      id: `j-${tick}`,
      subsystem: 'bench',
      handler: 'work',
      runAtTick: tick,
      payload: { tick },
      dedupeKey: `j-${tick}`,
    });
  }
  const run = measure('advance', () => engine.advance(20_000, handlers));
  results.ticks = {
    ticks: 20_000,
    elapsedMs: run.elapsedMs,
    ticksPerSecond: Math.round(20_000 / (run.elapsedMs / 1000)),
    microsecondsPerTick: Number(((run.elapsedMs * 1000) / 20_000).toFixed(2)),
    executed: run.value.executed,
    events: run.value.events,
    stateBytes: JSON.stringify(engine.checkpoint().state).length,
    stateHash: run.value.stateHash,
  };
}

// 2. Muchos trabajos pendientes con la misma fecha (cola grande).
{
  const engine = RuntimeEngine.create({ seed: 'bench-2', tickMs: 60_000 });
  const { handlers } = handlersFor(10);
  const load = measure('schedule 50.000', () => {
    for (let index = 0; index < 50_000; index += 1) {
      engine.schedule({
        id: `p-${String(index).padStart(6, '0')}`,
        subsystem: 'bench',
        handler: 'work',
        runAtTick: 5,
        priority: index % 7,
        payload: { index },
        dedupeKey: `p-${index}`,
      });
    }
  });
  const run = measure('advance', () => engine.advance(5, handlers));
  results.backlog = {
    jobs: 50_000,
    scheduleMs: load.elapsedMs,
    advanceMs: run.elapsedMs,
    executed: run.value.executed,
    microsecondsPerJob: Number(((run.elapsedMs * 1000) / 50_000).toFixed(2)),
  };
}

// 3. Muchos streams de RNG (8 subsistemas) y outbox intensivo.
{
  const engine = RuntimeEngine.create({ seed: 'bench-3', tickMs: 60_000 });
  const streams = ['prices', 'climate', 'traffic', 'npcs', 'crime', 'health', 'power', 'trade'];
  const handlers = {
    multi: (_job, ctx) => {
      for (const stream of streams) {
        ctx.rng(stream).nextUint32();
      }
      ctx.publish({ topic: 'audit', payload: { n: 1 }, key: `k-${_job.id}` });
    },
  };
  for (let tick = 1; tick <= 5_000; tick += 1) {
    engine.schedule({
      id: `m-${tick}`,
      subsystem: 'bench',
      handler: 'multi',
      runAtTick: tick,
      payload: {},
      dedupeKey: `m-${tick}`,
    });
  }
  const run = measure('advance', () => engine.advance(5_000, handlers));
  results.rngStreams = {
    ticks: 5_000,
    streams: streams.length,
    draws: 5_000 * streams.length,
    elapsedMs: run.elapsedMs,
    drawsPerSecond: Math.round((5_000 * streams.length) / (run.elapsedMs / 1000)),
    rngSnapshots: engine.checkpoint().state.rngs.length,
  };
}

// 4. Reintentos: 2.000 trabajos que fallan dos veces antes de completar.
{
  const engine = RuntimeEngine.create({ seed: 'bench-4', tickMs: 60_000 });
  const failures = new Map();
  const handlers = {
    flaky: (job, ctx) => {
      const seen = failures.get(job.id) ?? 0;
      ctx.emit({ type: 'attempt', version: 1, payload: { seen }, key: `evt-${job.id}` });
      if (seen < 2) {
        failures.set(job.id, seen + 1);
        throw new Error('fallo simulado');
      }
    },
  };
  for (let index = 0; index < 2_000; index += 1) {
    engine.schedule({
      id: `f-${index}`,
      subsystem: 'bench',
      handler: 'flaky',
      runAtTick: 1,
      payload: {},
      dedupeKey: `f-${index}`,
      maxAttempts: 4,
    });
  }
  const run = measure('advance', () => engine.advance(200, handlers));
  results.retries = {
    jobs: 2_000,
    elapsedMs: run.elapsedMs,
    failed: run.value.failed,
    dead: run.value.dead,
    events: run.value.events,
  };
}

// 5. Checkpoint y restauración con 10.000 trabajos.
{
  const engine = RuntimeEngine.create({ seed: 'bench-5', tickMs: 60_000 });
  for (let index = 0; index < 10_000; index += 1) {
    engine.schedule({
      id: `c-${index}`,
      subsystem: 'bench',
      handler: 'work',
      runAtTick: index,
      payload: { index },
      dedupeKey: `c-${index}`,
    });
  }
  const checkpoint = measure('checkpoint', () => engine.checkpoint());
  const restore = measure('restore', () => RuntimeEngine.restore(checkpoint.value));
  results.checkpoint = {
    jobs: 10_000,
    checkpointMs: checkpoint.elapsedMs,
    restoreMs: restore.elapsedMs,
    stateBytes: JSON.stringify(checkpoint.value.state).length,
    stateHash: checkpoint.value.stateHash,
  };
}

// 6. Mismo mundo, misma semilla: el hash debe repetirse.
{
  const runOnce = () => {
    const engine = RuntimeEngine.create({ seed: 'determinismo', tickMs: 60_000 });
    for (let tick = 1; tick <= 500; tick += 1) {
      engine.schedule({
        id: `d-${tick}`,
        subsystem: 'bench',
        handler: 'work',
        runAtTick: tick,
        payload: { tick },
        dedupeKey: `d-${tick}`,
      });
    }
    return engine.advance(500, handlersFor(1).handlers).stateHash;
  };
  const first = runOnce();
  const second = runOnce();
  results.determinism = { first, second, equal: first === second };
}

console.log(JSON.stringify(results, null, 2));
