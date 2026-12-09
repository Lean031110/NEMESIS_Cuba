import { describe, expect, it } from 'vitest';
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  hashPassword,
  normalizeEmail,
  normalizeUsername,
  originAllowed,
  readCookie,
  registrationWorldId,
  testMailboxEnabled,
  validateEmail,
  validatePassword,
  validateUsername,
  verifyPassword,
  type AuthConfig,
} from './auth.js';

const CONFIG: AuthConfig = {
  nodeEnv: 'production',
  appOrigin: 'https://nemesis.example',
  mail: { kind: 'disabled', async send() {} },
  now: () => new Date(0),
};

describe('services/api — contraseñas', () => {
  it('usa Argon2id y verifica solo la contraseña correcta', async () => {
    const hash = await hashPassword('correct-horse-battery');

    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain('correct-horse-battery');
    expect(await verifyPassword(hash, 'correct-horse-battery')).toBe(true);
    expect(await verifyPassword(hash, 'correct-horse-batterY')).toBe(false);
  });

  it('exige entre 12 y 128 caracteres', () => {
    expect(validatePassword('corta')).toBeNull();
    expect(validatePassword('a'.repeat(129))).toBeNull();
    expect(validatePassword('a'.repeat(12))).toBe('a'.repeat(12));
  });
});

describe('services/api — normalización', () => {
  it('normaliza usuario y correo sin perder el valor original', () => {
    expect(validateUsername('  Jugador_Uno ')).toBe('Jugador_Uno');
    expect(normalizeUsername('  Jugador_Uno ')).toBe('jugador_uno');
    expect(validateUsername('a-b')).toBeNull();
    expect(validateEmail(' Uno@Example.com ')).toBe('Uno@Example.com');
    expect(normalizeEmail(' Uno@Example.com ')).toBe('uno@example.com');
    expect(validateEmail('sin-arroba')).toBeNull();
  });
});

describe('services/api — buzón de pruebas', () => {
  const capture = { kind: 'capture' as const, async send() {} };

  it('solo se habilita en desarrollo y pruebas', () => {
    expect(testMailboxEnabled({ mail: capture, nodeEnv: 'development' })).toBe(true);
    expect(testMailboxEnabled({ mail: capture, nodeEnv: 'test' })).toBe(true);
    expect(testMailboxEnabled({ mail: capture, nodeEnv: 'staging' })).toBe(false);
    expect(testMailboxEnabled({ mail: capture, nodeEnv: 'production' })).toBe(false);
    expect(
      testMailboxEnabled({ mail: { kind: 'disabled', async send() {} }, nodeEnv: 'test' }),
    ).toBe(false);
  });
});

describe('services/api — mundo de registro', () => {
  it('usa el mundo configurado y no un valor fijo de pruebas', () => {
    expect(registrationWorldId({ ...CONFIG, worldId: 'nemesis-cuba' })).toBe('nemesis-cuba');
    expect(registrationWorldId(CONFIG)).toBe('test-zone-01');
  });
});

describe('services/api — cookies y origen', () => {
  it('lee solo la cookie exacta', () => {
    const header = `${CSRF_COOKIE}=abc; ${SESSION_COOKIE}=secreto; otro=1`;

    expect(readCookie(header, SESSION_COOKIE)).toBe('secreto');
    expect(readCookie(header, CSRF_COOKIE)).toBe('abc');
    expect(readCookie(header, '__Host-nemesis_other')).toBeNull();
    expect(readCookie(undefined, SESSION_COOKIE)).toBeNull();
  });

  it('rechaza un origen extraño y acepta el configurado', () => {
    const request = (headers: Record<string, string>) =>
      ({ headers }) as unknown as Parameters<typeof originAllowed>[0];

    expect(originAllowed(request({ origin: 'https://nemesis.example' }), CONFIG)).toBe(true);
    expect(originAllowed(request({ origin: 'https://atacante.example' }), CONFIG)).toBe(false);
    expect(originAllowed(request({ 'sec-fetch-site': 'cross-site' }), CONFIG)).toBe(false);
    expect(originAllowed(request({}), CONFIG)).toBe(true);
    // En producción no se acepta http://localhost como origen de confianza.
    expect(originAllowed(request({ origin: 'http://localhost:5173' }), CONFIG)).toBe(false);
  });
});
