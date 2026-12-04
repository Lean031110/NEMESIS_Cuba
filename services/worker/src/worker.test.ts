import { describe, expect, it } from 'vitest';
import { WORKER_SERVICE_ID, WORKER_VERSION, buildWorkerStartupMessage } from './index.js';

describe('services/worker — identidad de fase', () => {
  it('declara servicio y versión no vacíos', () => {
    expect(WORKER_SERVICE_ID.length).toBeGreaterThan(0);
    expect(WORKER_VERSION.length).toBeGreaterThan(0);
  });

  it('el mensaje de arranque nombra la Fase D como dependencia del scheduler', () => {
    const message = buildWorkerStartupMessage();

    expect(message).toContain(WORKER_SERVICE_ID);
    expect(message).toMatch(/Fase D/);
    expect(message).toMatch(/scheduler durable/);
  });
});
