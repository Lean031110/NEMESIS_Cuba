import { describe, expect, it } from 'vitest';
import { parseApiEnv } from './env.js';

describe('services/api — validación de entorno', () => {
  it('aplica valores por defecto cuando falta todo', () => {
    const result = parseApiEnv({});

    expect(result.issues).toEqual([]);
    expect(result.env).toEqual({ nodeEnv: 'development', port: 3000 });
  });

  it('acepta valores válidos explícitos', () => {
    const result = parseApiEnv({ NODE_ENV: 'production', PORT: '8080' });

    expect(result.env).toEqual({ nodeEnv: 'production', port: 8080 });
  });

  it('rechaza NODE_ENV desconocido', () => {
    const result = parseApiEnv({ NODE_ENV: 'stage' });

    expect(result.env).toBeNull();
    expect(result.issues).toContainEqual({
      field: 'NODE_ENV',
      message: 'valor no reconocido: stage',
    });
  });

  it('rechaza PORT no entero', () => {
    const result = parseApiEnv({ PORT: '3000.5' });

    expect(result.env).toBeNull();
    expect(result.issues[0]?.field).toBe('PORT');
  });

  it('rechaza PORT fuera de rango (0, 65536, negativo)', () => {
    for (const port of ['0', '65536', '-1']) {
      const result = parseApiEnv({ PORT: port });

      expect(result.env).toBeNull();
      expect(result.issues[0]?.field).toBe('PORT');
    }
  });
});
