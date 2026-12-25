// Proceso desechable: interrumpe la conexión antes del INSERT o tras el COMMIT.
import {
  DurableWorker,
  PostgresRuntimeStore,
  createPgPool,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';

const pool = createPgPool({
  connectionString: process.env.NEMESIS_CLOCK_TEST_URL,
  maxConnections: 1,
  applicationName: 'p1-clock-crash',
});
const client = await pool.connect();
const sql = sqlClientFrom(client);
const mode = process.argv[2];
const store = new PostgresRuntimeStore({
  exec: (text) => sql.exec(text),
  async query(text, args) {
    if (mode === 'before' && text.includes('INSERT INTO runtime_jobs'))
      process.kill(process.pid, 'SIGKILL');
    const result = await sql.query(text, args);
    if (mode === 'after' && text === 'COMMIT') process.kill(process.pid, 'SIGKILL');
    return result;
  },
});
try {
  const worker = new DurableWorker({
    store,
    worldId: 'atomic-clock',
    owner: 'interrupt',
    handlers: {},
  });
  await worker.advanceWorldToNow(60000, { scheduleTick: true });
  throw new Error('No se alcanzó el punto de interrupción');
} finally {
  client.release();
  await pool.end();
}
