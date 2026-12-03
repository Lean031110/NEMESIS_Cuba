export type NodeEnv = 'development' | 'test' | 'staging' | 'production';

export interface ApiEnv {
  nodeEnv: NodeEnv;
  port: number;
}

export interface EnvIssue {
  field: 'NODE_ENV' | 'PORT';
  message: string;
}

export interface ApiEnvResult {
  env: ApiEnv | null;
  issues: EnvIssue[];
}

const NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'staging', 'production'];

const DEFAULT_PORT = 3000;

/**
 * Valida el entorno del servicio API en el arranque (prompt §5A: validación
 * de entorno). Reglas: NODE_ENV opcional con valor conocido; PORT opcional
 * entero 1–65535. Nunca lanza: devuelve issues para que el proceso falle con
 * un mensaje exacto y auditable.
 */
export function parseApiEnv(source: Record<string, string | undefined>): ApiEnvResult {
  const issues: EnvIssue[] = [];

  const rawNodeEnv = source['NODE_ENV'] ?? 'development';
  if (!NODE_ENVS.includes(rawNodeEnv as NodeEnv)) {
    issues.push({
      field: 'NODE_ENV',
      message: `valor no reconocido: ${rawNodeEnv}`,
    });
  }

  const rawPort = source['PORT'] ?? String(DEFAULT_PORT);
  const port = Number.parseInt(rawPort, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || String(port) !== rawPort.trim()) {
    issues.push({
      field: 'PORT',
      message: `se esperaba un entero entre 1 y 65535, recibido: ${rawPort}`,
    });
  }

  if (issues.length > 0) {
    return { env: null, issues };
  }

  return {
    env: {
      nodeEnv: rawNodeEnv as NodeEnv,
      port: Number.isInteger(port) ? port : DEFAULT_PORT,
    },
    issues,
  };
}
