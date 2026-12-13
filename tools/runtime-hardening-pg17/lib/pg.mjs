/**
 * Arranca un servidor PostgreSQL REAL y sin privilegios.
 *
 * Dos modos:
 *  1. Local (por defecto): binarios de PostgreSQL (17 o 18) indicados por
 *     `PGBIN` (o los de `@embedded-postgres/linux-x64`), inicializados con
 *     `initdb` en un directorio temporal y servidos por TCP en localhost.
 *  2. CI / servidor externo: `NEMESIS_TEST_PG_URL` apunta a un PostgreSQL ya
 *     arrancado (por ejemplo el servicio `postgres:18` de GitHub Actions). El
 *     laboratorio crea bases desechables y las borra al terminar.
 *
 * En ambos casos las bases son desechables y los datos sintéticos.
 *
 * `NEMESIS_PG_FSYNC=on` activa fsync/full_page_writes. Por defecto están
 * apagados para acelerar el laboratorio: eso NO es evidencia de durabilidad
 * física y el informe lo declara.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from 'pg';

const LAB_ROOT = path.resolve(import.meta.dirname, '..');
export const REPO_ROOT = path.resolve(LAB_ROOT, '..', '..');

function resolvePgBin() {
  if (process.env.PGBIN) {
    return process.env.PGBIN;
  }
  return path.join(LAB_ROOT, 'node_modules', '@embedded-postgres', 'linux-x64', 'native', 'bin');
}

export const PGBIN = resolvePgBin();

function bin(name) {
  return path.join(PGBIN, name);
}

/** Los binarios embebidos enlazan libpq/ICU desde su propio `native/lib`. */
function pgEnv() {
  const lib = path.join(path.dirname(PGBIN), 'lib');
  const previous = process.env.LD_LIBRARY_PATH;
  return {
    ...process.env,
    LD_LIBRARY_PATH: previous ? `${lib}:${previous}` : lib,
  };
}

// Keep connection options (including TLS) when selecting a disposable database.
const externalUrls = new WeakMap();
export function externalDatabaseUrl(server, database) {
  const base = externalUrls.get(server);
  if (!base) return undefined;
  const url = new URL(base);
  url.pathname = '/' + encodeURIComponent(database);
  return url.toString();
}

// Pools, child processes and one-off clients use identical options.
export function labDatabaseUrl(server, database) {
  const external = externalDatabaseUrl(server, database);
  if (external) return external;
  const url = new URL('postgres://localhost');
  url.hostname = server.host;
  url.port = String(server.port);
  url.username = server.user;
  if (server.password !== undefined) url.password = server.password;
  url.pathname = '/' + encodeURIComponent(database);
  return url.toString();
}

/** Crea una conexión `pg` normal (TCP) al servidor del laboratorio. */
export function makeClient(server, database = 'postgres') {
  const connectionString = externalDatabaseUrl(server, database);
  if (connectionString) return new Client({ connectionString });
  return new Client({
    host: server.host,
    port: server.port,
    user: server.user,
    ...(server.password === undefined ? {} : { password: server.password }),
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

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');

/** Migraciones versionadas presentes en `db/migrations`, en orden. */
export function listMigrations() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name))
    .sort();
}

export const MIGRATIONS = listMigrations();

export function readMigrationSql(name = MIGRATIONS[0]) {
  if (!MIGRATIONS.includes(name)) {
    throw new Error(`migración desconocida: ${name} (disponibles: ${MIGRATIONS.join(', ')})`);
  }
  return readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8');
}

/** Crea (o recrea) una base adicional en el cluster del laboratorio. */
export async function createDatabase(server, name) {
  const admin = makeClient(server, 'postgres');
  await admin.connect();
  try {
    if (server.source === 'external') {
      // El servicio de CI es desechable: se recrea para partir de cero.
      await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(name)} WITH (FORCE)`);
    }
    await admin.query(`CREATE DATABASE ${quoteIdent(name)}`).catch((error) => {
      if (!/already exists/.test(String(error.message))) {
        throw error;
      }
    });
  } finally {
    await admin.end();
  }
}

function quoteIdent(name) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) {
    throw new Error(`nombre de base inválido: ${name}`);
  }
  return `"${name}"`;
}

/** Dedicated disposable-database control connection; bound connect, queries and shutdown. */
export async function labAdmin(connectionString, work) {
  const url = new URL(connectionString);
  url.searchParams.set('connect_timeout', '3');
  const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 3000 });
  let failure;
  const remember = (error) => {
    failure ??= error;
  };
  client.on('error', remember);
  const deadline = setTimeout(
    () => client.connection.stream.destroy(new Error('timeout de administración de laboratorio')),
    15000,
  );
  try {
    await client.connect();
    await work((text) => client.query({ text, query_timeout: 5000 }));
  } catch (error) {
    remember(error);
  }
  try {
    await client.end();
  } catch (error) {
    remember(error);
  } finally {
    clearTimeout(deadline);
    client.off('error', remember);
  }
  if (failure) throw failure;
}

async function attachExternal(url, database) {
  const parsed = new URL(url);
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) {
    throw new Error(`NEMESIS_TEST_PG_URL debe ser postgres:// (recibido ${parsed.protocol})`);
  }
  const server = {
    source: 'external',
    host: parsed.hostname,
    port: Number(parsed.port === '' ? 5432 : parsed.port),
    user: decodeURIComponent(parsed.username) || 'postgres',
    ...(parsed.password === '' ? {} : { password: decodeURIComponent(parsed.password) }),
    dataDir: null,
  };

  if (!parsed.username) parsed.username = server.user;
  externalUrls.set(server, parsed.toString());
  const control = externalDatabaseUrl(server, 'postgres');
  await labAdmin(control, async (query) => {
    server.version = (await query('SELECT version()')).rows[0].version;
    await query(`DROP DATABASE IF EXISTS ${quoteIdent(database)} WITH (FORCE)`);
    await query(`CREATE DATABASE ${quoteIdent(database)}`);
  });
  server.stop = () =>
    labAdmin(control, (query) =>
      query(`DROP DATABASE IF EXISTS ${quoteIdent(database)} WITH (FORCE)`),
    );
  return server;
}

/**
 * Inicializa y arranca un cluster PostgreSQL real, o se conecta a uno externo.
 * Devuelve `{ source, host, port, user, dataDir, stop(), version }`.
 *
 * La limpieza se garantiza también cuando `initdb`, `pg_ctl` o la conexión
 * inicial fallan: el directorio temporal y el proceso no quedan vivos.
 */
export async function startPostgres({
  database = 'nemesis',
  externalUrl = process.env.NEMESIS_TEST_PG_URL?.trim(),
} = {}) {
  if (externalUrl) {
    return attachExternal(externalUrl, database);
  }

  const dataDir = mkdtempSync(path.join(tmpdir(), 'nemesis-pg-'));
  const port = 55000 + Math.floor(Math.random() * 4000);
  const host = '127.0.0.1';
  const fsync = process.env.NEMESIS_PG_FSYNC === 'on' ? 'on' : 'off';
  let started = false;
  let stopped = false;

  const stopProcess = () => {
    try {
      execFileSync(bin('pg_ctl'), ['-D', dataDir, '-m', 'immediate', '-w', 'stop'], {
        stdio: 'ignore',
        env: pgEnv(),
      });
    } catch {
      // el servidor puede haber muerto ya (prueba de caída)
    }
  };

  // `process.exit()` no ejecuta `finally`: sin este gancho, un fallo de una
  // prueba deja el cluster embebido vivo y el siguiente laboratorio choca con
  // el puerto/directorio. El manejador es síncrono a propósito.
  const cleanup = () => {
    if (stopped) {
      return;
    }
    stopped = true;
    if (started) {
      stopProcess();
    }
    rmSync(dataDir, { recursive: true, force: true });
  };
  process.once('exit', cleanup);

  try {
    // initdb exige un directorio vacío: el socket se crea DESPUÉS.
    execFileSync(bin('initdb'), ['-D', dataDir, '-U', 'postgres', '--auth=trust', '--no-sync'], {
      stdio: 'ignore',
      env: pgEnv(),
    });
    const socketDir = path.join(dataDir, 'sock');
    mkdirSync(socketDir, { recursive: true });

    execFileSync(
      bin('pg_ctl'),
      [
        '-D',
        dataDir,
        '-o',
        `-p ${port} -k ${socketDir} -h ${host} -c fsync=${fsync} -c full_page_writes=${fsync}`,
        '-l',
        path.join(dataDir, 'server.log'),
        '-w',
        'start',
      ],
      { stdio: 'ignore', env: pgEnv() },
    );
    started = true;

    const server = { source: 'embedded', host, port, user: 'postgres', dataDir, fsync };
    const admin = makeClient(server, 'postgres');
    await admin.connect();
    const versionRow = await admin.query('SELECT version()');
    server.version = versionRow.rows[0].version;
    await admin.query(`CREATE DATABASE ${quoteIdent(database)}`).catch((error) => {
      if (!/already exists/.test(String(error.message))) {
        throw error;
      }
    });
    await admin.end();

    server.stop = async () => {
      process.removeListener('exit', cleanup);
      cleanup();
    };
    return server;
  } catch (error) {
    process.removeListener('exit', cleanup);
    cleanup();
    throw error;
  }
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
