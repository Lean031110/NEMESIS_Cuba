/**
 * Adaptadores de PostgreSQL para procesos de larga vida (P1).
 *
 * - El pool es el único punto que conoce `pg` y la cadena de conexión.
 * - `sqlClientFrom` adapta un pool o un cliente dedicado a la interfaz
 *   `SqlClient` que usa el runtime; el worker necesita un cliente dedicado
 *   porque sus operaciones abren transacción.
 * - `redactConnectionString` elimina la contraseña antes de cualquier log:
 *   la cadena completa nunca debe aparecer en consola, en un error HTTP ni en
 *   un artefacto.
 */
import { Pool, type QueryResult, type QueryResultRow } from 'pg';
import type { SqlClient } from './postgres.js';

export interface PgConfig {
  /** `postgres://usuario:local@host:puerto/base` (nunca se registra). */
  readonly connectionString: string;
  readonly maxConnections?: number;
  readonly idleTimeoutMs?: number;
  readonly connectionTimeoutMs?: number;
  readonly statementTimeoutMs?: number;
  readonly applicationName?: string;
}

export class PgConfigError extends Error {
  override readonly name: string = 'PgConfigError';
}

function requirePositiveInt(value: number | undefined, label: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new PgConfigError(`${label} inválido: ${String(value)}`);
  }
  return value;
}

/** Valida la configuraración y crea el pool. No conecta todavía. */
export function createPgPool(config: PgConfig): Pool {
  if (config.connectionString.trim() === '') {
    throw new PgConfigError('la cadena de conexión está vacía');
  }
  let parsed: URL;
  try {
    // pg-connection-string also accepts userinfo with an empty host for Unix sockets.
    parsed = new URL(
      config.connectionString.replace(/^(postgres(?:ql)?:\/\/[^/?#]*@)\//i, '$1localhost/'),
    );
  } catch {
    throw new PgConfigError('la cadena de conexión no es una URL válida');
  }
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) {
    throw new PgConfigError(`protocolo no admitido: ${parsed.protocol}`);
  }

  return new Pool({
    connectionString: config.connectionString,
    max: requirePositiveInt(config.maxConnections, 'maxConnections') ?? 10,
    idleTimeoutMillis: requirePositiveInt(config.idleTimeoutMs, 'idleTimeoutMs') ?? 30_000,
    connectionTimeoutMillis:
      requirePositiveInt(config.connectionTimeoutMs, 'connectionTimeoutMs') ?? 5_000,
    statement_timeout: requirePositiveInt(config.statementTimeoutMs, 'statementTimeoutMs'),
    application_name: config.applicationName ?? 'nemesis',
  });
}

/** Adapta cualquier objeto con `query` a la interfaz del runtime. */
export function sqlClientFrom(queryable: {
  query(text: string, params?: readonly unknown[]): Promise<QueryResult<QueryResultRow>>;
}): SqlClient {
  return {
    async query(text, params) {
      const result = await queryable.query(text, params === undefined ? undefined : [...params]);
      return { rows: result.rows };
    },
    async exec(text) {
      await queryable.query(text);
    },
  };
}

/** Toma un cliente dedicado, ejecuta y lo devuelve siempre al pool. */
export async function withPgClient<T>(
  pool: Pool,
  fn: (client: SqlClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    return await fn(sqlClientFrom(client));
  } finally {
    client.release();
  }
}

/** Cadena de conexión sin contraseña, apta para logs. */
export function redactConnectionString(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    if (parsed.password !== '') {
      parsed.password = '***';
    }
    return parsed.toString();
  } catch {
    return '<cadena de conexión no analizable>';
  }
}

export interface DatabaseProbe {
  readonly database: string;
  readonly serverVersion: string;
  readonly currentUser: string;
}

/** Comprueba que la base responde y devuelve datos no sensibles. */
export async function probeDatabase(pool: Pool): Promise<DatabaseProbe> {
  const result = await pool.query<{ database: string; server: string; user: string }>(
    'SELECT current_database() AS database, version() AS server, current_user AS "user"',
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new Error('la consulta de sondeo no devolvió filas');
  }
  return {
    database: row.database,
    serverVersion: row.server.split(' ').slice(0, 2).join(' '),
    currentUser: row.user,
  };
}

/** Espera acotada a que el servidor acepte conexiones (arranque de contenedores). */
export async function waitForDatabase(
  pool: Pool,
  options: { attempts?: number; delayMs?: number } = {},
): Promise<DatabaseProbe> {
  const attempts = options.attempts ?? 30;
  const delayMs = options.delayMs ?? 1_000;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await probeDatabase(pool);
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw new Error(`la base de datos no respondió tras ${attempts} intentos: ${String(lastError)}`);
}
