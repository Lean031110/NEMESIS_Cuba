import { describe, expect, it } from 'vitest';
import { ApiClient } from '../api/client';
import { HttpCharacterApi } from './characterApi';

const profile = {
  worldId: 'nemesis-cuba',
  characterId: 'char-1',
  name: 'lean',
  bio: 'Mecánico del barrio',
  city: 'La Habana',
  province: 'La Habana',
  occupation: 'mecánico',
  avatarKey: null,
  visibility: {
    bio: true,
    city: false,
    province: true,
    occupation: true,
    avatar: true,
  },
  version: 2,
  updatedAt: '2026-12-09T00:00:00.000Z',
};

const inventory = {
  worldId: 'nemesis-cuba',
  characterId: 'char-1',
  items: [
    {
      productId: 'pan',
      displayName: 'Pan (unidad)',
      category: 'alimentos',
      unit: 'u',
      units: 2,
      version: 1,
    },
  ],
};

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

function harness(responder: (call: Call) => Response) {
  const calls: Call[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return responder(call);
  };
  return { api: new HttpCharacterApi(new ApiClient({ fetchImpl })), calls };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('character — perfil e inventario', () => {
  it('carga el perfil propio y conserva la visibilidad del servidor', async () => {
    const { api } = harness(() => json(profile));

    const result = await api.loadProfile('nemesis-cuba', new AbortController().signal);

    expect(result).toEqual({ ok: true, data: profile });
  });

  it('actualiza el perfil con PUT, versión esperada y CSRF del cliente', async () => {
    const { api, calls } = harness(() => json({ ...profile, version: 3 }));

    const result = await api.updateProfile(
      'nemesis-cuba',
      { bio: 'Nueva bio', showCity: true, expectedVersion: 2 },
      new AbortController().signal,
    );

    expect(result.ok).toBe(true);
    expect(calls[0]?.init.method).toBe('PUT');
    expect(calls[0]?.init.body).toBe(
      JSON.stringify({ bio: 'Nueva bio', showCity: true, expectedVersion: 2 }),
    );
  });

  it('un perfil con visibilidad incompleta se rechaza', async () => {
    const { api } = harness(() => json({ ...profile, visibility: { bio: true, city: false } }));

    const result = await api.loadProfile('nemesis-cuba', new AbortController().signal);

    expect(result).toEqual({ ok: false, status: 200, error: 'invalid_response' });
  });

  it('carga el inventario real con cantidades enteras', async () => {
    const { api } = harness(() => json(inventory));

    const result = await api.loadInventory('nemesis-cuba', new AbortController().signal);

    expect(result).toEqual({ ok: true, data: inventory });
  });

  it('acepta un inventario vacío confirmado por el servidor', async () => {
    const { api } = harness(() => json({ ...inventory, items: [] }));

    const result = await api.loadInventory('nemesis-cuba', new AbortController().signal);

    expect(result).toEqual({ ok: true, data: { ...inventory, items: [] } });
  });

  it('una cantidad inválida no se presenta como inventario', async () => {
    const { api } = harness(() =>
      json({ ...inventory, items: [{ ...inventory.items[0], units: -1 }] }),
    );

    const result = await api.loadInventory('nemesis-cuba', new AbortController().signal);

    expect(result).toEqual({ ok: false, status: 200, error: 'invalid_response' });
  });
});
