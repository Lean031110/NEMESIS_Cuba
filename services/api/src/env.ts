export type NodeEnv = 'development' | 'test' | 'staging' | 'production';
export type MailTransportKind = 'capture' | 'smtp' | 'brevo_api' | 'disabled';

export interface ApiEnv {
  nodeEnv: NodeEnv;
  /** Mundo que se aprovisiona al arrancar (no se crea desde una lectura). */
  worldId: string;
  port: number;
  /** Cadena de conexión completa. Nunca se registra ni se devuelve por HTTP. */
  databaseUrl: string;
  dbPoolMax: number;
  shutdownTimeoutMs: number;
  /** Reintentos de arranque del kernel y recuperación periódica. */
  kernelStartAttempts: number;
  kernelRetryDelayMs: number;
  kernelRetryMaxDelayMs: number;
  kernelRecoveryIntervalMs: number;
  /** Chat: interruptores de producto, límites y moderación. */
  tickMs: number;
  lifeRates: { energyDecayPerHour: number; satietyDecayPerHour: number };
  chatEnabled: boolean;
  chatPrivateEnabled: boolean;
  notificationsEnabled: boolean;
  chatNationalWriteEnabled: boolean;
  chatAllowLinks: boolean;
  chatMaxMessageLength: number;
  chatRateLimitPerMinute: number;
  chatPlayerRateLimitPerMinute: number;
  chatNewAccountMinAgeMs: number;
  chatTestChannelsEnabled: boolean;
  /** Identidad propia (P2.1). */
  appOrigin: string;
  mailTransport: MailTransportKind;
  /** `false` permite registrarse y entrar sin verificar el correo. */
  emailVerificationRequired: boolean;
  smtpUrl: string | null;
  /** Remitente autorizado por el proveedor SMTP; nunca se deduce del dominio. */
  mailFrom: string | null;
  /** Clave de API de Brevo; null si no se usa el transporte `brevo_api`. */
  brevoApiKey: string | null;
  /** Secreto compartido con el proxy de borde; null desactiva la comprobación. */
  edgeProxySecret: string | null;
  /** Clave de 32+ caracteres para cifrar secretos TOTP administrativos. */
  adminSecretKey: string | null;
  sessionTtlMs: number;
  emailTokenTtlMs: number;
  resetTokenTtlMs: number;
  /** Staging: autorización explícita para reglas TEST_ONLY. Producción: false. */
  economyRuleSetAllowTestOnly: boolean;
  /** Token de administración de despliegue; null = sin administradores. */
  adminToken: string | null;
}

export interface EnvIssue {
  field:
    | 'NODE_ENV'
    | 'WORLD_ID'
    | 'PORT'
    | 'TICK_MS'
    | 'DATABASE_URL'
    | 'DB_POOL_MAX'
    | 'SHUTDOWN_TIMEOUT_MS'
    | 'KERNEL_START_ATTEMPTS'
    | 'KERNEL_RETRY_DELAY_MS'
    | 'KERNEL_RETRY_MAX_DELAY_MS'
    | 'KERNEL_RECOVERY_INTERVAL_MS'
    | 'METABOLISM_ENERGY_DECAY_PER_HOUR'
    | 'METABOLISM_SATIETY_DECAY_PER_HOUR'
    | 'METABOLISM_HUNGER_GAIN_PER_HOUR'
    | 'CHAT_ENABLED'
    | 'CHAT_PRIVATE_ENABLED'
    | 'NOTIFICATIONS_ENABLED'
    | 'CHAT_NATIONAL_WRITE_ENABLED'
    | 'CHAT_ALLOW_LINKS'
    | 'CHAT_MAX_MESSAGE_LENGTH'
    | 'CHAT_RATE_LIMIT_PER_MINUTE'
    | 'CHAT_PLAYER_RATE_LIMIT_PER_MINUTE'
    | 'CHAT_NEW_ACCOUNT_MIN_AGE_MS'
    | 'CHAT_TEST_CHANNELS_ENABLED'
    | 'APP_ORIGIN'
    | 'MAIL_TRANSPORT'
    | 'EMAIL_VERIFICATION_REQUIRED'
    | 'SMTP_URL'
    | 'MAIL_FROM'
    | 'BREVO_API_KEY'
    | 'EDGE_PROXY_SECRET'
    | 'ADMIN_SECRET_KEY'
    | 'SESSION_TTL_MS'
    | 'EMAIL_TOKEN_TTL_MS'
    | 'RESET_TOKEN_TTL_MS'
    | 'ECONOMY_RULE_SET_ALLOW_TEST_ONLY'
    | 'ADMIN_TOKEN';
  message: string;
}

export interface ApiEnvResult {
  env: ApiEnv | null;
  issues: EnvIssue[];
}

const NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'staging', 'production'];
const MAIL_TRANSPORTS: readonly MailTransportKind[] = ['capture', 'smtp', 'brevo_api', 'disabled'];

const DEFAULT_PORT = 3000;
const DEFAULT_POOL_MAX = 10;
const DEFAULT_SHUTDOWN_MS = 10_000;
const DEFAULT_KERNEL_ATTEMPTS = 5;
const DEFAULT_KERNEL_RETRY_DELAY_MS = 250;
const DEFAULT_KERNEL_RETRY_MAX_DELAY_MS = 4_000;
const DEFAULT_KERNEL_RECOVERY_INTERVAL_MS = 15_000;
const DEFAULT_CHAT_MAX_MESSAGE_LENGTH = 1_000;
const DEFAULT_CHAT_RATE_LIMIT_PER_MINUTE = 20;
const DEFAULT_CHAT_PLAYER_RATE_LIMIT_PER_MINUTE = 60;
const DEFAULT_CHAT_NEW_ACCOUNT_MIN_AGE_MS = 0;
const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1_000;
const DEFAULT_EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1_000;
const DEFAULT_RESET_TOKEN_TTL_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * 60 * 60 * 1_000;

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

function parseHttpOrigin(
  raw: string,
  field: EnvIssue['field'],
  nodeEnv: NodeEnv,
  issues: EnvIssue[],
): string {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      issues.push({ field, message: `se esperaba http(s), recibido ${parsed.protocol}` });
    }
    if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
      issues.push({ field, message: 'debe ser un origen sin ruta, query ni fragmento' });
    }
    if ((nodeEnv === 'staging' || nodeEnv === 'production') && parsed.protocol !== 'https:') {
      issues.push({ field, message: 'staging y producción exigen HTTPS' });
    }
    return parsed.origin;
  } catch {
    issues.push({ field, message: 'no es una URL válida' });
    return 'http://localhost:5173';
  }
}

/**
 * Valida el entorno del servicio API en el arranque. Nunca lanza: devuelve
 * `issues` para que el proceso falle con un mensaje exacto y auditable.
 *
 * `DATABASE_URL` es obligatoria: sin base no hay persistencia y el servicio no
 * debe arrancar «a medias».
 *
 * Correo: `capture` solo es válido fuera de producción y es el adaptador de
 * pruebas/desarrollo; en producción el valor por defecto es `disabled`, lo que
 * impide el registro público hasta configurar `MAIL_TRANSPORT=brevo_api` con
 * `BREVO_API_KEY` y `MAIL_FROM` (o SMTP donde esté permitido). Nunca se
 * inventan credenciales.
 */
export function parseApiEnv(source: Record<string, string | undefined>): ApiEnvResult {
  const issues: EnvIssue[] = [];

  const rawNodeEnv = source['NODE_ENV'] ?? 'development';
  if (!NODE_ENVS.includes(rawNodeEnv as NodeEnv)) {
    issues.push({ field: 'NODE_ENV', message: `valor no reconocido: ${rawNodeEnv}` });
  }
  const nodeEnv = rawNodeEnv as NodeEnv;

  const worldId = (source['WORLD_ID'] ?? 'nemesis-cuba').trim();
  if (worldId === '' || worldId.length > 64) {
    issues.push({ field: 'WORLD_ID', message: 'requerido, entre 1 y 64 caracteres' });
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

  const kernelStartAttempts = parseInteger(
    source['KERNEL_START_ATTEMPTS'] ?? String(DEFAULT_KERNEL_ATTEMPTS),
    'KERNEL_START_ATTEMPTS',
    1,
    20,
    issues,
  );
  const kernelRetryDelayMs = parseInteger(
    source['KERNEL_RETRY_DELAY_MS'] ?? String(DEFAULT_KERNEL_RETRY_DELAY_MS),
    'KERNEL_RETRY_DELAY_MS',
    0,
    60_000,
    issues,
  );
  const kernelRetryMaxDelayMs = parseInteger(
    source['KERNEL_RETRY_MAX_DELAY_MS'] ?? String(DEFAULT_KERNEL_RETRY_MAX_DELAY_MS),
    'KERNEL_RETRY_MAX_DELAY_MS',
    0,
    300_000,
    issues,
  );
  const kernelRecoveryIntervalMs = parseInteger(
    source['KERNEL_RECOVERY_INTERVAL_MS'] ?? String(DEFAULT_KERNEL_RECOVERY_INTERVAL_MS),
    'KERNEL_RECOVERY_INTERVAL_MS',
    1_000,
    600_000,
    issues,
  );

  const isProductionLike = nodeEnv === 'staging' || nodeEnv === 'production';
  const parseBool = (
    field: EnvIssue['field'],
    raw: string | undefined,
    fallback: boolean,
  ): boolean => {
    if (raw === undefined || raw.trim() === '') return fallback;
    const value = raw.trim().toLowerCase();
    if (value !== 'true' && value !== 'false') {
      issues.push({ field, message: `se esperaba true o false, recibido: ${raw}` });
      return fallback;
    }
    return value === 'true';
  };
  const tickMs = parseInteger(source['TICK_MS'] || '60000', 'TICK_MS', 1, 86400000, issues);
  const satietyField =
    source['METABOLISM_SATIETY_DECAY_PER_HOUR'] === undefined &&
    source['METABOLISM_HUNGER_GAIN_PER_HOUR'] !== undefined
      ? 'METABOLISM_HUNGER_GAIN_PER_HOUR'
      : 'METABOLISM_SATIETY_DECAY_PER_HOUR';
  const lifeRates = {
    energyDecayPerHour: parseInteger(
      source['METABOLISM_ENERGY_DECAY_PER_HOUR'] || '3',
      'METABOLISM_ENERGY_DECAY_PER_HOUR',
      0,
      20,
      issues,
    ),
    satietyDecayPerHour: parseInteger(source[satietyField] || '4', satietyField, 0, 20, issues),
  };
  const chatEnabled = parseBool('CHAT_ENABLED', source['CHAT_ENABLED'], !isProductionLike);
  const notificationsEnabled = parseBool(
    'NOTIFICATIONS_ENABLED',
    source['NOTIFICATIONS_ENABLED'],
    true,
  );
  const chatPrivateEnabled = parseBool(
    'CHAT_PRIVATE_ENABLED',
    source['CHAT_PRIVATE_ENABLED'],
    true,
  );
  const chatNationalWriteEnabled = parseBool(
    'CHAT_NATIONAL_WRITE_ENABLED',
    source['CHAT_NATIONAL_WRITE_ENABLED'],
    false,
  );
  const chatAllowLinks = parseBool('CHAT_ALLOW_LINKS', source['CHAT_ALLOW_LINKS'], false);
  const chatTestChannelsEnabled = parseBool(
    'CHAT_TEST_CHANNELS_ENABLED',
    source['CHAT_TEST_CHANNELS_ENABLED'],
    !isProductionLike,
  );
  const chatMaxMessageLength = parseInteger(
    source['CHAT_MAX_MESSAGE_LENGTH'] ?? String(DEFAULT_CHAT_MAX_MESSAGE_LENGTH),
    'CHAT_MAX_MESSAGE_LENGTH',
    100,
    2_000,
    issues,
  );
  const chatRateLimitPerMinute = parseInteger(
    source['CHAT_RATE_LIMIT_PER_MINUTE'] ?? String(DEFAULT_CHAT_RATE_LIMIT_PER_MINUTE),
    'CHAT_RATE_LIMIT_PER_MINUTE',
    1,
    120,
    issues,
  );
  const chatPlayerRateLimitPerMinute = parseInteger(
    source['CHAT_PLAYER_RATE_LIMIT_PER_MINUTE'] ??
      String(DEFAULT_CHAT_PLAYER_RATE_LIMIT_PER_MINUTE),
    'CHAT_PLAYER_RATE_LIMIT_PER_MINUTE',
    1,
    600,
    issues,
  );
  const chatNewAccountMinAgeMs = parseInteger(
    source['CHAT_NEW_ACCOUNT_MIN_AGE_MS'] ?? String(DEFAULT_CHAT_NEW_ACCOUNT_MIN_AGE_MS),
    'CHAT_NEW_ACCOUNT_MIN_AGE_MS',
    0,
    30 * DAY_MS,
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

  const isProduction = nodeEnv === 'staging' || nodeEnv === 'production';
  const rawAllowTestOnly = source['ECONOMY_RULE_SET_ALLOW_TEST_ONLY']?.trim().toLowerCase();
  const defaultAllowTestOnly = nodeEnv === 'development' || nodeEnv === 'test';
  let economyRuleSetAllowTestOnly = defaultAllowTestOnly;
  if (rawAllowTestOnly !== undefined && rawAllowTestOnly !== '') {
    if (rawAllowTestOnly !== 'true' && rawAllowTestOnly !== 'false') {
      issues.push({
        field: 'ECONOMY_RULE_SET_ALLOW_TEST_ONLY',
        message: `se esperaba true o false, recibido: ${rawAllowTestOnly}`,
      });
    } else {
      economyRuleSetAllowTestOnly = rawAllowTestOnly === 'true';
    }
  }
  if (nodeEnv === 'production' && economyRuleSetAllowTestOnly) {
    issues.push({
      field: 'ECONOMY_RULE_SET_ALLOW_TEST_ONLY',
      message: 'prohibido en producción: solo se aceptan reglas APPROVED',
    });
  }

  const rawMail = (source['MAIL_TRANSPORT'] ?? (isProduction ? 'disabled' : 'capture')).trim();
  let mailTransport: MailTransportKind = 'disabled';
  if (!MAIL_TRANSPORTS.includes(rawMail as MailTransportKind)) {
    issues.push({ field: 'MAIL_TRANSPORT', message: `valor no reconocido: ${rawMail}` });
  } else {
    mailTransport = rawMail as MailTransportKind;
  }
  if (mailTransport === 'capture' && isProduction) {
    issues.push({
      field: 'MAIL_TRANSPORT',
      message:
        'capture es exclusivo de pruebas/desarrollo; producción exige smtp, brevo_api o disabled',
    });
  }

  const emailVerificationRequired = parseBool(
    'EMAIL_VERIFICATION_REQUIRED',
    source['EMAIL_VERIFICATION_REQUIRED'],
    true,
  );
  // En staging se permite arrancar sin proveedor real: los endpoints de registro y recuperación
  // responden 503 email_unavailable y nunca se crea una cuenta sin poder verificarla.
  // Producción sigue exigiendo un transporte cuando la verificación está activada.
  if (nodeEnv === 'production' && emailVerificationRequired && mailTransport === 'disabled') {
    issues.push({
      field: 'EMAIL_VERIFICATION_REQUIRED',
      message:
        'exige verificación, pero MAIL_TRANSPORT=disabled: configura smtp, brevo_api o desactiva la verificación',
    });
  }

  const smtpUrl = (source['SMTP_URL'] ?? '').trim();
  let smtpPort: number | null = null;
  if (mailTransport === 'smtp') {
    if (smtpUrl === '') {
      issues.push({ field: 'SMTP_URL', message: 'requerida cuando MAIL_TRANSPORT=smtp' });
    } else {
      try {
        const parsed = new URL(smtpUrl);
        if (parsed.protocol !== 'smtp:' && parsed.protocol !== 'smtps:') {
          issues.push({ field: 'SMTP_URL', message: 'se esperaba smtp:// o smtps://' });
        }
        if (parsed.hostname === '') {
          issues.push({ field: 'SMTP_URL', message: 'la URL no incluye host' });
        }
        smtpPort =
          parsed.port === '' ? (parsed.protocol === 'smtps:' ? 465 : 587) : Number(parsed.port);
        if (!Number.isSafeInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
          issues.push({ field: 'SMTP_URL', message: 'puerto fuera de rango' });
        }
        if (parsed.username === '' || parsed.password === '') {
          issues.push({
            field: 'SMTP_URL',
            message: 'incluye usuario y contraseña codificados (por ejemplo %40 para @)',
          });
        }
        if (
          (parsed.pathname !== '' && parsed.pathname !== '/') ||
          parsed.search !== '' ||
          parsed.hash !== ''
        ) {
          issues.push({ field: 'SMTP_URL', message: 'no debe incluir ruta, query ni fragmento' });
        }
        if (smtpPort === 465 && parsed.protocol !== 'smtps:') {
          issues.push({
            field: 'SMTP_URL',
            message: 'el puerto 465 exige TLS implícito: usa smtps://',
          });
        }
        if (smtpPort === 587 && parsed.protocol !== 'smtp:') {
          issues.push({
            field: 'SMTP_URL',
            message: 'el puerto 587 usa STARTTLS: usa smtp://',
          });
        }
      } catch {
        issues.push({ field: 'SMTP_URL', message: 'no es una URL válida' });
      }
    }
  } else if (smtpUrl !== '') {
    issues.push({ field: 'SMTP_URL', message: 'sobra si MAIL_TRANSPORT no es smtp' });
  }

  const rawAdminKey = (source['ADMIN_SECRET_KEY'] ?? '').trim();
  let adminSecretKey: string | null = null;
  if (rawAdminKey !== '') {
    if (rawAdminKey.length < 32 || rawAdminKey.length > 256) {
      issues.push({
        field: 'ADMIN_SECRET_KEY',
        message: 'debe tener entre 32 y 256 caracteres',
      });
    } else {
      adminSecretKey = rawAdminKey;
    }
  }

  const rawMailFrom = (source['MAIL_FROM'] ?? '').trim();
  let mailFrom: string | null = null;
  if (rawMailFrom !== '') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawMailFrom)) {
      issues.push({ field: 'MAIL_FROM', message: 'se esperaba una dirección de correo válida' });
    } else {
      mailFrom = rawMailFrom;
    }
  }
  if (mailTransport === 'smtp' && mailFrom === null) {
    issues.push({
      field: 'MAIL_FROM',
      message:
        'requerida con MAIL_TRANSPORT=smtp; debe ser un remitente autorizado por el proveedor',
    });
  }

  const rawBrevoKey = (source['BREVO_API_KEY'] ?? '').trim();
  let brevoApiKey: string | null = null;
  if (rawBrevoKey !== '') {
    if (rawBrevoKey.length < 20 || rawBrevoKey.length > 256 || /\s/.test(rawBrevoKey)) {
      issues.push({
        field: 'BREVO_API_KEY',
        message: 'se esperaba una clave de API sin espacios, entre 20 y 256 caracteres',
      });
    } else {
      brevoApiKey = rawBrevoKey;
    }
  }
  if (mailTransport === 'brevo_api') {
    if (brevoApiKey === null) {
      issues.push({
        field: 'BREVO_API_KEY',
        message: 'requerida cuando MAIL_TRANSPORT=brevo_api',
      });
    }
    if (mailFrom === null) {
      issues.push({
        field: 'MAIL_FROM',
        message:
          'requerida con MAIL_TRANSPORT=brevo_api; debe ser un remitente verificado en Brevo',
      });
    }
  } else if (rawBrevoKey !== '') {
    issues.push({
      field: 'BREVO_API_KEY',
      message: 'sobra si MAIL_TRANSPORT no es brevo_api',
    });
  }

  const rawEdgeSecret = (source['EDGE_PROXY_SECRET'] ?? '').trim();
  let edgeProxySecret: string | null = null;
  if (rawEdgeSecret !== '') {
    if (rawEdgeSecret.length < 32 || rawEdgeSecret.length > 256 || /\s/.test(rawEdgeSecret)) {
      issues.push({
        field: 'EDGE_PROXY_SECRET',
        message: 'debe tener entre 32 y 256 caracteres sin espacios',
      });
    } else {
      edgeProxySecret = rawEdgeSecret;
    }
  }
  if ((nodeEnv === 'staging' || nodeEnv === 'production') && edgeProxySecret === null) {
    issues.push({
      field: 'EDGE_PROXY_SECRET',
      message:
        'obligatoria en staging/producción: la API solo debe ser accesible a través del proxy de borde',
    });
  }

  const rawOrigin = (source['APP_ORIGIN'] ?? '').trim();
  let appOrigin = 'http://localhost:5173';
  if (rawOrigin === '') {
    if (isProduction) {
      issues.push({ field: 'APP_ORIGIN', message: 'requerida en staging y producción' });
    }
  } else {
    appOrigin = parseHttpOrigin(rawOrigin, 'APP_ORIGIN', nodeEnv, issues);
  }

  const sessionTtlMs = parseInteger(
    source['SESSION_TTL_MS'] ?? String(DEFAULT_SESSION_TTL_MS),
    'SESSION_TTL_MS',
    60_000,
    30 * DAY_MS,
    issues,
  );
  const emailTokenTtlMs = parseInteger(
    source['EMAIL_TOKEN_TTL_MS'] ?? String(DEFAULT_EMAIL_TOKEN_TTL_MS),
    'EMAIL_TOKEN_TTL_MS',
    60_000,
    7 * DAY_MS,
    issues,
  );
  const resetTokenTtlMs = parseInteger(
    source['RESET_TOKEN_TTL_MS'] ?? String(DEFAULT_RESET_TOKEN_TTL_MS),
    'RESET_TOKEN_TTL_MS',
    60_000,
    DAY_MS,
    issues,
  );

  const rawAdminToken = (source['ADMIN_TOKEN'] ?? '').trim();
  let adminToken: string | null = null;
  if (rawAdminToken !== '') {
    if (!/^[A-Za-z0-9._:-]{32,256}$/.test(rawAdminToken)) {
      issues.push({
        field: 'ADMIN_TOKEN',
        message: 'se esperaban 32-256 caracteres [A-Za-z0-9._:-]',
      });
    } else {
      adminToken = rawAdminToken;
    }
  }

  if (issues.length > 0) {
    return { env: null, issues };
  }

  return {
    env: {
      nodeEnv,
      worldId,
      port,
      databaseUrl,
      dbPoolMax,
      shutdownTimeoutMs,
      kernelStartAttempts,
      kernelRetryDelayMs,
      kernelRetryMaxDelayMs,
      kernelRecoveryIntervalMs,
      tickMs,
      lifeRates,
      chatEnabled,
      notificationsEnabled,
      chatPrivateEnabled,
      chatNationalWriteEnabled,
      chatAllowLinks,
      chatMaxMessageLength,
      chatRateLimitPerMinute,
      chatPlayerRateLimitPerMinute,
      chatNewAccountMinAgeMs,
      chatTestChannelsEnabled,
      appOrigin,
      mailTransport,
      emailVerificationRequired,
      smtpUrl: smtpUrl === '' ? null : smtpUrl,
      mailFrom,
      brevoApiKey,
      edgeProxySecret,
      adminSecretKey,
      sessionTtlMs,
      emailTokenTtlMs,
      resetTokenTtlMs,
      economyRuleSetAllowTestOnly,
      adminToken,
    },
    issues,
  };
}
