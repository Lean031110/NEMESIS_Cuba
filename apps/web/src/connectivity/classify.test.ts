import { describe, expect, it } from 'vitest';
import { classifyHttpStatus, classifyTransportOutcome } from './classify';

describe('connectivity — clasificación de respuestas HTTP', () => {
  it.each([200, 204, 301, 400, 401, 403, 404, 409, 412, 429])(
    'el estado %i acredita contacto con el servidor y no es una desconexión',
    (status) => {
      expect(classifyHttpStatus(status)).toBe('online');
      expect(classifyTransportOutcome({ kind: 'response', status })).toEqual({
        kind: 'server_contact',
      });
    },
  );

  it('503 y 500 indican servidor alcanzable pero no preparado', () => {
    expect(classifyHttpStatus(503)).toBe('not_ready');
    expect(classifyHttpStatus(500)).toBe('not_ready');
    expect(classifyTransportOutcome({ kind: 'response', status: 503 })).toEqual({
      kind: 'server_unavailable',
      failure: 'not_ready',
    });
  });

  it('502 y 504 indican que la API no responde tras el proxy', () => {
    expect(classifyHttpStatus(502)).toBe('unreachable');
    expect(classifyHttpStatus(504)).toBe('unreachable');
  });

  it('un timeout y un fallo de transporte son indisponibilidad; la cancelación se ignora', () => {
    expect(classifyTransportOutcome({ kind: 'timeout' })).toEqual({
      kind: 'server_unavailable',
      failure: 'timeout',
    });
    expect(classifyTransportOutcome({ kind: 'transport' })).toEqual({
      kind: 'server_unavailable',
      failure: 'unreachable',
    });
    expect(classifyTransportOutcome({ kind: 'cancelled' })).toEqual({ kind: 'ignore' });
  });

  it('una respuesta inválida no se presenta como caída de red', () => {
    expect(classifyTransportOutcome({ kind: 'invalid_response', status: 200 })).toEqual({
      kind: 'server_contact',
    });
  });
});
