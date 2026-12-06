/**
 * Bucle del worker persistente.
 *
 * Por cada iteración: avanza el reloj del mundo (persistido), ejecuta como
 * mucho un trabajo reclamado y drena el outbox con lease. El bucle no decide
 * la simulación: el estado vive en PostgreSQL y el reloj es el del runtime, de
 * modo que un reinicio continúa donde quedó.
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
  readonly worker: DurableWorker;
  readonly publish: (message: OutboxMessage, signal: AbortSignal) => Promise<void>;
  readonly signal: AbortSignal;
  readonly pollMs: number;
  readonly heartbeatEveryMs?: number;
  readonly maxMessages?: number;
  readonly log?: WorkerLoopLogger;
  /** Reloj de pared inyectable. */
  readonly now?: () => number;
  /** Solo para pruebas: límite de iteraciones. */
  readonly maxIterations?: number;
}

export interface WorkerLoopReport {
  readonly iterations: number;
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

export async function runWorkerLoop(options: WorkerLoopOptions): Promise<WorkerLoopReport> {
  if (!Number.isSafeInteger(options.pollMs) || options.pollMs < 1) {
    throw new Error(`pollMs inválido: ${options.pollMs}`);
  }
  const now = options.now ?? (() => Date.now());
  const log = options.log;
  const report = {
    iterations: 0,
    executed: 0,
    failed: 0,
    dead: 0,
    published: 0,
    publishFailed: 0,
    leasesLost: 0,
    errors: 0,
  };

  let lastHeartbeat = now();

  while (!options.signal.aborted) {
    if (options.maxIterations !== undefined && report.iterations >= options.maxIterations) {
      break;
    }
    report.iterations += 1;

    try {
      await options.worker.advanceTime(1);

      const outcome: RunOutcome = await options.worker.runOnce(now());
      if (outcome === 'executed') {
        report.executed += 1;
      } else if (outcome === 'failed') {
        report.failed += 1;
      } else if (outcome === 'dead') {
        report.dead += 1;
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
      // registra, se espera y se reintenta en la siguiente iteración.
      report.errors += 1;
      log?.error({ event: 'worker.iteration_failed', error: String(error) });
      await delay(Math.min(options.pollMs * 2, 10_000), options.signal);
      continue;
    }

    if (now() - lastHeartbeat >= (options.heartbeatEveryMs ?? 30_000)) {
      lastHeartbeat = now();
      log?.info({ event: 'worker.heartbeat', iterations: report.iterations, atMs: now() });
    }

    await delay(options.pollMs, options.signal);
  }

  log?.info({ event: 'worker.loop_stopped', ...report });
  return report;
}
