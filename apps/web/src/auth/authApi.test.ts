import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));

vi.mock('../api/defaultClient', async () => {
  const { ApiClient } = await import('../api/client');
  return {
    apiClient: new ApiClient({ fetchImpl: fetchMock as unknown as typeof fetch }),
  };
});

import { getSession, login } from './authApi';

const session = {
  account: {
    accountId: 'acc-1',
    username: 'lean',
    email: 'lean@example.test',
    emailVerified: true,
  },
  character: {
    characterId: 'char-1',
    name: 'lean',
    worldId: 'nemesis-cuba',
    originTerritoryId: null,
  },
  expiresAt: '2026-12-10T00:00:00.000Z',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
});

describe('authApi — contrato de sesión', () => {
  it('valida la sesión antes de entregarla a la interfaz', async () => {
    fetchMock.mockResolvedValue(json(session));

    await expect(getSession()).resolves.toEqual({ ok: true, data: session });
  });

  it('una sesión con forma inválida no se acepta como autenticación', async () => {
    fetchMock.mockResolvedValue(
      json({ ...session, account: { ...session.account, emailVerified: 'sí' } }),
    );

    await expect(getSession()).resolves.toEqual({
      ok: false,
      status: 200,
      error: 'invalid_response',
    });
  });

  it('el login envía credenciales al endpoint real y devuelve la sesión validada', async () => {
    fetchMock.mockResolvedValue(json(session));

    await expect(login('lean', 'clave-de-prueba-2026')).resolves.toEqual({
      ok: true,
      data: session,
    });

    const call = fetchMock.mock.calls[0];
    expect(String(call?.[0])).toBe('/auth/login');
    expect((call?.[1] as RequestInit).method).toBe('POST');
    expect((call?.[1] as RequestInit).body).toBe(
      JSON.stringify({ identifier: 'lean', password: 'clave-de-prueba-2026' }),
    );
  });
});
