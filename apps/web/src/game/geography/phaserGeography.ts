/**
 * Puente entre el streaming geográfico y una escena Phaser.
 *
 * El renderer es una interfaz estrecha: añade un sector, retira otro y marca el
 * activo. La escena Phaser conserva su canvas y su cámara; este puente nunca
 * destruye la escena ni reinicia el movimiento del jugador.
 */
import {
  SceneStreamManager,
  type Point,
  type SectorLoader,
  type SectorPartition,
  type SectorPayload,
  type SceneStreamState,
  type SettlementSectorPayload,
} from '@nemesis/geography';

export interface SectorViewRenderer {
  addSector(payload: SettlementSectorPayload): void;
  removeSector(sectorId: string): void;
  setActiveSector(sectorId: string): void;
}

export interface PhaserGeographyOptions {
  readonly loader: SectorLoader;
  readonly partition: SectorPartition;
  readonly renderer: SectorViewRenderer;
  readonly cacheSize?: number;
  readonly concurrency?: number;
  readonly loadRing?: number;
  readonly initialPoint?: Point;
}

export interface GeographyStreamResult {
  readonly added: readonly string[];
  readonly removed: readonly string[];
  readonly currentSectorId: string | null;
  readonly state: SceneStreamState;
}

export class PhaserGeographyStream {
  private readonly manager: SceneStreamManager;
  private readonly renderer: SectorViewRenderer;
  private readonly visible = new Set<string>();
  private playerPoint: Point;
  private lastSectorId: string | null = null;
  private disposed = false;

  constructor(options: PhaserGeographyOptions) {
    this.manager = new SceneStreamManager({
      loader: options.loader,
      partition: options.partition,
      ...(options.cacheSize === undefined ? {} : { cacheSize: options.cacheSize }),
      ...(options.concurrency === undefined ? {} : { concurrency: options.concurrency }),
      ...(options.loadRing === undefined ? {} : { loadRing: options.loadRing }),
    });
    this.renderer = options.renderer;
    this.playerPoint = options.initialPoint ?? { x: 0, y: 0 };
    this.manager.focusSector(this.playerPoint);
  }

  /** Posición autorizada por el servidor; no se recalcula en el cliente. */
  setPlayerPosition(point: Point): void {
    this.playerPoint = point;
    this.manager.focusSector(point);
  }

  getPlayerPosition(): Point {
    return this.playerPoint;
  }

  async update(): Promise<GeographyStreamResult> {
    const state = await this.manager.refresh();
    const loaded = new Map(
      this.manager.loadedSectors().map((payload) => [payload.sectorId, payload]),
    );
    const added: string[] = [];
    const removed: string[] = [];
    for (const sectorId of this.visible) {
      if (!loaded.has(sectorId)) {
        this.renderer.removeSector(sectorId);
        this.visible.delete(sectorId);
        removed.push(sectorId);
      }
    }
    for (const [sectorId, payload] of loaded) {
      if (!this.visible.has(sectorId)) {
        this.renderer.addSector(payload as SettlementSectorPayload);
        this.visible.add(sectorId);
        added.push(sectorId);
      }
    }
    this.lastSectorId = state.currentSectorId;
    if (state.currentSectorId !== null) {
      this.renderer.setActiveSector(state.currentSectorId);
    }
    return { added, removed, currentSectorId: state.currentSectorId, state };
  }

  currentSectorId(): string | null {
    return this.lastSectorId;
  }

  visibleSectorIds(): readonly string[] {
    return [...this.visible];
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.manager.dispose();
    for (const sectorId of this.visible) {
      this.renderer.removeSector(sectorId);
    }
    this.visible.clear();
  }
}

export type { SectorPayload };
