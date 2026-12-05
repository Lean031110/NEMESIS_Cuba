/**
 * Arranca un servidor PostgreSQL 17 REAL y sin privilegios usando los binarios
 * de `@embedded-postgres/linux-x64` (instalados por `embedded-postgres`).
 *
 * No es PGlite: es el ejecutable `postgres` de verdad, inicializado con
 * `initdb` en un directorio temporal y servido por TCP en localhost.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from 'pg';

const LAB_ROOT = path.resolve(import.meta.dirname, '..');
export const REPO_ROOT = path.resolve(LAB_ROOT, '..', '..');

function resolvePgBin() {
  if (process.env.PGBIN) {
    return process.env.PGBIN;
  }
  return path.join(
    LAB_ROOT,
    'node_modules',
    '@embedded-postgres',
    'linux-x64',
    'native',
    'bin',
  );
}

export const PGBIN = resolvePgBin();

function bin(name) {
  return path.join(PGBIN, name);
}

/** Crea una conexión `pg` normal (TCP) al servidor del laboratorio. */
export function makeClient(server, database = 'postgres') {
  return new Client({
    host: server.host,
    port: server.port,
    user: server.user,
    database,
  });
}

/** Envuelve un `pg.Client` en la interfaz `SqlClient` que espera el runtime. */
export function asSqlClient(client) {
  return {
    async query(text, params) {
      return client.query(text, params);
    },
    async exec(text) {
      // `pg` permite varias sentencias en una sola consulta simple.
      await client.query(text);
    },
  };
}

export const MIGRATIONS = ['0001_runtime_core.sql', '0002_outbox_durable_lease.sql'];

export function readMigrationSql(name = '0001_runtime_core.sql') {
  if (!MIGRATIONS.includes(name)) {
    throw new Error(`migración desconocida: ${name}`);
  }
  return readFileSync(path.join(REPO_ROOT, 'db', 'migrations', name), 'utf8');
}

/** Crea una base adicional en el cluster del laboratorio (p. ej. migraciones). */
export async function createDatabase(server, name) {
  const admin = makeClient(server, 'postgres');
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${JSON.stringify(name)}`).catch((error) => {
      if (!/already exists/.test(String(error.message))) {
        throw error;
      }
    });
  } finally {
    await admin.end();
  }
}

/**
 * Inicializa y arranca un cluster PostgreSQL 17 real.
 * Devuelve `{ host, port, user, dataDir, stop(), version }`.
 */
export async function startPostgres({ database = 'nemesis' } = {}) {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'nemesis-pg17-'));
  const port = 55000 + Math.floor(Math.random() * 4000);
  const host = '127.0.0.1';

  // initdb exige un directorio vacío: el socket se crea DESPUÉS.
  execFileSync(bin('initdb'), ['-D', dataDir, '-U', 'postgres', '--auth=trust', '--no-sync'], {
    stdio: 'ignore',
  });
  const socketDir = path.join(dataDir, 'sock');
  mkdirSync(socketDir, { recursive: true });

  execFileSync(
    bin('pg_ctl'),
    [
      '-D',
      dataDir,
      '-o',
      `-p ${port} -k ${socketDir} -h ${host} -c fsync=off -c full_page_writes=off`,
      '-l',
      path.join(dataDir, 'server.log'),
      '-w',
      'start',
    ],
    { stdio: 'ignore' },
  );

  const server = { host, port, user: 'postgres', dataDir };
  const admin = makeClient(server, 'postgres');
  await admin.connect();
  const versionRow = await admin.query('SELECT version()');
  const version = versionRow.rows[0].version;
  await admin.query(`CREATE DATABASE ${JSON.stringify(database)}`).catch(async (error) => {
    if (!/already exists/.test(String(error.message))) {
      throw error;
    }
  });
  await admin.end();

  server.version = version;
  server.stop = async () => {
    try {
      execFileSync(bin('pg_ctl'), ['-D', dataDir, '-m', 'immediate', '-w', 'stop'], {
        stdio: 'ignore',
      });
    } catch {
      // el servidor puede haber muerto ya (prueba de caída)
    }
    rmSync(dataDir, { recursive: true, force: true });
  };
  return server;
}

/** Espera hasta que `check()` devuelva verdadero o venza el tiempo. */
export async function waitFor(check, { timeoutMs = 10000, intervalMs = 100 } = {}) {
  const started = Date.now();
  for (;;) {
    if (await check()) {
      return true;
    }
    if (Date.now() - started > timeoutMs) {
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
