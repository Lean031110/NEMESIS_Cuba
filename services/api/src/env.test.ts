import { describe, expect, it } from 'vitest';
import { parseApiEnv } from './env.js';

const VALID_URL = 'postgres://user:pass@localhost:5432/nemesis';
const EDGE = 's'.repeat(32);

describe('services/api — validación de entorno', () => {
  it('usa el mismo tick que el worker con TICK_MS vacío', () => {
    expect(parseApiEnv({ DATABASE_URL: VALID_URL, TICK_MS: '' }).env?.tickMs).toBe(60_000);
  });

  it('identifica la tasa inválida por su nombre efectivo y prioriza la canónica', () => {
    const alias = 'METABOLISM_HUNGER_GAIN_PER_HOUR';
    const canonical = 'METABOLISM_SATIETY_DECAY_PER_HOUR';
    const env = { DATABASE_URL: VALID_URL, [alias]: '21' };
    expect(parseApiEnv(env).issues.map((i) => i.field)).toEqual([alias]);
    expect(parseApiEnv({ ...env, [canonical]: '22' }).issues.map((i) => i.field)).toEqual([
      canonical,
    ]);
    expect(parseApiEnv({ ...env, [canonical]: '6' }).issues).toEqual([]);
  });
  it('exige DATABASE_URL', () => {
    const result = parseApiEnv({});

    expect(result.env).toBeNull();
    expect(result.issues).toContainEqual({
      field: 'DATABASE_URL',
      message: 'requerida y sin valor',
    });
  });

  it('acepta valores válidos explícitos', () => {
    const result = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      EDGE_PROXY_SECRET: EDGE,
      PORT: '8080',
      APP_ORIGIN: 'https://nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
      MAIL_TRANSPORT: 'disabled',
    });

    expect(result.issues).toEqual([]);
    expect(result.env).toMatchObject({
      nodeEnv: 'production',
      port: 8080,
      databaseUrl: VALID_URL,
    });
  });

  it('aplica los límites por defecto de pool y apagado', () => {
    const result = parseApiEnv({ DATABASE_URL: VALID_URL });

    expect(result.env).toMatchObject({ dbPoolMax: 10, shutdownTimeoutMs: 10_000 });
  });

  it('aplica los valores por defecto del kernel y rechaza valores fuera de rango', () => {
    const defaults = parseApiEnv({ DATABASE_URL: VALID_URL });
    expect(defaults.env).toMatchObject({
      kernelStartAttempts: 5,
      kernelRetryDelayMs: 250,
      kernelRetryMaxDelayMs: 4_000,
      kernelRecoveryIntervalMs: 15_000,
    });
    for (const [field, value] of [
      ['KERNEL_START_ATTEMPTS', '0'],
      ['KERNEL_RETRY_DELAY_MS', '-1'],
      ['KERNEL_RETRY_MAX_DELAY_MS', '300001'],
      ['KERNEL_RECOVERY_INTERVAL_MS', '999'],
    ] as const) {
      const result = parseApiEnv({ DATABASE_URL: VALID_URL, [field]: value });
      expect(result.issues.some((issue) => issue.field === field)).toBe(true);
    }
  });

  it('el chat queda deshabilitado por defecto en producción y habilitado en test', () => {
    const prod = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      EDGE_PROXY_SECRET: EDGE,
      APP_ORIGIN: 'https://nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
      MAIL_TRANSPORT: 'disabled',
    });
    expect(prod.env?.chatEnabled).toBe(false);
    expect(prod.env?.chatTestChannelsEnabled).toBe(false);
    const test = parseApiEnv({ DATABASE_URL: VALID_URL, NODE_ENV: 'test' });
    expect(test.env?.chatEnabled).toBe(true);
    expect(test.env?.chatPrivateEnabled).toBe(true);
    expect(test.env?.chatNationalWriteEnabled).toBe(false);
    expect(test.env?.chatAllowLinks).toBe(false);
    expect(test.env?.chatPlayerRateLimitPerMinute).toBe(60);
  });

  it('rechaza variables de chat inválidas', () => {
    for (const [field, value] of [
      ['CHAT_ENABLED', 'yes'],
      ['CHAT_MAX_MESSAGE_LENGTH', '99'],
      ['CHAT_RATE_LIMIT_PER_MINUTE', '0'],
      ['CHAT_PLAYER_RATE_LIMIT_PER_MINUTE', '0'],
      ['CHAT_PLAYER_RATE_LIMIT_PER_MINUTE', '601'],
      ['CHAT_NEW_ACCOUNT_MIN_AGE_MS', '-1'],
    ] as const) {
      const result = parseApiEnv({ DATABASE_URL: VALID_URL, [field]: value });
      expect(result.issues.some((issue) => issue.field === field)).toBe(true);
    }
  });

  it('rechaza NODE_ENV desconocido', () => {
    const result = parseApiEnv({ DATABASE_URL: VALID_URL, NODE_ENV: 'stage' });

    expect(result.env).toBeNull();
    expect(result.issues).toContainEqual({
      field: 'NODE_ENV',
      message: 'valor no reconocido: stage',
    });
  });

  it('rechaza PORT no entero y fuera de rango', () => {
    for (const port of ['3000.5', '0', '65536', '-1']) {
      const result = parseApiEnv({ DATABASE_URL: VALID_URL, PORT: port });

      expect(result.env).toBeNull();
      expect(result.issues[0]?.field).toBe('PORT');
    }
  });

  it('rechaza una URL que no sea de PostgreSQL', () => {
    const result = parseApiEnv({ DATABASE_URL: 'mysql://user:pass@localhost/db' });

    expect(result.env).toBeNull();
    expect(result.issues[0]?.field).toBe('DATABASE_URL');
  });

  it('rechaza una URL sin base de datos', () => {
    const result = parseApiEnv({ DATABASE_URL: 'postgres://user:pass@localhost:5432/' });

    expect(result.env).toBeNull();
    expect(result.issues[0]?.message).toMatch(/base de datos/);
  });

  it('producción exige APP_ORIGIN HTTPS y no acepta el capturador de pruebas', () => {
    const missing = parseApiEnv({ DATABASE_URL: VALID_URL, NODE_ENV: 'production' });
    expect(missing.issues.map((issue) => issue.field)).toContain('APP_ORIGIN');

    const insecure = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      EDGE_PROXY_SECRET: EDGE,
      APP_ORIGIN: 'http://nemesis.example',
    });
    expect(insecure.issues.some((issue) => issue.field === 'APP_ORIGIN')).toBe(true);

    const stagingInsecure = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'staging',
      EDGE_PROXY_SECRET: EDGE,
      APP_ORIGIN: 'http://staging.nemesis.example',
    });
    expect(stagingInsecure.issues.some((issue) => issue.field === 'APP_ORIGIN')).toBe(true);

    const capture = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      EDGE_PROXY_SECRET: EDGE,
      APP_ORIGIN: 'https://nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
      MAIL_TRANSPORT: 'capture',
    });
    expect(capture.issues.some((issue) => issue.field === 'MAIL_TRANSPORT')).toBe(true);
  });

  it('smtp exige SMTP_URL y el correo por defecto es disabled en producción', () => {
    const smtp = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      EDGE_PROXY_SECRET: EDGE,
      APP_ORIGIN: 'https://nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
      MAIL_TRANSPORT: 'smtp',
    });
    expect(smtp.issues.some((issue) => issue.field === 'SMTP_URL')).toBe(true);

    const disabled = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      EDGE_PROXY_SECRET: EDGE,
      APP_ORIGIN: 'https://nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
    });
    expect(disabled.env?.mailTransport).toBe('disabled');
  });

  it('permite staging con correo deshabilitado sin relajar la verificación obligatoria', () => {
    const staging = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'staging',
      APP_ORIGIN: 'https://staging.nemesis.example',
      EDGE_PROXY_SECRET: EDGE,
      EMAIL_VERIFICATION_REQUIRED: 'true',
      MAIL_TRANSPORT: 'disabled',
    });
    expect(staging.issues).toEqual([]);
    expect(staging.env).toMatchObject({
      nodeEnv: 'staging',
      mailTransport: 'disabled',
      emailVerificationRequired: true,
    });

    const production = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://nemesis.example',
      EDGE_PROXY_SECRET: EDGE,
      EMAIL_VERIFICATION_REQUIRED: 'true',
      MAIL_TRANSPORT: 'disabled',
    });
    expect(production.env).toBeNull();
    expect(production.issues.some((issue) => issue.field === 'EMAIL_VERIFICATION_REQUIRED')).toBe(
      true,
    );
  });

  it('no incluye la cadena en el mensaje de error (no filtra credenciales)', () => {
    const result = parseApiEnv({ DATABASE_URL: 'postgres://user:sup3r@localhost/db', PORT: 'x' });

    expect(JSON.stringify(result.issues)).not.toContain('sup3r');
  });

  it('usa WORLD_ID por defecto y rechaza identificadores vacíos o largos', () => {
    const ok = parseApiEnv({ DATABASE_URL: VALID_URL });
    expect(ok.env?.worldId).toBe('nemesis-cuba');
    const explicit = parseApiEnv({ DATABASE_URL: VALID_URL, WORLD_ID: 'cuba-dev' });
    expect(explicit.env?.worldId).toBe('cuba-dev');
    for (const worldId of ['', 'x'.repeat(65)]) {
      const result = parseApiEnv({ DATABASE_URL: VALID_URL, WORLD_ID: worldId });
      expect(result.issues.some((issue) => issue.field === 'WORLD_ID')).toBe(true);
    }
  });

  it('permite TEST_ONLY en desarrollo y lo prohíbe en producción', () => {
    const dev = parseApiEnv({ DATABASE_URL: VALID_URL, NODE_ENV: 'development' });
    expect(dev.env?.economyRuleSetAllowTestOnly).toBe(true);
    const staging = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'staging',
      APP_ORIGIN: 'https://staging.nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
      EDGE_PROXY_SECRET: 's'.repeat(32),
    });
    expect(staging.env?.economyRuleSetAllowTestOnly).toBe(false);
    const stagingOptIn = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'staging',
      APP_ORIGIN: 'https://staging.nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
      EDGE_PROXY_SECRET: 's'.repeat(32),
      ECONOMY_RULE_SET_ALLOW_TEST_ONLY: 'true',
    });
    expect(stagingOptIn.env?.economyRuleSetAllowTestOnly).toBe(true);
    const production = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      EDGE_PROXY_SECRET: EDGE,
      APP_ORIGIN: 'https://nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
      ECONOMY_RULE_SET_ALLOW_TEST_ONLY: 'true',
    });
    expect(production.env).toBeNull();
    expect(
      production.issues.some((issue) => issue.field === 'ECONOMY_RULE_SET_ALLOW_TEST_ONLY'),
    ).toBe(true);
  });

  it('acepta un token de administración suficientemente largo', () => {
    const token = 'a'.repeat(32);
    const result = parseApiEnv({ DATABASE_URL: VALID_URL, ADMIN_TOKEN: token });
    expect(result.issues).toEqual([]);
    expect(result.env?.adminToken).toBe(token);
  });

  it('rechaza un token de administración corto', () => {
    const result = parseApiEnv({ DATABASE_URL: VALID_URL, ADMIN_TOKEN: 'corto' });
    expect(result.env).toBeNull();
    expect(result.issues).toContainEqual({
      field: 'ADMIN_TOKEN',
      message: 'se esperaban 32-256 caracteres [A-Za-z0-9._:-]',
    });
  });

  it('sin ADMIN_TOKEN no hay administradores', () => {
    const result = parseApiEnv({ DATABASE_URL: VALID_URL });
    expect(result.env?.adminToken).toBeNull();
  });

  it('la verificación de correo está activada por defecto y se puede desactivar', () => {
    const defaults = parseApiEnv({ DATABASE_URL: VALID_URL });
    expect(defaults.env?.emailVerificationRequired).toBe(true);
    const off = parseApiEnv({
      DATABASE_URL: VALID_URL,
      EMAIL_VERIFICATION_REQUIRED: 'false',
      MAIL_TRANSPORT: 'disabled',
    });
    expect(off.issues).toEqual([]);
    expect(off.env?.emailVerificationRequired).toBe(false);
    const invalid = parseApiEnv({ DATABASE_URL: VALID_URL, EMAIL_VERIFICATION_REQUIRED: 'si' });
    expect(invalid.issues.some((issue) => issue.field === 'EMAIL_VERIFICATION_REQUIRED')).toBe(
      true,
    );
  });

  it('rechaza producción con verificación exigida y correo deshabilitado', () => {
    const result = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      EDGE_PROXY_SECRET: EDGE,
      APP_ORIGIN: 'https://nemesis.example',
      MAIL_TRANSPORT: 'disabled',
    });
    expect(result.env).toBeNull();
    expect(result.issues.some((issue) => issue.field === 'EMAIL_VERIFICATION_REQUIRED')).toBe(true);
  });

  it('valida SMTP de Gmail con TLS implícito y remitente explícito', () => {
    const ok = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      EDGE_PROXY_SECRET: EDGE,
      APP_ORIGIN: 'https://nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'true',
      MAIL_TRANSPORT: 'smtp',
      MAIL_FROM: 'cuenta@gmail.com',
      SMTP_URL: 'smtps://cuenta%40gmail.com:clave%20de%20aplicacion@smtp.gmail.com:465',
    });
    expect(ok.issues).toEqual([]);
    expect(ok.env).toMatchObject({
      mailTransport: 'smtp',
      mailFrom: 'cuenta@gmail.com',
      emailVerificationRequired: true,
    });
  });

  it('no lanza con una SMTP_URL mal formada y exige MAIL_FROM', () => {
    const malformed = parseApiEnv({
      DATABASE_URL: VALID_URL,
      MAIL_TRANSPORT: 'smtp',
      MAIL_FROM: 'cuenta@gmail.com',
      SMTP_URL: 'smtp://',
    });
    expect(malformed.env).toBeNull();
    expect(malformed.issues.some((issue) => issue.field === 'SMTP_URL')).toBe(true);
    const noFrom = parseApiEnv({
      DATABASE_URL: VALID_URL,
      MAIL_TRANSPORT: 'smtp',
      SMTP_URL: 'smtps://u:p@smtp.gmail.com:465',
    });
    expect(noFrom.issues.some((issue) => issue.field === 'MAIL_FROM')).toBe(true);
  });

  it('rechaza combinaciones incoherentes de puerto y protocolo SMTP', () => {
    const implicit = parseApiEnv({
      DATABASE_URL: VALID_URL,
      MAIL_TRANSPORT: 'smtp',
      MAIL_FROM: 'cuenta@gmail.com',
      SMTP_URL: 'smtp://u:p@smtp.gmail.com:465',
    });
    expect(implicit.issues.some((issue) => issue.field === 'SMTP_URL')).toBe(true);
    const starttls = parseApiEnv({
      DATABASE_URL: VALID_URL,
      MAIL_TRANSPORT: 'smtp',
      MAIL_FROM: 'cuenta@gmail.com',
      SMTP_URL: 'smtps://u:p@smtp.gmail.com:587',
    });
    expect(starttls.issues.some((issue) => issue.field === 'SMTP_URL')).toBe(true);
  });
});

describe('parseApiEnv — correo Brevo y borde', () => {
  it('exige clave y remitente cuando MAIL_TRANSPORT=brevo_api', () => {
    const missing = parseApiEnv({
      DATABASE_URL: VALID_URL,
      MAIL_TRANSPORT: 'brevo_api',
    });
    expect(missing.env).toBeNull();
    expect(missing.issues.some((issue) => issue.field === 'BREVO_API_KEY')).toBe(true);
    expect(missing.issues.some((issue) => issue.field === 'MAIL_FROM')).toBe(true);
  });

  it('acepta Brevo con clave y remitente verificados', () => {
    const result = parseApiEnv({
      DATABASE_URL: VALID_URL,
      MAIL_TRANSPORT: 'brevo_api',
      BREVO_API_KEY: 'x'.repeat(40),
      MAIL_FROM: 'no-reply@example.com',
    });
    expect(result.issues).toEqual([]);
    expect(result.env?.mailTransport).toBe('brevo_api');
    expect(result.env?.brevoApiKey).toBe('x'.repeat(40));
    expect(result.env?.mailFrom).toBe('no-reply@example.com');
  });

  it('rechaza la clave de Brevo si sobra en otro transporte', () => {
    const result = parseApiEnv({
      DATABASE_URL: VALID_URL,
      MAIL_TRANSPORT: 'capture',
      BREVO_API_KEY: 'x'.repeat(40),
    });
    expect(result.issues.some((issue) => issue.field === 'BREVO_API_KEY')).toBe(true);
  });

  it('exige el secreto de borde en staging/producción y valida su longitud', () => {
    const missing = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'staging',
      APP_ORIGIN: 'https://staging.nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
    });
    expect(missing.issues.some((issue) => issue.field === 'EDGE_PROXY_SECRET')).toBe(true);

    const production = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
      MAIL_TRANSPORT: 'disabled',
    });
    expect(production.issues.some((issue) => issue.field === 'EDGE_PROXY_SECRET')).toBe(true);

    const short = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'staging',
      APP_ORIGIN: 'https://staging.nemesis.example',
      EMAIL_VERIFICATION_REQUIRED: 'false',
      EDGE_PROXY_SECRET: 'corta',
    });
    expect(short.issues.some((issue) => issue.field === 'EDGE_PROXY_SECRET')).toBe(true);
  });
});
