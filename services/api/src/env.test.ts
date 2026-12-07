import { describe, expect, it } from 'vitest';
import { parseApiEnv } from './env.js';

const VALID_URL = 'postgres://user:pass@localhost:5432/nemesis';

describe('services/api — validación de entorno', () => {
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
      PORT: '8080',
      APP_ORIGIN: 'https://nemesis.example',
      MAIL_TRANSPORT: 'disabled',
    });

    expect(result.issues).toEqual([]);
    expect(result.env).toMatchObject({ nodeEnv: 'production', port: 8080, databaseUrl: VALID_URL });
  });

  it('aplica los límites por defecto de pool y apagado', () => {
    const result = parseApiEnv({ DATABASE_URL: VALID_URL });

    expect(result.env).toMatchObject({ dbPoolMax: 10, shutdownTimeoutMs: 10_000 });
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
      APP_ORIGIN: 'http://nemesis.example',
    });
    expect(insecure.issues.some((issue) => issue.field === 'APP_ORIGIN')).toBe(true);

    const capture = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://nemesis.example',
      MAIL_TRANSPORT: 'capture',
    });
    expect(capture.issues.some((issue) => issue.field === 'MAIL_TRANSPORT')).toBe(true);
  });

  it('smtp exige SMTP_URL y el correo por defecto es disabled en producción', () => {
    const smtp = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://nemesis.example',
      MAIL_TRANSPORT: 'smtp',
    });
    expect(smtp.issues.some((issue) => issue.field === 'SMTP_URL')).toBe(true);

    const disabled = parseApiEnv({
      DATABASE_URL: VALID_URL,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://nemesis.example',
    });
    expect(disabled.env?.mailTransport).toBe('disabled');
  });

  it('no incluye la cadena en el mensaje de error (no filtra credenciales)', () => {
    const result = parseApiEnv({ DATABASE_URL: 'postgres://user:sup3r@localhost/db', PORT: 'x' });

    expect(JSON.stringify(result.issues)).not.toContain('sup3r');
  });
});
