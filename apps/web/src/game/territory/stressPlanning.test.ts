import { describe, expect, it } from 'vitest';
import {
  planBuildingPlacements,
  planDecorationPlacements,
  planTerrainStamps,
} from './drawTerritoryScene';
import { pilotNeighborhoodScene } from './pilotScene';
import { DECORATION_FOOTPRINTS_PX, type Decoration, type TerritorySceneConfig } from './sceneModel';
import type { DecorationSpriteLookup } from './decorationSprites';

const lookup: DecorationSpriteLookup = {
  propsAvailable: false,
  propFrame: () => null,
  vehiclesAvailable: false,
  vehicleRow: () => null,
  vehicleHasFrame: () => false,
};

describe('planificación de escenas densas (sin hardware)', () => {
  it('planifica 1800 decoraciones y 600 edificios sin perder ninguno ni producir NaN', () => {
    const base = pilotNeighborhoodScene();
    const kinds = Object.keys(
      DECORATION_FOOTPRINTS_PX,
    ) as (keyof typeof DECORATION_FOOTPRINTS_PX)[];
    const columns = 60;
    const decorations = Array.from({ length: 1800 }, (_, index): Decoration => {
      const kind = kinds[index % kinds.length]!;
      const x = (base.size.width / columns) * (index % columns);
      const y = (base.size.height / 30) * Math.floor(index / columns);
      const variant = index % 8;
      if (kind === 'car') {
        return { kind, x, y, color: index % 2 === 0 ? 4169100 : 11814719, variant };
      }
      if (kind === 'palm') {
        return { kind, x, y, variant };
      }
      return { kind, x, y, variant };
    });
    const buildings = Array.from({ length: 600 }, (_, index) => {
      const source = base.buildings[index % base.buildings.length]!;
      return {
        ...source,
        id: `stress-building-${index}`,
        x: source.x + (index % 20) * base.size.width * 0.01,
        y: source.y + Math.floor(index / 20) * base.size.height * 0.01,
      };
    });
    const config: TerritorySceneConfig = { ...base, decorations, buildings };

    const decorationPlacements = planDecorationPlacements(config, lookup);
    expect(decorationPlacements).toHaveLength(decorations.length);
    for (const placement of decorationPlacements) {
      expect(Number.isFinite(placement.x)).toBe(true);
      expect(Number.isFinite(placement.y)).toBe(true);
      expect(Number.isFinite(placement.depth)).toBe(true);
      expect(Number.isFinite(placement.shadowDepth)).toBe(true);
      expect(placement.shadowDepth).toBeLessThan(placement.depth);
    }

    const buildingPlacements = planBuildingPlacements(config);
    expect(buildingPlacements).toHaveLength(buildings.length);
    for (const placement of buildingPlacements) {
      expect(Number.isFinite(placement.depth)).toBe(true);
      expect(placement.rect.width).toBeGreaterThan(0);
      expect(placement.rect.height).toBeGreaterThan(0);
    }

    // 30 × 20 celdas de 32 px: el plan de terreno no depende del número de props.
    const terrain = planTerrainStamps(base, 960, 640);
    expect(terrain.grid.columns).toBe(30);
    expect(terrain.grid.rows).toBe(20);
    expect(terrain.stamps).toHaveLength(600);
    expect(terrain.stamps.every((stamp) => stamp.frame.length > 0)).toBe(true);
  });

  it('la misma entrada produce el mismo plan (determinismo para medir en dispositivo)', () => {
    const base = pilotNeighborhoodScene();
    const first = planDecorationPlacements(base, lookup);
    const second = planDecorationPlacements(base, lookup);
    expect(second.map((placement) => [placement.x, placement.y, placement.depth])).toEqual(
      first.map((placement) => [placement.x, placement.y, placement.depth]),
    );
  });
});
