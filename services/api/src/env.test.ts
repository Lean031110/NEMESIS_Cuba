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
    const result = parseApiEnv({ DATABASE_URL: VALID_URL, NODE_ENV: 'production', PORT: '8080' });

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

  it('no incluye la cadena en el mensaje de error (no filtra credenciales)', () => {
    const result = parseApiEnv({ DATABASE_URL: 'postgres://user:sup3r@localhost/db', PORT: 'x' });

    expect(JSON.stringify(result.issues)).not.toContain('sup3r');
  });
});
