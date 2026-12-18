#!/usr/bin/env node
/**
 * CLI de migraciones (ejecución explícita).
 *
 * Uso:
 *   MIGRATION_DATABASE_URL=postgres://… node dist/migrate-cli.js --apply | --dry-run
 *   DATABASE_URL=postgres://… node dist/migrate-cli.js --service-start
 *
 * Variables:
 *   MIGRATION_DATABASE_URL  conexión directa obligatoria para mantenimiento
 *   DATABASE_URL            solo verificación del historial
 *   MIGRATIONS_DIR     directorio de migraciones (por defecto `db/migrations`)
 *   MIGRATION_ROLE     solo informativo: nombre del rol que migra
 *
 * Sale con código 0 si el esquema quedó al día, 1 si hay un error de
 * coherencia o de base de datos y 2 si la configuración es inválida.
 */
import path from 'node:path';
import { Pool } from 'pg';
import { createPgPool, sqlClientFrom } from './pg.js';
import { loadMigrations, runMigrations, verifySchema, MigrationError } from './migrations.js';

function fail(code: number, message: string): never {
  console.error(`migrate: ${message}`);
  process.exit(code);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const allowed = new Set([
    '--apply',
    '--service-start',
    '--dry-run',
    '--prepare-food-bootstrap',
    '--resume-isolated-food-bootstrap',
  ]);
  if (args.some((arg) => !allowed.has(arg))) fail(2, 'opción de migración desconocida');
  const verify = args.includes('--service-start');
  if (
    !args.length ||
    new Set(args).size !== args.length ||
    ((verify || args.includes('--apply')) && args.length !== 1)
  )
    fail(
      2,
      'selecciona un modo explícito y compatible: --service-start, --dry-run, --apply o --prepare-food-bootstrap',
    );
  const prepareFood = args.includes('--prepare-food-bootstrap');
  const resumeFood = args.includes('--resume-isolated-food-bootstrap');
  if (resumeFood && !prepareFood)
    fail(2, 'la recuperación aislada requiere --prepare-food-bootstrap');
  const migrationUrl = verify ? '' : (process.env['MIGRATION_DATABASE_URL'] ?? '').trim();
  const connectionString = verify ? (process.env['DATABASE_URL'] ?? '').trim() : migrationUrl;
  if (!connectionString)
    fail(2, verify ? 'DATABASE_URL es obligatoria' : 'MIGRATION_DATABASE_URL directa obligatoria');
  if (!verify) {
    let endpoint: URL;
    try {
      endpoint = new URL(connectionString);
    } catch {
      fail(2, 'URL de mantenimiento inválida');
    }
    if (
      endpoint.hostname.split('.')[0]?.endsWith('-pooler') ||
      endpoint.searchParams.has('host') ||
      endpoint.searchParams.has('hostaddr')
    )
      fail(2, 'Use el endpoint directo de mantenimiento, sin pooler ni host alternativo');
  }

  const migrationsDir =
    process.env['MIGRATIONS_DIR'] ?? path.resolve(process.cwd(), 'db', 'migrations');
  const dryRun = args.includes('--dry-run');

  let pool: Pool;
  try {
    pool = createPgPool({
      connectionString,
      maxConnections: 1,
      applicationName: 'nemesis-migrate',
    });
  } catch (error) {
    fail(2, String(error instanceof Error ? error.message : error));
  }

  console.log(
    JSON.stringify({
      event: verify ? 'schema.check' : 'migrations.start',
      dir: migrationsDir,
      dryRun,
    }),
  );

  try {
    const manifest = loadMigrations(migrationsDir);
    if (prepareFood && !manifest.some((file) => file.version === '0027'))
      throw new MigrationError('falta 0027 en el manifiesto de preparación');
    // Validate the unmodified prefix with the normal migration lock/checksums.
    // A database already past 0027 is rejected by planMigrations, never rewound.
    const files = prepareFood ? manifest.filter((file) => file.version <= '0027') : manifest;
    const client = await pool.connect();
    try {
      if (verify) {
        await verifySchema(sqlClientFrom(client), files);
        console.log(JSON.stringify({ event: 'schema.compatible', versions: files.length }));
        return;
      }
      const report = await runMigrations(sqlClientFrom(client), files, {
        dryRun,
        resumeFoodBootstrap: resumeFood,
        freshFoodBootstrap: prepareFood && !resumeFood,
      });
      console.log(
        JSON.stringify({
          event: 'migrations.done',
          dryRun: report.dryRun,
          applied: report.applied,
          alreadyApplied: report.alreadyApplied,
          pending: report.pending,
        }),
      );
      if (report.pending.length > 0) {
        console.log(`migrate: ${report.pending.length} migración(es) pendiente(s)`);
      }
    } finally {
      client.release();
    }
  } catch (error) {
    const message = error instanceof MigrationError ? error.message : String(error);
    if (message.includes('0027: unsettled legacy siestas')) {
      console.error(
        'migrate: 0027: unsettled legacy siestas. Mantén los escritores aislados. Antes de liquidar con el runtime 0026, verifica el historial completo de pausas para cada siesta en docs/metabolism/README.md (actualización desde 0026). Si falta evidencia o difieren los offsets, detente sin modificar datos.',
      );
    } else console.error(`migrate: ${message}`);
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

await main();
