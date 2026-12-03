import { buildApp } from './app.js';
import { parseApiEnv } from './env.js';

const { env, issues } = parseApiEnv(process.env);

if (!env) {
  for (const issue of issues) {
    console.error(`Variable de entorno inválida — ${issue.field}: ${issue.message}`);
  }
  process.exit(1);
}

const app = buildApp();

void app
  .listen({ port: env.port, host: '0.0.0.0' })
  .then((address) => {
    console.log(`API de NÉMESIS CUBA escuchando en ${address} (${env.nodeEnv})`);
  })
  .catch((error: unknown) => {
    console.error('No se pudo iniciar la API', error);
    process.exit(1);
  });
