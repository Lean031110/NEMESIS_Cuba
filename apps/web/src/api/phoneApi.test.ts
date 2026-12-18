import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhoneApi } from './phoneApi';

function response(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('PhoneApi — sesión', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('deduplica los 401 de cada intento pero vuelve a avisar tras recuperar la sesión', async () => {
    let controller = new AbortController();
    const onUnauthorized = vi.fn();
    vi.stubGlobal('fetch', async () => response(401, {}));
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'ana',
      sessionSignal: () => controller.signal,
      onUnauthorized,
    });
    await Promise.allSettled([api.wallet(), api.wallet()]);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    controller.abort();
    controller = new AbortController();
    await expect(api.wallet()).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(2);
  });
  it('reutiliza las claves de compra cancelada e invitación con UUID equivalentes hasta recibir confirmación', async () => {
    let controller = new AbortController();
    const keys: string[] = [];
    vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
      keys.push(new Headers(init.headers).get('idempotency-key')!);
      if (keys.length === 1) {
        controller.abort();
        throw new Error('cancelled');
      }
      if (keys.length === 4) throw new Error('transport');
      return response(200, {});
    });
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'ana',
      sessionSignal: () => controller.signal,
    });
    await expect(api.buyProduct('pan', 2)).rejects.toMatchObject({ status: 0 });
    controller = new AbortController();
    await api.buyProduct('pan', 2);
    await api.buyProduct('pan', 2);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[1]).not.toBe(keys[2]);
    const id = 'abcdefab-1111-4111-8111-abcdefabcdef';
    await expect(api.inviteToInstitution(id, id, 'member')).rejects.toMatchObject({ status: 0 });
    await api.inviteToInstitution(id.toUpperCase(), id.toUpperCase(), 'member');
    expect(keys[3]).toBe(keys[4]);
    expect(keys.every(Boolean)).toBe(true);
  });

  it('conserva una creación incierta solo para el mismo personaje y mundo al volver a entrar', async () => {
    const pendingMutations = new Map<string, string>();
    const keys: string[] = [];
    vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
      keys.push(new Headers(init.headers).get('idempotency-key')!);
      if (keys.length === 1) throw new Error('respuesta perdida');
      return response(201, {});
    });
    const create = (worldId: string, characterId: string) =>
      new PhoneApi({ worldId, characterId, pendingMutations }).createInstitution({
        kind: 'community',
        name: 'Grupo',
      });
    await expect(create('cuba', 'ana')).rejects.toMatchObject({ status: 0 });
    await create('cuba', 'bea');
    await create('otro', 'ana');
    await create('cuba', 'ana');
    await create('cuba', 'ana');
    expect(keys.every(Boolean)).toBe(true);
    expect(keys[0]).toBe(keys[3]);
    expect(new Set(keys).size).toBe(4);
    expect(pendingMutations.size).toBe(0);
  });

  it('reconcilia la conversión pendiente tras remontar antes de confirmar una cotización nueva', async () => {
    const pendingMutations = new Map<string, string>();
    const keys: string[] = [];
    vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
      keys.push(new Headers(init.headers).get('idempotency-key')!);
      if (keys.length < 3)
        expect(JSON.parse(String(init.body))).toEqual({ nem: 5, quoteId: 'quoted-terms' });
      if (keys.length === 1) throw Error('respuesta perdida');
      return response(200, { replayed: keys.length === 2 });
    });
    const phone = (characterId = 'ana') =>
      new PhoneApi({ worldId: 'cuba', characterId, pendingMutations });
    await expect(phone().convertCadeca(5, 'quoted-terms')).rejects.toMatchObject({ status: 0 });
    expect(phone('bea').pendingCadeca).toBeNull();
    const current = phone();
    expect(current.pendingCadeca).toBe(5);
    await expect(current.convertCadeca(6)).rejects.toMatchObject({ code: 'conversion_pending' });
    expect((await current.convertCadeca(5)).replayed).toBe(true);
    expect(current.pendingCadeca).toBeNull();
    expect((await current.convertCadeca(5)).replayed).toBe(false);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });
  it.each(['mercado', 'cadeca', 'revolico', 'oferta', 'invitación'] as const)(
    'una respuesta perdida en %s solo confirma una operación al reintentar',
    async (op) => {
      const committed = new Set<string>();
      const keys: string[] = [];
      let life = new AbortController();
      vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
        const key = new Headers(init.headers).get('idempotency-key')!;
        keys.push(key);
        committed.add(key);
        if (keys.length === 1) {
          life.abort();
          throw Error('respuesta perdida tras commit');
        }
        return response(201, {});
      });
      const api = new PhoneApi({
        worldId: 'cuba',
        characterId: 'ana',
        sessionSignal: () => life.signal,
      });
      const call = (upper = false) => {
        switch (op) {
          case 'mercado':
            return api.buyProduct('pan', 1);
          case 'cadeca':
            return api.convertCadeca(2);
          case 'revolico':
            return api.buyRevolico('listing', 1);
          case 'oferta':
            return api.createRevolico('pan', 1, 10);
          case 'invitación': {
            const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
            return api.inviteToInstitution(id, upper ? id.toUpperCase() : id, 'member');
          }
        }
      };
      await expect(call()).rejects.toMatchObject({ status: 0 });
      life = new AbortController();
      await call(true);
      expect(keys[0]).toBe(keys[1]);
      expect(committed.size).toBe(1);
      await call();
      expect(committed.size).toBe(2);
    },
  );

  it('cancela la posición del teléfono al cerrar sesión sin volver a invalidarla', async () => {
    const onUnauthorized = vi.fn();
    const api = new PhoneApi({ worldId: 'cuba', characterId: 'ana', onUnauthorized });
    const lifetime = new AbortController();
    const request = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new Error('abort')), { once: true });
        }),
    );
    vi.stubGlobal('fetch', request);
    const pending = api.position(lifetime.signal);
    lifetime.abort();
    expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    await expect(pending).rejects.toMatchObject({ status: 0, code: 'cancelled' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('una respuesta perdida seguida de CSRF y límite de tráfico conserva la clave original', async () => {
    const keys: (string | null)[] = [];
    const replies = [0, 403, 429, 201];
    vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
      keys.push(new Headers(init.headers).get('idempotency-key'));
      const status = replies.shift()!;
      if (!status) throw Error('respuesta perdida');
      return response(status, {});
    });
    const api = new PhoneApi({ worldId: 'cuba', characterId: 'ana' });
    const create = () => api.createInstitution({ kind: 'community', name: 'Grupo' });
    for (const status of [0, 403, 429]) await expect(create()).rejects.toMatchObject({ status });
    await create();
    expect(keys[0]).toBeTruthy();
    expect(new Set(keys).size).toBe(1);
  });

  it('envía nombres equivalentes ya compuestos dentro del límite de transporte', async () => {
    const bodies: string[] = [];
    vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)).name);
      return response(200, {});
    });
    const api = new PhoneApi({ worldId: 'cuba', characterId: 'ana' });
    const name = '각'.repeat(60);
    const decomposed = name.normalize('NFD');
    expect([...decomposed].length).toBe(180);
    await api.createInstitution({ kind: 'community', name: decomposed });
    await api.updateInstitution('group', { name: decomposed });
    expect(bodies).toEqual([name, name]);
  });

  it.each([201, 409])('una respuesta tardía (%i) no borra una clave posterior', async (status) => {
    const calls: {
      key: string | null;
      finish: (response: Response) => void;
      fail: (error: Error) => void;
    }[] = [];
    vi.stubGlobal(
      'fetch',
      (_url: unknown, init: RequestInit) =>
        new Promise<Response>((finish, fail) => {
          calls.push({ key: new Headers(init.headers).get('idempotency-key'), finish, fail });
        }),
    );
    const options = {
      worldId: 'cuba',
      characterId: 'me',
      pendingMutations: new Map<string, string>(),
    };
    let api = new PhoneApi(options);
    const create = () => api.createInstitution({ kind: 'community', name: 'Comunidad' });
    const original = create().catch(() => null);
    const retry = create();
    calls[1]!.finish(response(201, {}));
    await retry;
    const next = create();
    calls[0]!.finish(response(status, {}));
    await original;
    calls[2]!.fail(new Error('lost'));
    await expect(next).rejects.toMatchObject({ status: 0 });
    api = new PhoneApi(options); // el mismo personaje vuelve del cierre de sesión fallido
    const last = create();
    calls[3]!.finish(response(201, {}));
    await last;
    const keys = calls.map((c) => c.key);
    expect(keys.every(Boolean)).toBe(true);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[1]).not.toBe(keys[2]);
    expect(keys[3]).toBe(keys[2]);
  });

  it('notifica una sola vez un 401 y conserva el error', async () => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response(401, { error: 'unauthenticated' })),
    );
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'character-1',
      onUnauthorized,
    });

    await expect(api.conversations()).rejects.toMatchObject({ status: 401 });
    await expect(api.wallet()).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('un 401 del barrio activa onUnauthorized y conserva el error original', async () => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response(401, { error: 'unauthenticated' })),
    );
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'character-1',
      onUnauthorized,
    });

    await expect(api.neighborhood()).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'unauthenticated',
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('varias solicitudes en vuelo con 401 notifican una sola vez', async () => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response(401, { error: 'unauthenticated' })),
    );
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'character-1',
      onUnauthorized,
    });

    const results = await Promise.allSettled([
      api.neighborhood(),
      api.clock(),
      api.wallet(),
      api.conversations(),
    ]);
    expect(results.every((result) => result.status === 'rejected')).toBe(true);
    for (const result of results) {
      expect(result).toMatchObject({
        status: 'rejected',
        reason: { status: 401, code: 'unauthenticated' },
      });
    }
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('un 401 posterior no vuelve a cerrar una sesión ya invalidada', async () => {
    const onUnauthorized = vi.fn();
    let status = 401;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response(status, { error: status === 401 ? 'unauthenticated' : 'ok' })),
    );
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'character-1',
      onUnauthorized,
    });

    await expect(api.neighborhood()).rejects.toMatchObject({ status: 401 });
    status = 200;
    await expect(api.clock()).resolves.toEqual({ error: 'ok' });
    status = 401;
    await expect(api.life()).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('no cierra la sesión ante 403, 409, 429 ni errores de red', async () => {
    const onUnauthorized = vi.fn();
    const statuses = [403, 409, 429];
    for (const status of statuses) {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => response(status, { error: 'denied' })),
      );
      const api = new PhoneApi({
        worldId: 'cuba',
        characterId: 'character-1',
        onUnauthorized,
      });
      await expect(api.inventory()).rejects.toMatchObject({ status });
      await expect(api.neighborhood()).rejects.toMatchObject({ status });
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('network');
      }),
    );
    const api = new PhoneApi({
      worldId: 'cuba',
      characterId: 'character-1',
      onUnauthorized,
    });
    await expect(api.life()).rejects.toMatchObject({ status: 0 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe('PhoneApi — economía nacional viva', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('no duplica reservas si se pierde la respuesta y permite otra tras la confirmación', async () => {
    const keys: (string | null)[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      keys.push(new Headers(init.headers).get('idempotency-key'));
      if (keys.length === 1) throw new TypeError('respuesta perdida');
      return response(201, {});
    });
    const api = new PhoneApi({ worldId: 'cuba', characterId: 'character-1' });
    const reserve = () => api.economyReserveInventory('muebles_coop', 'madera', 3);
    await expect(reserve()).rejects.toThrow();
    await reserve();
    await reserve();
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('usa las rutas de empresa y envía Idempotency-Key en mutaciones', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return response(200, {});
      }),
    );
    const api = new PhoneApi({ worldId: 'cuba', characterId: 'character-1' });

    await api.economyCompanies();
    await api.economyCompanyDashboard('muebles_coop');
    await api.economyCreateProductionOrder('muebles_coop', 'taller', 'carpinteria', 10);
    await api.economyPrices();
    await api.economyVacancies();
    await api.economySuppliers('muebles_coop', 'madera');
    await api.economySupplierOrders('muebles_coop');
    await api.economyCreateSupplierOrder('muebles_coop', 'forestal', 'madera', 4);

    expect(calls[0]?.url).toBe('/worlds/cuba/economy-world/companies');
    expect(calls[1]?.url).toBe('/worlds/cuba/economy-world/companies/muebles_coop/dashboard');
    expect(calls[2]?.url).toBe(
      '/worlds/cuba/economy-world/companies/muebles_coop/production-orders',
    );
    expect(calls[2]?.init?.method).toBe('POST');
    expect(new Headers(calls[2]?.init?.headers).get('idempotency-key')).toBeTruthy();
    expect(JSON.parse(String(calls[2]?.init?.body))).toEqual({
      facilityId: 'taller',
      recipeId: 'carpinteria',
      plannedUnits: 10,
    });
    expect(calls[3]?.url).toBe('/worlds/cuba/economy-world/prices');
    expect(calls[4]?.url).toBe('/worlds/cuba/economy-world/vacancies');
    expect(calls[5]?.url).toBe(
      '/worlds/cuba/economy-world/companies/muebles_coop/suppliers?goodId=madera',
    );
    expect(calls[6]?.url).toBe('/worlds/cuba/economy-world/companies/muebles_coop/supplier-orders');
    expect(calls[7]?.url).toBe('/worlds/cuba/economy-world/companies/muebles_coop/supplier-orders');
    expect(calls[7]?.init?.method).toBe('POST');
    expect(new Headers(calls[7]?.init?.headers).get('idempotency-key')).toBeTruthy();
    expect(JSON.parse(String(calls[7]?.init?.body))).toEqual({
      supplierCompanyId: 'forestal',
      goodId: 'madera',
      units: 4,
    });
  });
});
