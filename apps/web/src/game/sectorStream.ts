import type { Decoration } from '@nemesis/domain';
import { createSceneStore } from '../../../../tools/world-content/src/geo/scene-store.mjs';

export interface Manifest {
  zoneId: string;
  version: string;
  columns: number;
  rows: number;
  tileSize: number;
  tiles: readonly { sceneId: string; contentHash: string }[];
}
export interface Sector {
  sceneId: string;
  zoneId: string;
  version: string;
  status: 'TEST_ONLY';
  contentHash: string;
  layers: [{ features: Decoration[] }];
}

export async function download(hash: string, signal: AbortSignal): Promise<Sector> {
  const response = await fetch('/world/' + hash + '.json', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (!response.ok || !response.body) throw new Error('Sector no disponible');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0,
    body = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 32768) {
      await reader.cancel();
      throw new Error('Sector demasiado grande');
    }
    body += decoder.decode(value, { stream: true });
  }
  return JSON.parse(body + decoder.decode());
}

// La vista solo se modifica después de validar el contenido con el índice compilado.
// Cada solicitud conserva su identidad incluso si se sale y vuelve al mismo sector.
export function sectorStream(
  manifest: Manifest,
  paint: (features: Decoration[]) => () => void,
  load = download,
  now = () => performance.now(),
) {
  const index = new Map(manifest.tiles.map((t) => [t.sceneId, t.contentHash]));
  const pending = new Map<string, AbortController>();
  const visible = new Map<string, () => void>();
  const failures = new Map<string, number>();
  const store = createSceneStore<Sector>({
    maxEntries: 6,
    maxBytes: 32768,
    maxRetries: 1,
    expectedHash: (id) => index.get(id),
    async loadScene(id) {
      const controller = pending.get(id);
      if (!controller) throw new Error('Sector cancelado');
      const tile = await load(index.get(id)!, controller.signal);
      if (
        tile.status !== 'TEST_ONLY' ||
        tile.zoneId !== manifest.zoneId ||
        tile.version !== manifest.version ||
        tile.layers[0].features.length > 32
      )
        throw new Error('Sector incompatible');
      return tile;
    },
  });
  let current = -1;
  let desired = new Set<string>();
  let disposed = false;
  let lastReadyMs = 0;
  function request(id: string) {
    if (visible.has(id) || pending.has(id)) return;
    const controller = new AbortController();
    pending.set(id, controller);
    const started = performance.now();
    void store
      .get(id)
      .then((tile) => {
        if (disposed || controller.signal.aborted || pending.get(id) !== controller) return;
        visible.set(id, paint(tile.layers[0].features));
        lastReadyMs = Math.round(performance.now() - started);
        failures.delete(id);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          failures.set(id, failures.has(id) ? Infinity : now() + 5000);
      })
      .finally(() => {
        if (pending.get(id) === controller) pending.delete(id);
      });
  }
  function follow(x: number, y: number) {
    if (disposed) return;
    const { columns, rows, tileSize, tiles } = manifest;
    const col = Math.max(0, Math.min(columns - 1, Math.floor(x / tileSize)));
    const row = Math.max(0, Math.min(rows - 1, Math.floor(y / tileSize)));
    const next = row * columns + col;
    if (next !== current) {
      current = next;
      const neighbors = [current];
      if (col > 0) neighbors.push(current - 1);
      if (col + 1 < columns) neighbors.push(current + 1);
      if (row > 0) neighbors.push(current - columns);
      if (row + 1 < rows) neighbors.push(current + columns);
      desired = new Set(neighbors.map((i) => tiles[i]!.sceneId));
      for (const [id, controller] of pending)
        if (!desired.has(id)) {
          controller.abort();
          pending.delete(id);
          store.invalidate(id);
        }
      for (const [id, remove] of visible)
        if (!desired.has(id)) {
          remove();
          visible.delete(id);
        }
      failures.clear();
      desired.forEach(request);
    }
    for (const [id, at] of failures) if (now() >= at) request(id);
  }
  return {
    follow,
    reconnect() {
      if (disposed) return;
      for (const id of failures.keys()) {
        failures.delete(id);
        request(id);
      }
    },
    stats: () => ({
      ...store.stats(),
      current,
      lastReadyMs,
      visible: visible.size,
      errors: failures.size,
      pending: pending.size,
    }),
    destroy() {
      disposed = true;
      pending.forEach((c) => c.abort());
      pending.clear();
      visible.forEach((remove) => remove());
      visible.clear();
      failures.clear();
      store.invalidateAll();
    },
  };
}
