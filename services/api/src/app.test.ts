import { describe, expect, it } from 'vitest';
import { API_SERVICE_ID, API_VERSION, buildApp } from './app.js';

describe('services/api — endpoint de salud', () => {
  it('responde 200 con servicio y versión', async () => {
    const app = buildApp();
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'ok',
      service: API_SERVICE_ID,
      version: API_VERSION,
    });
  });

  it('devuelve 404 en rutas desconocidas (deny-by-default de ruta)', async () => {
    const app = buildApp();
    const response = await app.inject({ method: 'GET', url: '/no-existe' });

    expect(response.statusCode).toBe(404);
  });
});
