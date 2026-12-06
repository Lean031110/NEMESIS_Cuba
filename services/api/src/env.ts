export type NodeEnv = 'development' | 'test' | 'staging' | 'production';

export interface ApiEnv {
  nodeEnv: NodeEnv;
  port: number;
  /** Cadena de conexión completa. Nunca se registra ni se devuelve por HTTP. */
  databaseUrl: string;
  dbPoolMax: number;
  shutdownTimeoutMs: number;
}

export interface EnvIssue {
  field: 'NODE_ENV' | 'PORT' | 'DATABASE_URL' | 'DB_POOL_MAX' | 'SHUTDOWN_TIMEOUT_MS';
  message: string;
}

export interface ApiEnvResult {
  env: ApiEnv | null;
  issues: EnvIssue[];
}

const NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'staging', 'production'];

const DEFAULT_PORT = 3000;
const DEFAULT_POOL_MAX = 10;
const DEFAULT_SHUTDOWN_MS = 10_000;

function parseInteger(
  raw: string,
  field: EnvIssue['field'],
  min: number,
  max: number,
  issues: EnvIssue[],
): number {
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max || String(value) !== raw.trim()) {
    issues.push({
      field,
      message: `se esperaba un entero entre ${min} y ${max}, recibido: ${raw}`,
    });
    return min;
  }
  return value;
}

/**
 * Valida el entorno del servicio API en el arranque. Nunca lanza: devuelve
 * `issues` para que el proceso falle con un mensaje exacto y auditable.
 *
 * `DATABASE_URL` es obligatoria: sin base no hay persistencia y el servicio no
 * debe arrancar «a medias».
 */
export function parseApiEnv(source: Record<string, string | undefined>): ApiEnvResult {
  const issues: EnvIssue[] = [];

  const rawNodeEnv = source['NODE_ENV'] ?? 'development';
  if (!NODE_ENVS.includes(rawNodeEnv as NodeEnv)) {
    issues.push({ field: 'NODE_ENV', message: `valor no reconocido: ${rawNodeEnv}` });
  }

  const port = parseInteger(source['PORT'] ?? String(DEFAULT_PORT), 'PORT', 1, 65535, issues);
  const dbPoolMax = parseInteger(
    source['DB_POOL_MAX'] ?? String(DEFAULT_POOL_MAX),
    'DB_POOL_MAX',
    1,
    100,
    issues,
  );
  const shutdownTimeoutMs = parseInteger(
    source['SHUTDOWN_TIMEOUT_MS'] ?? String(DEFAULT_SHUTDOWN_MS),
    'SHUTDOWN_TIMEOUT_MS',
    100,
    120_000,
    issues,
  );

  const databaseUrl = (source['DATABASE_URL'] ?? '').trim();
  if (databaseUrl === '') {
    issues.push({ field: 'DATABASE_URL', message: 'requerida y sin valor' });
  } else {
    try {
      const parsed = new URL(databaseUrl);
      if (!/^postgres(ql)?:$/.test(parsed.protocol)) {
        issues.push({
          field: 'DATABASE_URL',
          message: `se esperaba postgres://, recibido ${parsed.protocol}`,
        });
      }
      if (parsed.hostname === '') {
        issues.push({ field: 'DATABASE_URL', message: 'la URL no incluye host' });
      }
      if (parsed.pathname.replace('/', '') === '') {
        issues.push({ field: 'DATABASE_URL', message: 'la URL no incluye base de datos' });
      }
    } catch {
      issues.push({ field: 'DATABASE_URL', message: 'no es una URL válida' });
    }
  }

  if (issues.length > 0) {
    return { env: null, issues };
  }

  return {
    env: {
      nodeEnv: rawNodeEnv as NodeEnv,
      port,
      databaseUrl,
      dbPoolMax,
      shutdownTimeoutMs,
    },
    issues,
  };
}
