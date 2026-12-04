export const WORKER_SERVICE_ID = 'nemesis-cuba-worker';
export const WORKER_VERSION = '0.1.0';

/**
 * Fase A: el worker solo declara su identidad. El scheduler durable con
 * lock/claim, reintentos, dead-letter y recuperación tras reinicio se
 * implementa en la Fase D (doc 48 §2.3); no se simula antes.
 */
export function buildWorkerStartupMessage(): string {
  return (
    `[${WORKER_SERVICE_ID}] v${WORKER_VERSION} — proceso de simulación en espera de la ` +
    'Fase D (scheduler durable sobre PostgreSQL).'
  );
}

console.log(buildWorkerStartupMessage());
