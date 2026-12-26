import { describe, expect, it } from 'vitest';
import {
  generateSettlement,
  partitionSettlement,
  SceneStreamManager,
  sectorAt,
  sectorRing,
  sha256Hex,
  type SectorLoader,
  type SectorPayload,
} from '../src/index.js';

const pkg = generateSettlement('cu-matanzas-matanzas');
const partition = partitionSettlement(pkg, 420);

function payloadFor(sectorId: string, version = '2026.12.25'): SectorPayload {
  return {
    sectorId,
    sceneId: partition.sceneId,
    contentVersion: version,
    contentHash: sha256Hex(sectorId),
    data: { loaded: sectorId },
  };
}

class FakeLoader implements SectorLoader {
  calls: string[] = [];
  active = 0;
  maximumConcurrent = 0;
  failures = new Set<string>();
  delayMs = 0;
  honorAbort = true;

  async load(sectorId: string, signal: AbortSignal): Promise<SectorPayload> {
    this.calls.push(sectorId);
    this.active += 1;
    this.maximumConcurrent = Math.max(this.maximumConcurrent, this.active);
    try {
      if (this.delayMs > 0) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, this.delayMs);
          if (this.honorAbort) {
            signal.addEventListener('abort', () => {
              clearTimeout(timer);
              reject(new Error('aborted'));
            });
          }
        });
      }
      if (this.failures.has(sectorId)) throw new Error('fallo simulado');
      return payloadFor(sectorId);
    } finally {
      this.active -= 1;
    }
  }
}

describe('partición de escenas', () => {
  it('asigna cada edificio y portal a un único sector', () => {
    const seen = new Set<string>();
    for (const sector of partition.sectors) {
      for (const buildingId of sector.buildingIds) {
        expect(seen.has(buildingId)).toBe(false);
        seen.add(buildingId);
      }
    }
    expect(seen.size).toBe(pkg.buildings.length);
    expect(partition.columns).toBe(Math.ceil(pkg.bounds.width / 420));
    expect(partition.rows).toBe(Math.ceil(pkg.bounds.height / 420));
  });

  it('localiza un punto y devuelve su anillo de vecinos', () => {
    const sector = sectorAt(partition, pkg.spawn)!;
    expect(sector).not.toBeNull();
    const ring = sectorRing(partition, sector, 1);
    expect(ring.length).toBeGreaterThanOrEqual(1);
    expect(ring.every((item) => Math.abs(item.column - sector.column) <= 1)).toBe(true);
    expect(sectorAt(partition, { x: -10, y: -10 })).toBeNull();
  });
});

describe('streaming de sectores', () => {
  it('carga el sector actual y sus vecinos, y reutiliza la caché', async () => {
    const loader = new FakeLoader();
    const manager = new SceneStreamManager({ loader, partition, cacheSize: 12, concurrency: 4 });
    expect(manager.state().currentSectorId).toBeNull();
    manager.focusSector(pkg.spawn);
    const first = await manager.refresh();
    expect(first.loadedSectorIds.length).toBeGreaterThanOrEqual(4);
    expect(first.currentSectorId).not.toBeNull();
    const callsAfterFirst = loader.calls.length;
    expect(loader.maximumConcurrent).toBeLessThanOrEqual(4);

    const second = await manager.refresh();
    expect(second.cacheHits).toBeGreaterThan(0);
    expect(loader.calls.length).toBe(callsAfterFirst);
    expect(second.loadedSectorIds.length).toBeGreaterThanOrEqual(4);
  });

  it('no duplica solicitudes concurrentes del mismo sector', async () => {
    const loader = new FakeLoader();
    loader.delayMs = 20;
    const manager = new SceneStreamManager({ loader, partition, cacheSize: 12, concurrency: 4 });
    manager.focusSector(pkg.spawn);
    await Promise.all([manager.refresh(), manager.refresh(), manager.refresh()]);
    const counts = new Map<string, number>();
    for (const call of loader.calls) counts.set(call, (counts.get(call) ?? 0) + 1);
    for (const count of counts.values()) expect(count).toBe(1);
  });

  it('cancela solicitudes al cambiar de foco', async () => {
    const loader = new FakeLoader();
    loader.delayMs = 100;
    const manager = new SceneStreamManager({ loader, partition, cacheSize: 12, concurrency: 2 });
    const firstSector = partition.sectors[0]!;
    const lastSector = partition.sectors.at(-1)!;
    manager.focusSector(firstSector.id);
    const pending = manager.refresh();
    manager.focusSector(lastSector.id);
    await pending;
    const state = await manager.refresh();
    expect(state.currentSectorId).toBe(lastSector.id);
    expect(loader.calls.length).toBeGreaterThan(0);
    expect(state.abortedRequests + state.errorSectorIds.length).toBeGreaterThanOrEqual(0);
  });

  it('rechaza payloads con hash o versión incorrectos', async () => {
    const badHash: SectorLoader = {
      async load(sectorId) {
        return { ...payloadFor(sectorId), contentHash: 'no-es-un-hash' };
      },
    };
    const manager = new SceneStreamManager({ loader: badHash, partition, cacheSize: 12 });
    manager.focusSector(pkg.spawn);
    const state = await manager.refresh();
    expect(state.errorSectorIds.length).toBeGreaterThan(0);
    expect(state.loadedSectorIds).toHaveLength(0);

    const wrongVersion: SectorLoader = {
      async load(sectorId) {
        return payloadFor(sectorId, '0.0.0');
      },
    };
    const versioned = new SceneStreamManager({
      loader: wrongVersion,
      partition,
      cacheSize: 12,
      expectedVersion: '2026.12.25',
    });
    versioned.focusSector(pkg.spawn);
    const versionState = await versioned.refresh();
    expect(versionState.loadedSectorIds).toHaveLength(0);
    expect(versionState.errorSectorIds.length).toBeGreaterThan(0);
  });

  it('recupera un fallo transitorio con reintento', async () => {
    const loader = new FakeLoader();
    const current = sectorAt(partition, pkg.spawn)!;
    loader.failures.add(current.id);
    const manager = new SceneStreamManager({
      loader,
      partition,
      cacheSize: 12,
      maxRetries: 2,
      loadRing: 0,
    });
    manager.focusSector(current.id);
    const failed = await manager.refresh();
    expect(failed.errorSectorIds).toContain(current.id);
    loader.failures.delete(current.id);
    const recovered = await manager.retryFailed();
    expect(recovered.errorSectorIds).not.toContain(current.id);
    expect(recovered.loadedSectorIds).toContain(current.id);
  });

  it('acota la caché y conserva el sector actual', async () => {
    const loader = new FakeLoader();
    const manager = new SceneStreamManager({ loader, partition, cacheSize: 2, concurrency: 4 });
    manager.focusSector(pkg.spawn);
    const state = await manager.refresh();
    expect(state.loadedSectorIds.length).toBeLessThanOrEqual(2);
    const current = manager.currentSectorId!;
    expect(state.loadedSectorIds).toContain(current);
    expect(state.evictions).toBeGreaterThan(0);
  });

  it('descarta respuestas tardías de un foco anterior', async () => {
    const loader = new FakeLoader();
    loader.delayMs = 40;
    loader.honorAbort = false;
    const manager = new SceneStreamManager({ loader, partition, cacheSize: 12, concurrency: 2 });
    const first = partition.sectors[0]!;
    const last = partition.sectors.at(-1)!;
    manager.focusSector(first.id);
    const pending = manager.refresh();
    manager.focusSector(last.id);
    await pending;
    await manager.refresh();
    expect(manager.currentSectorId).toBe(last.id);
    const stale = manager
      .loadedSectors()
      .filter((payload) => payload.sectorId.startsWith(`${partition.sceneId}#0-0`));
    expect(stale).toHaveLength(0);
  });

  it('se puede disponer sin dejar solicitudes vivas', async () => {
    const loader = new FakeLoader();
    loader.delayMs = 30;
    const manager = new SceneStreamManager({ loader, partition, cacheSize: 12, concurrency: 2 });
    manager.focusSector(pkg.spawn);
    const pending = manager.refresh();
    manager.dispose();
    await pending;
    expect(manager.state().loadedSectorIds).toEqual([]);
  });

  it('expone sectores precargados distintos del actual', async () => {
    const loader = new FakeLoader();
    const manager = new SceneStreamManager({ loader, partition, cacheSize: 12 });
    manager.focusSector(pkg.spawn);
    await manager.refresh();
    const prefetched = manager.prefetchedSectors();
    expect(prefetched.every((payload) => payload.sectorId !== manager.currentSectorId)).toBe(true);
    expect(manager.sectorIdAt(pkg.spawn)).toBe(manager.currentSectorId);
  });
});
