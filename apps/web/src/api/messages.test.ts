import { describe, expect, it } from 'vitest';
import { apiErrorMessage } from './messages';

describe('api — mensajes de error para la interfaz', () => {
  it('explica la falta de conexión sin exponer detalles internos', () => {
    expect(apiErrorMessage({ ok: false, status: 0, error: 'transport' })).toMatch(/conexión/i);
  });

  it('distingue sesión caducada de permiso insuficiente', () => {
    expect(apiErrorMessage({ ok: false, status: 401, error: 'unauthenticated' })).toMatch(
      /sesión/i,
    );
    expect(apiErrorMessage({ ok: false, status: 403, error: 'forbidden' })).toMatch(/permiso/i);
  });

  it('explica el mundo sin aprovisionar y la cartera ausente', () => {
    expect(apiErrorMessage({ ok: false, status: 503, error: 'world_not_bootstrapped' })).toMatch(
      /preparando/i,
    );
    expect(apiErrorMessage({ ok: false, status: 404, error: 'account_not_found' })).toMatch(
      /cartera/i,
    );
  });

  it('incluye el código desconocido para poder diagnosticarlo', () => {
    expect(apiErrorMessage({ ok: false, status: 500, error: 'algo_nuevo' })).toContain(
      'algo_nuevo',
    );
  });
});
