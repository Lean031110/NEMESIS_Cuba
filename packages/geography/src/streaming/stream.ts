/**
 * Streaming de sectores con caché acotada.
 *
 * Reglas que se prueban de forma explícita:
 * - Nunca se carga dos veces el mismo sector a la vez.
 * - Al cambiar de foco se cancelan las solicitudes que ya no se necesitan.
 * - Una respuesta tardía de un foco anterior no se aplica.
 * - Un hash o una versión incorrectos no entran en caché.
 * - La caché se limita y desaloja por uso, nunca el sector actual.
 * - Un fallo se puede reintentar sin duplicar el estado.
 */
import type { Point } from '../types.js';
import {
  sectorAt,
  sectorIdFor,
  sectorRing,
  type Sector,
  type SectorPartition,
} from './partition.js';

export interface SectorPayload {
  readonly sectorId: string;
  readonly sceneId: string;
  readonly contentVersion: string;
  readonly contentHash: string;
  readonly data: unknown;
}

export interface SectorLoader {
  load(sectorId: string, signal: AbortSignal): Promise<SectorPayload>;
}

export interface SceneStreamOptions {
  readonly loader: SectorLoader;
  readonly partition: SectorPartition;
  readonly cacheSize?: number;
  readonly concurrency?: number;
  readonly expectedVersion?: string;
  readonly verify?: (payload: SectorPayload, sector: Sector) => boolean;
  readonly loadRing?: number;
  readonly maxRetries?: number;
}

export interface SceneStreamState {
  readonly currentSectorId: string | null;
  readonly loadedSectorIds: readonly string[];
  readonly pendingSectorIds: readonly string[];
  readonly errorSectorIds: readonly string[];
  readonly cacheHits: number;
  readonly cacheMisses: number;
  readonly evictions: number;
  readonly abortedRequests: number;
}

type EntryStatus = 'loading' | 'loaded' | 'error';

interface CacheEntry {
  status: EntryStatus;
  payload: SectorPayload | null;
  controller: AbortController | null;
  retries: number;
  lastUsed: number;
  error: string | null;
}

function defaultVerify(payload: SectorPayload, sector: Sector): boolean {
  return (
    payload.sectorId === sector.id &&
    payload.sceneId === sector.sceneId &&
    payload.contentHash.length === 64 &&
    payload.data !== undefined
  );
}

export class SceneStreamManager {
  private readonly loader: SectorLoader;
  private readonly partition: SectorPartition;
  private readonly cacheSize: number;
  private readonly concurrency: number;
  private readonly expectedVersion: string | undefined;
  private readonly verify: (payload: SectorPayload, sector: Sector) => boolean;
  private readonly loadRing: number;
  private readonly maxRetries: number;
  private readonly entries = new Map<string, CacheEntry>();
  private currentSectorId: string | null = null;
  private generation = 0;
  private tick = 0;
  private cacheHits = 0;
  private cacheMisses = 0;
  private evictions = 0;
  private abortedRequests = 0;
  private disposed = false;

  constructor(options: SceneStreamOptions) {
    this.loader = options.loader;
    this.partition = options.partition;
    this.cacheSize = Math.max(1, options.cacheSize ?? 12);
    this.concurrency = Math.max(1, options.concurrency ?? 3);
    this.expectedVersion = options.expectedVersion;
    this.verify = options.verify ?? defaultVerify;
    this.loadRing = Math.max(0, options.loadRing ?? 1);
    this.maxRetries = Math.max(0, options.maxRetries ?? 1);
  }

  focusSector(target: string | Point): void {
    const sector =
      typeof target === 'string'
        ? (this.partition.byId.get(target) ?? null)
        : sectorAt(this.partition, target);
    const nextId = sector?.id ?? null;
    if (nextId === this.currentSectorId) return;
    this.currentSectorId = nextId;
    this.generation += 1;
    for (const [sectorId, entry] of this.entries) {
      if (entry.status !== 'loading' || entry.controller === null) continue;
      const desired = this.desiredSectorIds().includes(sectorId);
      if (!desired) {
        entry.controller.abort();
        this.abortedRequests += 1;
        entry.controller = null;
        entry.status = 'error';
        entry.error = 'cancelled';
      }
    }
  }

  currentSector(): Sector | null {
    return this.currentSectorId === null
      ? null
      : (this.partition.byId.get(this.currentSectorId) ?? null);
  }

  private desiredSectorIds(): string[] {
    const current = this.currentSector();
    if (current === null) return [];
    return sectorRing(this.partition, current, this.loadRing).map((sector) => sector.id);
  }

  private touch(sectorId: string, entry: CacheEntry): void {
    this.tick += 1;
    entry.lastUsed = this.tick;
    this.entries.set(sectorId, entry);
  }

  private evictIfNeeded(): void {
    const loaded = [...this.entries.entries()].filter(([, entry]) => entry.status === 'loaded');
    if (loaded.length <= this.cacheSize) return;
    loaded.sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [sectorId, entry] of loaded) {
      const total = [...this.entries.values()].filter((item) => item.status === 'loaded').length;
      if (total <= this.cacheSize) break;
      if (sectorId === this.currentSectorId) continue;
      const desired = this.desiredSectorIds();
      if (desired.includes(sectorId) && desired.length <= this.cacheSize) continue;
      this.entries.delete(sectorId);
      void entry;
      this.evictions += 1;
    }
  }

  private async loadSector(sector: Sector, generation: number): Promise<void> {
    const existing = this.entries.get(sector.id);
    if (existing !== undefined && existing.status === 'loaded') {
      this.touch(sector.id, existing);
      this.cacheHits += 1;
      return;
    }
    if (existing !== undefined && existing.status === 'loading') return;
    this.cacheMisses += 1;
    const controller = new AbortController();
    const entry: CacheEntry = {
      status: 'loading',
      payload: null,
      controller,
      retries: existing?.retries ?? 0,
      lastUsed: this.tick,
      error: null,
    };
    this.touch(sector.id, entry);
    try {
      const payload = await this.loader.load(sector.id, controller.signal);
      if (this.disposed) return;
      if (generation !== this.generation) {
        entry.status = 'error';
        entry.error = 'stale';
        entry.controller = null;
        this.touch(sector.id, entry);
        return;
      }
      if (this.expectedVersion !== undefined && payload.contentVersion !== this.expectedVersion) {
        entry.status = 'error';
        entry.error = 'version-mismatch';
        entry.controller = null;
        this.touch(sector.id, entry);
        return;
      }
      if (!this.verify(payload, sector)) {
        entry.status = 'error';
        entry.error = 'invalid-payload';
        entry.controller = null;
        this.touch(sector.id, entry);
        return;
      }
      entry.status = 'loaded';
      entry.payload = payload;
      entry.controller = null;
      this.touch(sector.id, entry);
      this.evictIfNeeded();
    } catch (error) {
      if (this.disposed) return;
      const aborted =
        controller.signal.aborted ||
        (error instanceof Error && (error.name === 'AbortError' || /abort/i.test(error.message)));
      entry.controller = null;
      entry.status = 'error';
      entry.error = aborted ? 'cancelled' : error instanceof Error ? error.message : 'load-failed';
      if (!aborted) entry.retries += 1;
      this.touch(sector.id, entry);
    }
  }

  /** Carga lo que falte del foco actual; devuelve el estado observable. */
  async refresh(): Promise<SceneStreamState> {
    if (this.disposed) return this.state();
    const generation = this.generation;
    const desired = this.desiredSectorIds();
    const queue = desired
      .map((sectorId) => this.partition.byId.get(sectorId))
      .filter((sector): sector is Sector => sector !== undefined)
      .sort((a, b) => {
        const distanceA =
          Math.abs(a.column - (this.currentSector()?.column ?? 0)) +
          Math.abs(a.row - (this.currentSector()?.row ?? 0));
        const distanceB =
          Math.abs(b.column - (this.currentSector()?.column ?? 0)) +
          Math.abs(b.row - (this.currentSector()?.row ?? 0));
        return distanceA - distanceB;
      });

    let cursor = 0;
    const workers = Array.from(
      { length: Math.min(this.concurrency, Math.max(1, queue.length)) },
      async () => {
        while (cursor < queue.length) {
          const sector = queue[cursor]!;
          cursor += 1;
          const entry = this.entries.get(sector.id);
          if (entry?.status === 'error' && entry.retries > this.maxRetries) continue;
          await this.loadSector(sector, generation);
        }
      },
    );
    await Promise.all(workers);
    this.evictIfNeeded();
    return this.state();
  }

  /** Reintenta sectores en error del foco actual. */
  async retryFailed(): Promise<SceneStreamState> {
    for (const sectorId of this.desiredSectorIds()) {
      const entry = this.entries.get(sectorId);
      if (entry?.status === 'error' && entry.error !== 'cancelled') {
        entry.retries = 0;
        entry.status = 'loading';
        this.entries.delete(sectorId);
      }
    }
    return this.refresh();
  }

  payload(sectorId: string): SectorPayload | null {
    return this.entries.get(sectorId)?.payload ?? null;
  }

  loadedSectors(): readonly SectorPayload[] {
    return [...this.entries.values()]
      .filter((entry) => entry.status === 'loaded' && entry.payload !== null)
      .map((entry) => entry.payload!);
  }

  state(): SceneStreamState {
    const loaded = [...this.entries.entries()].filter(([, entry]) => entry.status === 'loaded');
    return {
      currentSectorId: this.currentSectorId,
      loadedSectorIds: loaded.map(([sectorId]) => sectorId),
      pendingSectorIds: [...this.entries.entries()]
        .filter(([, entry]) => entry.status === 'loading')
        .map(([sectorId]) => sectorId),
      errorSectorIds: [...this.entries.entries()]
        .filter(([, entry]) => entry.status === 'error')
        .map(([sectorId]) => sectorId),
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      evictions: this.evictions,
      abortedRequests: this.abortedRequests,
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.entries.values()) {
      entry.controller?.abort();
      entry.controller = null;
    }
    this.entries.clear();
  }

  sectorForPoint(target: Point): Sector | null {
    return sectorAt(this.partition, target);
  }

  /** Sectores vecinos cargados, sin duplicados y sin el actual. */
  prefetchedSectors(): readonly SectorPayload[] {
    const current = this.currentSectorId;
    return this.loadedSectors().filter((payload) => payload.sectorId !== current);
  }

  /** Identificador de sector para un punto, útil para depurar la cámara. */
  sectorIdAt(target: Point): string | null {
    const sector = sectorAt(this.partition, target);
    return sector === null ? null : sectorIdFor(this.partition.sceneId, sector.column, sector.row);
  }
}
