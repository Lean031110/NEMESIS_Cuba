/**
 * Bucle del worker persistente.
 *
 * Por cada iteración:
 *
 * 1. **Sincroniza el reloj** con el tiempo real transcurrido desde el epoch
 *    persistido (`advanceWorldToNow`). La frecuencia de sondeo no avanza el
 *    mundo: `WORKER_POLL_MS` puede ser 1 s y `TICK_MS` 60 s sin acelerar nada.
 * 2. Programa el trabajo durable `world.tick` del tick alcanzado (idempotente).
 * 3. Ejecuta los trabajos vencidos, con un presupuesto por iteración.
 * 4. Drena el outbox con lease.
 *
 * Si el proceso estuvo caído, el reloj recupera el tiempo real en bloques
 * acotados (`maxCatchUpTicks`). Mientras quede avance pendiente no se duerme:
 * el objetivo se recalcula en la siguiente iteración, así que el retraso no
 * genera deriva acumulativa. El estado vive en PostgreSQL; un reinicio
 * continúa exactamente desde el tick persistido.
 *
 * El apagado es cooperativo: `AbortSignal` corta entre iteraciones, nunca a
 * mitad de una transacción.
 */
import type { DurableWorker, OutboxMessage, RunOutcome } from '@nemesis/runtime';

export interface WorkerLoopLogger {
  info(fields: Record<string, unknown>): void;
  warn(fields: Record<string, unknown>): void;
  error(fields: Record<string, unknown>): void;
}

export interface WorkerLoopOptions {
  readonly worker: Pick<
    DurableWorker,
    'advanceWorldToNow' | 'scheduleWorldTick' | 'runOnce' | 'drainOutboxLeased'
  >;
  readonly publish: (message: OutboxMessage, signal: AbortSignal) => Promise<void>;
  readonly signal: AbortSignal;
  readonly pollMs: number;
  readonly heartbeatEveryMs?: number;
  readonly maxMessages?: number;
  /** Ticks máximos de recuperación por iteración (bloques acotados). */
  readonly maxCatchUpTicks?: number;
  /** Trabajos ejecutados como máximo en una iteración. */
  readonly maxJobsPerIteration?: number;
  readonly log?: WorkerLoopLogger;
  /** Reloj de pared inyectable. */
  readonly now?: () => number;
  /** Solo para pruebas: límite de iteraciones. */
  readonly maxIterations?: number;
  /** Se invoca en cada iteración con el tick confirmado (planificador durable). */
  readonly onMetabolismTick?: () => Promise<void>;
  readonly onTick?: (tick: number) => Promise<void>;
}

export interface WorkerLoopReport {
  readonly iterations: number;
  readonly clockAdvanced: number;
  readonly executed: number;
  readonly failed: number;
  readonly dead: number;
  readonly published: number;
  readonly publishFailed: number;
  readonly leasesLost: number;
  readonly errors: number;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(finish, ms);
    function finish(): void {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    signal.addEventListener('abort', finish, { once: true });
  });
}

function requirePositiveInt(value: number, label: string, min: number): number {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(`${label} inválido: ${value} (se esperaba un entero >= ${min})`);
  }
  return value;
}

export async function runWorkerLoop(options: WorkerLoopOptions): Promise<WorkerLoopReport> {
  let metabolism: Promise<void> | undefined;
  const startMetabolism = (): void => {
    if (metabolism !== undefined || options.signal.aborted || !options.onMetabolismTick) return;
    metabolism = Promise.resolve()
      .then(options.onMetabolismTick)
      .catch((error: unknown) => {
        options.log?.error({ event: 'metabolism.batch_failed', error: String(error) });
      })
      .finally(() => {
        metabolism = undefined;
      });
  };
  try {
    return await runLoop(options, startMetabolism);
  } finally {
    await metabolism;
  }
}

async function runLoop(
  options: WorkerLoopOptions,
  startMetabolism: () => void,
): Promise<WorkerLoopReport> {
  requirePositiveInt(options.pollMs, 'pollMs', 1);
  const maxCatchUpTicks = requirePositiveInt(
    options.maxCatchUpTicks ?? 1_440,
    'maxCatchUpTicks',
    1,
  );
  const maxJobsPerIteration = requirePositiveInt(
    options.maxJobsPerIteration ?? 20,
    'maxJobsPerIteration',
    1,
  );
  const now = options.now ?? (() => Date.now());
  const log = options.log;
  const report = {
    iterations: 0,
    clockAdvanced: 0,
    executed: 0,
    failed: 0,
    dead: 0,
    published: 0,
    publishFailed: 0,
    leasesLost: 0,
    errors: 0,
  };

  let pendingWindow: { tick: number; needsJob: boolean } | undefined;
  // Conserva la fase fallida hasta su confirmación. El job tiene clave determinista:
  // un false por duplicado también confirma la inserción tras perder la respuesta.
  const flushWindow = async (retry = false): Promise<void> => {
    if (!pendingWindow) return;
    if (pendingWindow.needsJob) {
      await options.worker.scheduleWorldTick(pendingWindow.tick);
      pendingWindow.needsJob = false;
    }
    if (!retry) startMetabolism();
    await options.onTick?.(pendingWindow.tick);
    pendingWindow = undefined;
  };
  let lastHeartbeat = now();

  while (!options.signal.aborted) {
    if (options.maxIterations !== undefined && report.iterations >= options.maxIterations) {
      break;
    }
    report.iterations += 1;
    let catchUpPending = false;

    try {
      if (pendingWindow) await flushWindow(true);
      const sync = await options.worker.advanceWorldToNow(now(), {
        maxCatchUpTicks,
        scheduleTick: true,
      });
      if (options.signal.aborted) break;
      pendingWindow = { tick: sync.tick, needsJob: sync.advanced > 0 && !sync.tickScheduled };
      report.clockAdvanced += sync.advanced;
      catchUpPending = sync.catchUpPending;
      await flushWindow();

      for (let slot = 0; slot < maxJobsPerIteration; slot += 1) {
        if (options.signal.aborted) break;
        const outcome: RunOutcome = await options.worker.runOnce(now());
        if (outcome === 'executed') {
          report.executed += 1;
        } else if (outcome === 'failed') {
          report.failed += 1;
        } else if (outcome === 'dead') {
          report.dead += 1;
        } else {
          break;
        }
      }

      const drained = await options.worker.drainOutboxLeased({
        publish: options.publish,
        maxMessages: options.maxMessages ?? 20,
      });
      report.published += drained.published;
      report.publishFailed += drained.failed;
      report.leasesLost += drained.leasesLost;
    } catch (error) {
      // Un fallo de base de datos o de una transacción no mata al worker: se
      // registra, se espera y se reintenta. El reloj no se confirma si la
      // transacción falló, así que no hay avance fantasma.
      report.errors += 1;
      log?.error({ event: 'worker.iteration_failed', error: String(error) });
      await delay(Math.min(options.pollMs * 2, 10_000), options.signal);
      continue;
    }

    if (now() - lastHeartbeat >= (options.heartbeatEveryMs ?? 30_000)) {
      lastHeartbeat = now();
      log?.info({ event: 'worker.heartbeat', iterations: report.iterations, atMs: now() });
    }

    // Sin retraso mientras se recupera tiempo: el siguiente bloque se calcula
    // con el reloj real. Con el mundo al día, se respeta el sondeo.
    if (!catchUpPending) {
      await delay(options.pollMs, options.signal);
    }
  }

  log?.info({ event: 'worker.loop_stopped', ...report });
  return report;
}
