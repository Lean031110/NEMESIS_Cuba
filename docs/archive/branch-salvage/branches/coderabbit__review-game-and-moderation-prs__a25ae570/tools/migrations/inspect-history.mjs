/** Diagnóstico de solo lectura. La coincidencia del historial NO autoriza migrar. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
  createPgPool,
  loadMigrations,
  parseMigrations,
} from '../../packages/runtime/dist/index.js';

export const current = loadMigrations(
  fileURLToPath(new URL('../../db/migrations/', import.meta.url)),
);
// Copias exactas de 6c4cd77276f658f90e602a5c9e278303abb0b680, fuera de db/migrations.
export const portal = parseMigrations([
  ...current.slice(0, 17),
  ...['0018_public_portal.sql', '0019_admin_presence_editorial.sql'].map((name) => ({
    name,
    sql: readFileSync(new URL('./fixtures/legacy-pr44/' + name, import.meta.url), 'utf8'),
  })),
]);

export async function inspectHistory(client) {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await client.query('SET LOCAL search_path = pg_catalog');
    await client.query("SET LOCAL statement_timeout = '15s'");
    const { rows } = await client.query(
      'SELECT version, name, checksum FROM public.schema_migrations ORDER BY version',
    );
    const matches = (files) =>
      rows.length === files.length &&
      files.every(
        ({ version, name, checksum }, i) =>
          rows[i].version === version && rows[i].name === name && rows[i].checksum === checksum,
      );
    const history = matches(current) ? 'canonical' : matches(portal) ? 'portal-44' : 'unknown';
    // Solo metadatos. Comparar con una referencia en la misma versión de PostgreSQL.
    const { rows: structure } = await client.query(`
      SELECT c.relname AS relation, c.relkind AS kind, a.attname AS column_name,
             format_type(a.atttypid,a.atttypmod) AS type, a.attnotnull AS required,
             pg_get_expr(d.adbin,d.adrelid) AS default_expr,
             pg_get_indexdef(i.indexrelid) AS index_def
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
        LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
        LEFT JOIN pg_index i ON i.indexrelid=c.oid
       WHERE n.nspname='public' AND c.relkind IN ('r','p','i','I')
       ORDER BY c.relname COLLATE "C", a.attnum`);
    const { rows: constraints } = await client.query(`
      SELECT c.relname, k.conname, k.convalidated, pg_get_constraintdef(k.oid) AS definition
      FROM pg_constraint k JOIN pg_class c ON k.conrelid=c.oid
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'
      ORDER BY c.relname COLLATE "C", k.conname COLLATE "C"`);
    const schemaHash = createHash('sha256')
      .update(JSON.stringify([structure, constraints]))
      .digest('hex');
    return { history, schemaHash, migrations: rows };
  } finally {
    await client.query('ROLLBACK');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const connectionString = process.env['STAGING_READONLY_URL'];
  if (!connectionString) throw new Error('Falta STAGING_READONLY_URL');
  const pool = createPgPool({
    connectionString,
    maxConnections: 1,
    applicationName: 'inspect-history',
  });
  try {
    const client = await pool.connect();
    try {
      const report = await inspectHistory(client);
      console.log(JSON.stringify(report, null, 2));
      if (report.history !== 'canonical') process.exitCode = 2;
    } finally {
      client.release(true);
    }
  } catch {
    console.error('Inspección incompleta: comprueba conexión, permisos e historial.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
