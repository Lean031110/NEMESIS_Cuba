/**
 * Benchmark headless del núcleo de ejecución (doc 57 Fase 1 / Fase 14).
 * No mide PostgreSQL: mide el coste del motor puro por tick, el checkpoint y
 * el tamaño del estado. Ejecutar con `node scripts/benchmark.mjs` tras build.
 */
import { performance } from 'node:perf_hooks';
import { RuntimeEngine } from '../dist/index.js';

const TICKS = 20_000;

function handlers(counter) {
  return {
    cycle: (job, ctx) => {
      const demand = ctx.rng('demand').nextInt(1, 100);
      ctx.emit({
        type: 'cycle.completed',
        version: 1,
        payload: { tick: job.runAtTick, demand },
        key: `cycle:${job.runAtTick}`,
      });
      ctx.publish({ topic: 'cycle', payload: { demand }, key: `cycle:${job.runAtTick}` });
      counter.events += 1;
    },
  };
}

function benchAdvance() {
  const counter = { events: 0 };
  const engine = RuntimeEngine.create({ seed: 'bench' });
  for (let tick = 1; tick <= TICKS; tick += 1) {
    engine.schedule({
      id: `c-${tick}`,
      subsystem: 'economy',
      handler: 'cycle',
      runAtTick: tick,
      payload: { tick },
      dedupeKey: `c-${tick}`,
    });
  }

  const started = performance.now();
  const report = engine.advance(TICKS, handlers(counter));
  const elapsed = performance.now() - started;

  return {
    ticks: report.endTick,
    executed: report.executed,
    events: counter.events,
    elapsedMs: Number(elapsed.toFixed(2)),
    ticksPerSecond: Math.round(TICKS / (elapsed / 1000)),
    microsecondsPerTick: Number(((elapsed * 1000) / TICKS).toFixed(2)),
    stateHash: report.stateHash,
    stateBytes: JSON.stringify(engine.persistedState()).length,
  };
}

function benchCheckpoint() {
  const engine = RuntimeEngine.create({ seed: 'bench-checkpoint' });
  for (let tick = 1; tick <= 10_000; tick += 1) {
    engine.schedule({
      id: `c-${tick}`,
      subsystem: 'economy',
      handler: 'cycle',
      runAtTick: tick,
      payload: { tick },
      dedupeKey: `c-${tick}`,
    });
  }

  const checkpointStarted = performance.now();
  const checkpoint = engine.checkpoint();
  const checkpointMs = performance.now() - checkpointStarted;

  const restoreStarted = performance.now();
  const restored = RuntimeEngine.restore(checkpoint);
  const restoreMs = performance.now() - restoreStarted;

  return {
    jobs: checkpoint.state.jobs.length,
    events: checkpoint.events.length,
    checkpointMs: Number(checkpointMs.toFixed(2)),
    restoreMs: Number(restoreMs.toFixed(2)),
    stateBytes: JSON.stringify(checkpoint.state).length,
    restoredTick: restored.clock.tick,
  };
}

const result = {
  node: process.version,
  platform: `${process.platform}-${process.arch}`,
  generatedAt: new Date().toISOString(),
  advance: benchAdvance(),
  checkpoint: benchCheckpoint(),
};

console.log(JSON.stringify(result, null, 2));
