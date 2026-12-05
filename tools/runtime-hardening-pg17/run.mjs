import { startPostgres, makeClient, asSqlClient, readMigrationSql, waitFor } from './lib/pg.mjs';
import { createSuite } from './lib/harness.mjs';
import { writeFileSync } from 'node:fs';

const MODULES = [
  'a-installation',
  'b-persistence',
  'c-scheduler',
  'd-transactions',
  'e-idempotency',
  'f-concurrency',
  'g-crash',
  'h-outbox-crash',
];

async function main() {
  const server = await startPostgres({ database: 'nemesis' });
  const env = { server, database: 'nemesis' };
  console.log(`PostgreSQL: ${server.version}`);
  console.log(`Servidor: ${server.host}:${server.port} (datadir temporal)\n`);

  // Esquema base antes de las pruebas (la migración es idempotente).
  const client = makeClient(server, env.database);
  await client.connect();
  await asSqlClient(client).exec(readMigrationSql());
  await client.end();

  const report = { version: server.version, generatedAt: new Date().toISOString(), modules: [] };
  let failed = 0;
  let passed = 0;

  for (const name of MODULES) {
    const suite = createSuite(name);
    console.log(`\n▶ ${name}`);
    const mod = await import(`./tests/${name}.test.mjs`);
    await mod.run(suite, env);
    const modFailed = suite.results.filter((r) => r.status === 'fail').length;
    failed += modFailed;
    passed += suite.results.filter((r) => r.status === 'pass').length;
    report.modules.push({ name, results: suite.results });
  }

  // Dejar que el servidor termine cualquier rollback pendiente antes de parar.
  await waitFor(async () => true, { timeoutMs: 50 });
  await server.stop();

  report.summary = { passed, failed, total: passed + failed };
  console.log(`\n════════════════════════════════════════════`);
  console.log(`RESULTADO: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log(`════════════════════════════════════════════`);

  writeFileSync('./evidence-local.json', JSON.stringify(report, null, 2));
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exit(2);
});
