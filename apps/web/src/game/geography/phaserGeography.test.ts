import { describe, expect, it } from 'vitest';
import {
  generateSettlement,
  partitionSettlement,
  sectorPayload,
  type SectorLoader,
  type SettlementSectorPayload,
} from '@nemesis/geography';
import { PhaserGeographyStream, type SectorViewRenderer } from './phaserGeography';

const pkg = generateSettlement('cu-camaguey-camaguey');
const partition = partitionSettlement(pkg, 420);

function loader(): SectorLoader {
  return {
    async load(sectorId) {
      const match = /#(\d+)-(\d+)$/.exec(sectorId);
      if (match === null) throw new Error('sector inválido');
      const payload = sectorPayload(pkg, Number(match[1]), Number(match[2]), partition);
      if (payload === null) throw new Error('sector fuera de la escena');
      return payload;
    },
  };
}

class FakeRenderer implements SectorViewRenderer {
  readonly canvas = { id: 'phaser-canvas' };
  readonly added: string[] = [];
  readonly removed: string[] = [];
  active: string | null = null;
  addSector(payload: SettlementSectorPayload): void {
    this.added.push(payload.sectorId);
  }
  removeSector(sectorId: string): void {
    this.removed.push(sectorId);
  }
  setActiveSector(sectorId: string): void {
    this.active = sectorId;
  }
}

describe('PhaserGeographyStream', () => {
  it('carga los sectores vecinos y conserva el canvas y la posición', async () => {
    const renderer = new FakeRenderer();
    const canvas = renderer.canvas;
    const stream = new PhaserGeographyStream({
      loader: loader(),
      partition,
      renderer,
      cacheSize: 12,
      initialPoint: pkg.spawn,
    });
    const first = await stream.update();
    expect(first.added.length).toBeGreaterThanOrEqual(4);
    expect(first.removed).toEqual([]);
    expect(first.currentSectorId).not.toBeNull();
    expect(renderer.active).toBe(first.currentSectorId);
    expect(stream.getPlayerPosition()).toEqual(pkg.spawn);
    expect(renderer.canvas).toBe(canvas);

    const second = await stream.update();
    expect(second.added).toEqual([]);
    expect(second.removed).toEqual([]);
    expect(renderer.canvas).toBe(canvas);
  });

  it('retira sectores lejanos y no duplica los activos al desplazarse', async () => {
    const renderer = new FakeRenderer();
    const stream = new PhaserGeographyStream({
      loader: loader(),
      partition,
      renderer,
      cacheSize: 6,
      initialPoint: { x: pkg.bounds.width * 0.1, y: pkg.bounds.height * 0.1 },
    });
    const first = await stream.update();
    const initial = [...stream.visibleSectorIds()];
    expect(initial.length).toBeGreaterThan(0);

    stream.setPlayerPosition({
      x: pkg.bounds.width * 0.9,
      y: pkg.bounds.height * 0.9,
    });
    const second = await stream.update();
    expect(second.removed.length).toBeGreaterThan(0);
    const visible = new Set(stream.visibleSectorIds());
    for (const sectorId of initial) {
      if (!visible.has(sectorId)) expect(renderer.removed).toContain(sectorId);
    }
    expect(new Set(renderer.added).size).toBe(renderer.added.length);
    expect(second.currentSectorId).not.toBe(first.currentSectorId);
    expect(stream.getPlayerPosition()).toEqual({
      x: pkg.bounds.width * 0.9,
      y: pkg.bounds.height * 0.9,
    });
  });

  it('se descarga por completo sin tocar la escena contenedora', async () => {
    const renderer = new FakeRenderer();
    const stream = new PhaserGeographyStream({
      loader: loader(),
      partition,
      renderer,
      cacheSize: 12,
      initialPoint: pkg.spawn,
    });
    await stream.update();
    const visible = stream.visibleSectorIds().length;
    stream.dispose();
    expect(stream.visibleSectorIds()).toHaveLength(0);
    expect(renderer.removed).toHaveLength(visible);
    expect(renderer.canvas.id).toBe('phaser-canvas');
    stream.dispose();
    expect(renderer.removed).toHaveLength(visible);
  });
});
