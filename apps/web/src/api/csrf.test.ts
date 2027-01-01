// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminApi } from '../admin/adminApi';
import {
  ADMIN_CSRF_COOKIE,
  CSRF_COOKIE,
  readAdminCsrfToken,
  readCsrfCookieFrom,
  readCsrfToken,
} from './csrf';

function stubDocumentCookie(value: string): void {
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => value,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'cookie');
});

describe('readCsrfCookieFrom', () => {
  it('lee la cookie pedida entre otras y recorta espacios', () => {
    const header = `  session=abc;  ${CSRF_COOKIE}=token-123 ;otra=1`;
    expect(readCsrfCookieFrom(header, CSRF_COOKIE)).toBe('token-123');
  });

  it('distingue nombres parecidos', () => {
    const header = `${CSRF_COOKIE}_extra=falso; ${ADMIN_CSRF_COOKIE}=admin-1`;
    expect(readCsrfCookieFrom(header, CSRF_COOKIE)).toBeNull();
    expect(readCsrfCookieFrom(header, ADMIN_CSRF_COOKIE)).toBe('admin-1');
  });

  it('devuelve null si faltan cabecera, nombre o cookie', () => {
    expect(readCsrfCookieFrom(undefined, CSRF_COOKIE)).toBeNull();
    expect(readCsrfCookieFrom(null, CSRF_COOKIE)).toBeNull();
    expect(readCsrfCookieFrom('', CSRF_COOKIE)).toBeNull();
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=x`, '')).toBeNull();
    expect(readCsrfCookieFrom('otra=1; otra2=2', CSRF_COOKIE)).toBeNull();
  });

  it('rechaza pares malformados sin lanzar', () => {
    expect(readCsrfCookieFrom('; ; =valor', CSRF_COOKIE)).toBeNull();
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}`, CSRF_COOKIE)).toBeNull();
  });

  it('rechaza un valor vacío', () => {
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=`, CSRF_COOKIE)).toBeNull();
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=   `, CSRF_COOKIE)).toBeNull();
  });

  it('rechaza codificación porcentual inválida', () => {
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=abc%ZZ`, CSRF_COOKIE)).toBeNull();
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=%E0%A4%A`, CSRF_COOKIE)).toBeNull();
  });

  it('rechaza caracteres de control nulos o codificados', () => {
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=a%00b`, CSRF_COOKIE)).toBeNull();
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=a%0Ab`, CSRF_COOKIE)).toBeNull();
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=a%7Fb`, CSRF_COOKIE)).toBeNull();
  });

  it('trata los duplicados de forma determinista: gana la primera aparición', () => {
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=primera; ${CSRF_COOKIE}=segunda`, CSRF_COOKIE)).toBe(
      'primera',
    );
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=; ${CSRF_COOKIE}=segunda`, CSRF_COOKIE)).toBeNull();
    expect(
      readCsrfCookieFrom(`${CSRF_COOKIE}=%ZZ; ${CSRF_COOKIE}=segunda`, CSRF_COOKIE),
    ).toBeNull();
  });

  it('decodifica una sola vez y conserva "=" dentro del valor', () => {
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=a%2Db%3D%3D`, CSRF_COOKIE)).toBe('a-b==');
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=a%253Db`, CSRF_COOKIE)).toBe('a%3Db');
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=abc=def`, CSRF_COOKIE)).toBe('abc=def');
  });

  it('no depende de document cuando se llama con una cabecera explícita', () => {
    Reflect.deleteProperty(document, 'cookie');
    expect(readCsrfCookieFrom(`${CSRF_COOKIE}=x`, CSRF_COOKIE)).toBe('x');
  });
});

describe('lectores del navegador', () => {
  it('readCsrfToken lee solo la cookie del jugador', () => {
    stubDocumentCookie(`otra=1; ${CSRF_COOKIE}=jugador-1; ${ADMIN_CSRF_COOKIE}=admin-1`);
    expect(readCsrfToken()).toBe('jugador-1');
    expect(readAdminCsrfToken()).toBe('admin-1');
  });

  it('devuelve null si la cookie falta o es inválida', () => {
    stubDocumentCookie(`${CSRF_COOKIE}=; ${ADMIN_CSRF_COOKIE}=%ZZ`);
    expect(readCsrfToken()).toBeNull();
    expect(readAdminCsrfToken()).toBeNull();
  });
});

describe('contrato de administración', () => {
  it('adminApi usa el lector compartido y no duplica el parser', () => {
    const cwd = process.cwd();
    const relative = cwd.endsWith('apps/web')
      ? 'src/admin/adminApi.ts'
      : 'apps/web/src/admin/adminApi.ts';
    const source = readFileSync(resolve(cwd, relative), 'utf8');
    expect(source).toContain("from '../api/csrf'");
    expect(source).toContain('readAdminCsrfToken');
    expect(source).not.toContain('document.cookie');
  });

  it('envía cadena vacía sin cookie y el token cuando existe', async () => {
    const sent: Array<Record<string, string>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        sent.push((init?.headers ?? {}) as Record<string, string>);
        return new Response(JSON.stringify({ admin: {}, expiresAt: '2027-01-01T00:00:00.000Z' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    stubDocumentCookie('otra=1');
    await adminApi.session();
    expect(sent.at(-1)?.['x-admin-csrf-token']).toBe('');

    stubDocumentCookie(`${ADMIN_CSRF_COOKIE}=admin-token`);
    await adminApi.session();
    expect(sent.at(-1)?.['x-admin-csrf-token']).toBe('admin-token');
  });
});
