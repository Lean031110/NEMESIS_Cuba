import { describe, expect, it } from 'vitest';
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  hashPassword,
  normalizeEmail,
  normalizeUsername,
  originAllowed,
  parseOriginTerritoryBody,
  readCookie,
  registrationWorldId,
  testMailboxEnabled,
  validateFullName,
  validatePhone,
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

describe('services/api — identidad privada', () => {
  it('acepta nombres completos razonables y normaliza espacios', () => {
    expect(validateFullName('  Ana   María  Pérez ')).toBe('Ana María Pérez');
    expect(validateFullName("O'Neil Díaz")).toBe("O'Neil Díaz");
    expect(validateFullName('A')).toBeNull();
    expect(validateFullName('Ana123')).toBeNull();
    expect(validateFullName(undefined)).toBeNull();
  });

  it('valida teléfonos sin convertirlos en identidad pública', () => {
    expect(validatePhone('+53 5555 1234')).toBe('+53 5555 1234');
    expect(validatePhone('5555-1234')).toBe('5555-1234');
    expect(validatePhone('123')).toBeNull();
    expect(validatePhone('llama al 5555')).toBeNull();
    expect(validatePhone(undefined)).toBeNull();
  });
});

describe('services/api — territorio de origen del personaje', () => {
  it('acepta los ids del catálogo de primer nivel', () => {
    expect(parseOriginTerritoryBody({ originTerritoryId: 'cu-camaguey' })).toEqual({
      originTerritoryId: 'cu-camaguey',
    });
    expect(parseOriginTerritoryBody({ originTerritoryId: 'cu-isla-de-la-juventud' })).toEqual({
      originTerritoryId: 'cu-isla-de-la-juventud',
    });
  });

  it('rechaza municipios subordinados, ids inventados y campos extra', () => {
    expect(parseOriginTerritoryBody({ originTerritoryId: 'cu-camaguey-camaguey' })).toBeNull();
    expect(parseOriginTerritoryBody({ originTerritoryId: 'cu-narnia' })).toBeNull();
    expect(parseOriginTerritoryBody({ originTerritoryId: '' })).toBeNull();
    expect(
      parseOriginTerritoryBody({
        originTerritoryId: 'cu-camaguey',
        province: 'Camagüey',
      }),
    ).toBeNull();
    expect(parseOriginTerritoryBody(null)).toBeNull();
    expect(parseOriginTerritoryBody([])).toBeNull();
    expect(parseOriginTerritoryBody({ originTerritoryId: 7 })).toBeNull();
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
    // Staging tampoco: el bypass local solo existe en desarrollo y pruebas.
    expect(
      originAllowed(request({ origin: 'http://localhost:5173' }), {
        ...CONFIG,
        nodeEnv: 'staging',
      }),
    ).toBe(false);
    expect(
      originAllowed(request({ origin: 'http://localhost:5173' }), {
        ...CONFIG,
        nodeEnv: 'development',
      }),
    ).toBe(true);
  });
});
