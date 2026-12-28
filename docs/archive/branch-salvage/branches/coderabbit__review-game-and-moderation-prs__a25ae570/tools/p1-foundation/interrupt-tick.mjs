// Solo laboratorio: el padre crea un mundo y una base desechable por escenario.
import {
  DurableWorker,
  PostgresRuntimeStore,
  createPgPool,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { createHandlers } from '../../services/worker/dist/handlers.js';
const phase = process.argv[2];
if (!['before', 'after'].includes(phase) || !process.env.P1_TICK_DATABASE)
  throw new Error('Falta fixture P1');
const pool = createPgPool({ connectionString: process.env.P1_TICK_DATABASE });
const db = sqlClientFrom(await pool.connect());
const store = new PostgresRuntimeStore({
  ...db,
  async query(text, params) {
    if (text !== 'COMMIT') return db.query(text, params);
    if (phase === 'after') await db.query(text, params);
    process.kill(process.pid, 'SIGKILL');
    return new Promise(() => {});
  },
});
const worker = new DurableWorker({
  store,
  worldId: `cut-${phase}`,
  owner: 'interrupted',
  handlers: createHandlers(),
});
await worker.advanceWorldToNow(60000, { scheduleTick: true });
throw new Error('No se alcanzó el corte');
