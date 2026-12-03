import Fastify, { type FastifyInstance } from 'fastify';

export const API_SERVICE_ID = 'nemesis-cuba-api';
export const API_VERSION = '0.1.0';

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
}

/**
 * Construye la instancia de Fastify. El versionado de rutas (/api/v1), la
 * autorización deny-by-default y la telemetría llegan en las Fases B–E
 * (doc 48 §2.3 y §9); Fase A solo expone salud del proceso.
 */
export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false });

  app.get<{ Reply: HealthResponse }>('/health', async () => ({
    status: 'ok',
    service: API_SERVICE_ID,
    version: API_VERSION,
  }));

  return app;
}
