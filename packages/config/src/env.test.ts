import { describe, expect, it } from 'vitest';
import { readEnv, type EnvFieldSpec } from './env.js';

const specs: readonly EnvFieldSpec[] = [
  {
    name: 'NODE_ENV',
    required: true,
    fallback: 'development',
    description: 'entorno de ejecución',
  },
  {
    name: 'POSTGRES_USER',
    required: true,
    pattern: /^[a-z_]+$/,
    description: 'usuario de base local',
  },
];

describe('packages/config — lectura de entorno', () => {
  it('aplica el fallback de un campo requerido con fallback definido', () => {
    const withFallback: readonly EnvFieldSpec[] = [specs[0]!];
    const result = readEnv({}, withFallback);

    expect(result.issues).toEqual([]);
    expect(result.values).toEqual({ NODE_ENV: 'development' });
  });

  it('reporta el requerido sin fallback aunque otro aplique fallback', () => {
    const result = readEnv({}, specs);

    expect(result.values).toBeNull();
    expect(result.issues).toContainEqual({
      field: 'POSTGRES_USER',
      message: 'requerida y sin valor',
    });
  });

  it('omite un campo opcional ausente sin producir un error', () => {
    const optional: readonly EnvFieldSpec[] = [
      { name: 'SENTRY_DSN', required: false, description: 'telemetría opcional' },
    ];
    const result = readEnv({}, optional);

    expect(result.issues).toEqual([]);
    expect(result.values).toEqual({});
  });

  it('trata una cadena vacía como ausente también para campos opcionales', () => {
    const optional: readonly EnvFieldSpec[] = [
      { name: 'SENTRY_DSN', required: false, description: 'telemetría opcional' },
    ];
    const result = readEnv({ SENTRY_DSN: '' }, optional);

    expect(result.issues).toEqual([]);
    expect(result.values).toEqual({});
  });

  it('conserva y valida un campo opcional cuando sí llega un valor', () => {
    const optional: readonly EnvFieldSpec[] = [
      {
        name: 'SENTRY_DSN',
        required: false,
        pattern: /^https:\/\//,
        description: 'telemetría opcional',
      },
    ];
    const result = readEnv({ SENTRY_DSN: 'https://telemetry.example.test/abc' }, optional);

    expect(result.issues).toEqual([]);
    expect(result.values).toEqual({ SENTRY_DSN: 'https://telemetry.example.test/abc' });
  });

  it('mantiene el valor explícito cuando llega', () => {
    const result = readEnv({ NODE_ENV: 'test', POSTGRES_USER: 'nemesis' }, specs);

    expect(result.values).toEqual({ NODE_ENV: 'test', POSTGRES_USER: 'nemesis' });
  });

  it('reporta el campo requerido ausente sin fallback', () => {
    const strict: readonly EnvFieldSpec[] = [
      { name: 'POSTGRES_PASSWORD', required: true, description: 'secreto local' },
    ];
    const result = readEnv({}, strict);

    expect(result.values).toBeNull();
    expect(result.issues).toContainEqual({
      field: 'POSTGRES_PASSWORD',
      message: 'requerida y sin valor',
    });
  });

  it('rechaza valores que violan el patrón', () => {
    const result = readEnv({ NODE_ENV: 'test', POSTGRES_USER: 'Nemesis-1' }, specs);

    expect(result.values).toBeNull();
    expect(result.issues[0]?.field).toBe('POSTGRES_USER');
  });

  it('trata la cadena vacía como ausente', () => {
    const result = readEnv({ NODE_ENV: '', POSTGRES_USER: 'nemesis' }, specs);

    expect(result.values?.['NODE_ENV']).toBe('development');
  });
});
