import { startPostgres, createDatabase, makeClient, asSqlClient, readMigrationSql } from './lib/pg.mjs';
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
  'i-outbox-lease',
];

async function main() {
  const server = await startPostgres({ database: 'nemesis' });
  // Base vacía aparte: el módulo I prueba la migración 0002 desde cero y como
  // actualización de 0001, sin reutilizar el esquema ya aplicado al runner.
  const migrationDatabase = 'nemesis_migration';
  await createDatabase(server, migrationDatabase);

  const env = { server, database: 'nemesis', migrationDatabase };
  console.log(`PostgreSQL: ${server.version}`);
  console.log(`Servidor: ${server.host}:${server.port} (datadir temporal)\n`);

  const report = {
    version: server.version,
    generatedAt: new Date().toISOString(),
    migrations: ['0001_runtime_core.sql', '0002_outbox_durable_lease.sql'],
    modules: [],
  };

  try {
    // Esquema base antes de las pruebas (la migración es idempotente).
    const client = makeClient(server, env.database);
    await client.connect();
    try {
      await asSqlClient(client).exec(readMigrationSql('0001_runtime_core.sql'));
      await asSqlClient(client).exec(readMigrationSql('0002_outbox_durable_lease.sql'));
    } finally {
      await client.end();
    }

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

    report.summary = { passed, failed, total: passed + failed };
    console.log(`\n════════════════════════════════════════════`);
    console.log(`RESULTADO: ${passed} passed, ${failed} failed, ${passed + failed} total`);
    console.log(`════════════════════════════════════════════`);

    writeFileSync('./evidence-local.json', JSON.stringify(report, null, 2));
    process.exitCode = failed > 0 ? 1 : 0;
  } finally {
    // El cluster se detiene y se borra aunque un módulo lance fuera del suite.
    await server.stop();
  }
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exitCode = 2;
});
