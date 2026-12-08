#!/usr/bin/env node
/**
 * CLI de migraciones (ejecución explícita).
 *
 * Uso:
 *   DATABASE_URL=postgres://… node dist/migrate-cli.js [--dry-run]
 *
 * Variables:
 *   DATABASE_URL       cadena de conexión (obligatoria; nunca se imprime)
 *   MIGRATIONS_DIR     directorio de migraciones (por defecto `db/migrations`)
 *   MIGRATION_ROLE     solo informativo: nombre del rol que migra
 *
 * Sale con código 0 si el esquema quedó al día, 1 si hay un error de
 * coherencia o de base de datos y 2 si la configuración es inválida.
 */
import path from 'node:path';
import { Pool } from 'pg';
import { createPgPool, redactConnectionString, sqlClientFrom } from './pg.js';
import { loadMigrations, runMigrations, MigrationError } from './migrations.js';

function fail(code: number, message: string): never {
  console.error(`migrate: ${message}`);
  process.exit(code);
}

async function main(): Promise<void> {
  const connectionString = process.env['DATABASE_URL'] ?? '';
  if (connectionString.trim() === '') {
    fail(2, 'DATABASE_URL es obligatoria');
  }

  const migrationsDir =
    process.env['MIGRATIONS_DIR'] ?? path.resolve(process.cwd(), 'db', 'migrations');
  const dryRun = process.argv.includes('--dry-run');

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
      event: 'migrations.start',
      target: redactConnectionString(connectionString),
      dir: migrationsDir,
      dryRun,
    }),
  );

  try {
    const files = loadMigrations(migrationsDir);
    const client = await pool.connect();
    try {
      const report = await runMigrations(sqlClientFrom(client), files, { dryRun });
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
    console.error(`migrate: ${message}`);
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

await main();
