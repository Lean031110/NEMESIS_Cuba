import {
  startPostgres,
  createDatabase,
  makeClient,
  asSqlClient,
  listMigrations,
  readMigrationSql,
} from './lib/pg.mjs';
import { createSuite } from './lib/harness.mjs';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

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
  const migrations = listMigrations();
  const server = await startPostgres({ database: 'nemesis' });
  // Base vacía aparte: el módulo I prueba la migración 0002 desde cero y como
  // actualización de 0001, sin reutilizar el esquema ya aplicado al runner.
  const migrationDatabase = 'nemesis_migration';
  await createDatabase(server, migrationDatabase);

  const env = { server, database: 'nemesis', migrationDatabase };
  console.log(`PostgreSQL: ${server.version}`);
  console.log(`Origen del servidor: ${server.source}`);
  console.log(
    `fsync: ${server.source === 'external' ? 'configurado por el servicio externo' : (server.fsync ?? 'off')}`,
  );
  console.log(`Servidor: ${server.host}:${server.port} (bases desechables)\n`);

  const report = {
    version: server.version,
    serverSource: server.source,
    fsync: server.source === 'external' ? 'external' : (server.fsync ?? 'off'),
    node: process.version,
    docker: null,
    generatedAt: new Date().toISOString(),
    migrations,
    modules: [],
  };

  try {
    try {
      report.docker = execFileSync('docker', ['--version'], { encoding: 'utf8' }).trim();
    } catch {
      report.docker = null;
    }

    // Esquema base antes de las pruebas (cada migración es idempotente).
    const client = makeClient(server, env.database);
    await client.connect();
    try {
      for (const name of migrations) {
        await asSqlClient(client).exec(readMigrationSql(name));
      }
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

    const evidenceFile = process.env.NEMESIS_EVIDENCE_FILE ?? './evidence-local.json';
    writeFileSync(evidenceFile, JSON.stringify(report, null, 2));
    console.log(`Evidencia: ${evidenceFile}`);
    process.exitCode = failed > 0 ? 1 : 0;
  } finally {
    // El cluster (o las bases del servidor externo) se limpia aunque un módulo
    // lance fuera del suite.
    await server.stop();
  }
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exitCode = 2;
});
