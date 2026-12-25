import { expect, it, vi } from 'vitest';
import { canonicalJson, sha256Hex } from '@nemesis/domain';
import { download, sectorStream, type Sector } from './sectorStream';

const sectors = Array.from({ length: 10 }, (_, i) => {
  const data: Omit<Sector, 'contentHash'> = {
    sceneId: String(i),
    zoneId: 'pilot',
    version: '1',
    status: 'TEST_ONLY',
    layers: [{ features: [] }],
  };
  return { ...data, contentHash: sha256Hex(canonicalJson(data)) };
});
const manifest = {
  zoneId: 'pilot',
  version: '1',
  columns: 5,
  rows: 2,
  tileSize: 100,
  tiles: sectors,
};
function find(hash: string) {
  return sectors.find((s) => s.contentHash === hash)!;
}

it('cruza un borde, reutiliza vecinos, libera los lejanos y respeta el límite LRU', async () => {
  const load = vi.fn(async (hash: string) => find(hash));
  const remove = vi.fn();
  const stream = sectorStream(manifest, () => remove, load);
  stream.follow(99, 50);
  stream.follow(99, 50);
  await vi.waitFor(() => expect(stream.stats().visible).toBe(3));
  expect(load).toHaveBeenCalledTimes(3);
  stream.follow(100, 50);
  await vi.waitFor(() => expect(stream.stats().visible).toBe(4));
  expect(remove).toHaveBeenCalledOnce();
  stream.follow(99, 50);
  await vi.waitFor(() => expect(stream.stats().hits).toBe(1));
  for (const x of [250, 350, 500]) {
    stream.follow(x, 200);
    await vi.waitFor(() => expect(stream.stats().pending).toBe(0));
  }
  expect(stream.stats().entries).toBeLessThanOrEqual(6);
  expect(stream.stats().evictions).toBeGreaterThan(0);
  stream.destroy();
  expect(stream.stats().bytes).toBe(0);
});
it('una respuesta tardía ignorando abort no pinta otra escena', async () => {
  const signals: AbortSignal[] = [];
  const release: Array<() => void> = [];
  const paint = vi.fn(() => () => {});
  const stream = sectorStream(manifest, paint, async (hash, signal) => {
    signals.push(signal);
    await new Promise<void>((resolve) => release.push(resolve));
    return find(hash);
  });
  stream.follow(1, 1);
  await vi.waitFor(() => expect(signals.length).toBe(3));
  stream.follow(499, 199);
  expect(signals.every((s) => s.aborted)).toBe(true);
  stream.destroy();
  release.forEach((f) => f());
  await new Promise((r) => setTimeout(r, 30));
  expect(paint).not.toHaveBeenCalled();
  expect(stream.stats().entries).toBe(0);
});
it('rechaza un vecino alterado y reintenta sin perder la tesela activa', async () => {
  let bad = true;
  const stream = sectorStream(
    manifest,
    () => () => {},
    async (hash) => {
      const tile = find(hash);
      return bad && tile.sceneId === '1'
        ? ({ ...tile, layers: [{ features: [{ kind: 'lamp', x: 1, y: 1 }] }] } as Sector)
        : tile;
    },
  );
  stream.follow(0, 0);
  await vi.waitFor(() => expect(stream.stats()).toMatchObject({ errors: 1, visible: 2 }));
  bad = false;
  stream.follow(350, 150);
  stream.follow(0, 0);
  await vi.waitFor(() => expect(stream.stats()).toMatchObject({ errors: 0, visible: 3 }));
  stream.destroy();
});

it('acota los intentos sin red, recupera al reconectar y no revive tras destruir', async () => {
  let now = 0,
    offline = true;
  const load = vi.fn(async (hash: string) => {
    if (offline) throw Error('Desconectado');
    return find(hash);
  });
  const stream = sectorStream(
    manifest,
    () => () => {},
    load,
    () => now,
  );
  stream.follow(1, 1);
  await vi.waitFor(() => expect(stream.stats().errors).toBe(3));
  now = 6000;
  stream.follow(1, 1);
  await vi.waitFor(() => expect(stream.stats().pending).toBe(0));
  expect(load).toHaveBeenCalledTimes(12);
  now = 60000;
  stream.follow(1, 1);
  expect(stream.stats().pending).toBe(0);
  offline = false;
  stream.reconnect();
  await vi.waitFor(() => expect(stream.stats()).toMatchObject({ visible: 3, errors: 0 }));
  stream.destroy();
  stream.reconnect();
  expect(stream.stats().pending).toBe(0);
});

it('una reentrada antes de la primera microtarea no presta el controlador nuevo', async () => {
  const load = vi.fn(async (hash: string) => find(hash));
  const stream = sectorStream(manifest, () => () => {}, load);
  stream.follow(0, 0);
  stream.follow(499, 199);
  stream.follow(0, 0);
  await vi.waitFor(() => expect(stream.stats().visible).toBe(3));
  expect(load).toHaveBeenCalledTimes(3);
  stream.destroy();
});

it('rechaza fallos de transporte, JSON, UTF-8 y cuerpos excesivos', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  try {
    for (const response of [
      new Response('{}', { status: 503 }),
      new Response('{'),
      new Response(new Uint8Array([34, 255, 34])),
      new Response(' '.repeat(32768) + '{}'),
    ]) {
      fetcher.mockResolvedValueOnce(response);
      await expect(download('test', new AbortController().signal)).rejects.toThrow();
    }
    fetcher.mockImplementationOnce(async (_url, { signal }) => {
      signal.throwIfAborted();
    });
    await expect(
      download('test', AbortSignal.abort(new DOMException('Tiempo agotado', 'TimeoutError'))),
    ).rejects.toMatchObject({ name: 'TimeoutError' });
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([{ zoneId: 'otra' }, { version: '0' }, { sceneId: 'otra' }])(
  'no pinta una escena cruzada: %o',
  async (patch) => {
    const paint = vi.fn(() => () => {});
    const stream = sectorStream(manifest, paint, async (hash) => ({ ...find(hash), ...patch }));
    stream.follow(0, 0);
    await vi.waitFor(() => expect(stream.stats().errors).toBe(3));
    expect(paint).not.toHaveBeenCalled();
    expect(stream.stats().entries).toBe(0);
    stream.destroy();
  },
);
