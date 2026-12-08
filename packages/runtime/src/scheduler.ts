/**
 * Scheduler durable (doc 57 Fase 1).
 *
 * Reglas:
 * - Un trabajo pertenece a un subsistema y se ejecuta en un tick concreto.
 * - Nunca se ejecuta antes de su tick.
 * - Orden determinista: tick ascendente, prioridad descendente, id ascendente.
 * - Los arrendamientos (leases) evitan ejecución doble entre workers; si un
 *   worker muere, el trabajo vuelve a estar disponible al vencer el lease.
 * - Los reintentos son deterministas (sin azar) y acotados; al agotarse el
 *   trabajo queda `dead` para inspección, nunca en bucle infinito.
 */
import type { JsonValue } from './hash.js';

export type JobStatus = 'pending' | 'leased' | 'done' | 'dead';

export interface ScheduledJob {
  readonly id: string;
  readonly subsystem: string;
  readonly handler: string;
  readonly runAtTick: number;
  readonly priority: number;
  readonly payload: JsonValue;
  readonly dedupeKey: string;
  readonly status: JobStatus;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly leaseOwner?: string;
  readonly leaseUntilMs?: number;
  readonly lastError?: string;
}

export class SchedulerError extends Error {
  override readonly name: string = 'SchedulerError';
}

export interface NewJob {
  readonly id: string;
  readonly subsystem: string;
  readonly handler: string;
  readonly runAtTick: number;
  readonly priority?: number;
  readonly payload: JsonValue;
  readonly dedupeKey: string;
  readonly maxAttempts?: number;
}

export function createJob(input: NewJob): ScheduledJob {
  if (input.id.trim().length === 0) {
    throw new SchedulerError('el id del trabajo no puede estar vacío');
  }
  if (input.subsystem.trim().length === 0) {
    throw new SchedulerError('el subsistema del trabajo no puede estar vacío');
  }
  if (input.handler.trim().length === 0) {
    throw new SchedulerError('el handler del trabajo no puede estar vacío');
  }
  if (!Number.isSafeInteger(input.runAtTick) || input.runAtTick < 0) {
    throw new SchedulerError(`runAtTick inválido: ${input.runAtTick}`);
  }
  if (input.dedupeKey.trim().length === 0) {
    throw new SchedulerError('la clave de deduplicación no puede estar vacía');
  }

  const maxAttempts = input.maxAttempts ?? 3;
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
    throw new SchedulerError(`maxAttempts inválido: ${maxAttempts}`);
  }

  return Object.freeze({
    id: input.id,
    subsystem: input.subsystem,
    handler: input.handler,
    runAtTick: input.runAtTick,
    priority: input.priority ?? 0,
    payload: input.payload,
    dedupeKey: input.dedupeKey,
    status: 'pending' as const,
    attempts: 0,
    maxAttempts,
  });
}

/** Un trabajo bloquea la clave de deduplicación mientras esté vivo. */
export function isLive(job: ScheduledJob): boolean {
  return job.status === 'pending' || job.status === 'leased';
}

export function hasDedupeConflict(jobs: readonly ScheduledJob[], dedupeKey: string): boolean {
  return jobs.some((job) => job.dedupeKey === dedupeKey && isLive(job));
}

/** Comparador estable de ejecución. */
export function compareJobs(a: ScheduledJob, b: ScheduledJob): number {
  if (a.runAtTick !== b.runAtTick) {
    return a.runAtTick - b.runAtTick;
  }
  if (a.priority !== b.priority) {
    return b.priority - a.priority;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Trabajos ejecutables en `tick`: pendientes vencidos o leases caducados. */
export function dueJobs(
  jobs: readonly ScheduledJob[],
  tick: number,
  nowMs: number,
): readonly ScheduledJob[] {
  return jobs
    .filter((job) => {
      if (job.status === 'pending') {
        return job.runAtTick <= tick;
      }
      if (job.status === 'leased') {
        return job.leaseUntilMs !== undefined && job.leaseUntilMs <= nowMs;
      }
      return false;
    })
    .sort(compareJobs);
}

export function claimJob(
  job: ScheduledJob,
  owner: string,
  nowMs: number,
  leaseMs: number,
): ScheduledJob {
  if (owner.trim().length === 0) {
    throw new SchedulerError('el propietario del lease no puede estar vacío');
  }
  if (!Number.isSafeInteger(leaseMs) || leaseMs <= 0) {
    throw new SchedulerError(`leaseMs inválido: ${leaseMs}`);
  }

  const claimable =
    job.status === 'pending' ||
    (job.status === 'leased' && job.leaseUntilMs !== undefined && job.leaseUntilMs <= nowMs);

  if (!claimable) {
    throw new SchedulerError(`el trabajo ${job.id} no es reclamable (estado ${job.status})`);
  }

  return Object.freeze({
    ...job,
    status: 'leased' as const,
    attempts: job.attempts + 1,
    leaseOwner: owner,
    leaseUntilMs: nowMs + leaseMs,
  });
}

export function completeJob(job: ScheduledJob): ScheduledJob {
  if (job.status !== 'leased') {
    throw new SchedulerError(`solo se completa un trabajo arrendado (${job.id}: ${job.status})`);
  }
  const {
    leaseOwner: _leaseOwner,
    leaseUntilMs: _leaseUntilMs,
    lastError: _lastError,
    ...rest
  } = job;
  return Object.freeze({ ...rest, status: 'done' as const });
}

/**
 * Reintento determinista: vuelve a `pending` para `runAtTick + retraso`, o
 * pasa a `dead` al agotar intentos. No consume azar.
 */
export function failJob(job: ScheduledJob, error: string): ScheduledJob {
  if (job.status !== 'leased') {
    throw new SchedulerError(`solo falla un trabajo arrendado (${job.id}: ${job.status})`);
  }

  const { leaseOwner: _leaseOwner, leaseUntilMs: _leaseUntilMs, ...rest } = job;
  const attempts = job.attempts;

  if (attempts >= job.maxAttempts) {
    return Object.freeze({ ...rest, status: 'dead' as const, attempts, lastError: error });
  }

  const backoffTicks = attempts;
  return Object.freeze({
    ...rest,
    status: 'pending' as const,
    attempts,
    runAtTick: job.runAtTick + backoffTicks,
    lastError: error,
  });
}
