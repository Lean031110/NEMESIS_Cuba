export const WORKER_SERVICE_ID = 'nemesis-cuba-worker';
export const WORKER_VERSION = '0.1.0';

export { parseWorkerEnv } from './env.js';
export type { WorkerEnv, WorkerEnvIssue, WorkerEnvResult } from './env.js';
export { PublishAbortedError, createHandlers, createJsonlPublisher } from './handlers.js';
export type { AuditPayload, JsonlPublisherOptions } from './handlers.js';
export { runWorkerLoop } from './loop.js';
export {
  ECONOMY_CYCLE_TICKS,
  createEconomyCycleHandlers,
  createEconomyOutboxPublisher,
  scheduleEconomyCycleJobs,
} from './economy.js';
export type {
  CadecaRateCyclePayload,
  RestockCyclePayload,
  TreasuryCyclePayload,
} from './economy.js';
export type { WorkerLoopLogger, WorkerLoopOptions, WorkerLoopReport } from './loop.js';

/** Descripción de una línea para logs de arranque. */
export function describeWorker(): string {
  return `${WORKER_SERVICE_ID} v${WORKER_VERSION}: reloj del mundo, scheduler durable y outbox con lease`;
}
