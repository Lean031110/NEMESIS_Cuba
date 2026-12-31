/**
 * Pruebas de consumo real de los atlas por parte de los consumidores Phaser.
 *
 * No se limitan a comprobar que un nombre exista en un JSON: ejecutan las
 * funciones puras que usa `drawTerritoryScene`, `actorState` y el registro de
 * frames de `textureAtlas` sobre los metadatos y PNG reales, verifican que los
 * frames se registren en la textura y que las celdas tengan píxeles visibles.
 * También comprueban los fallbacks cuando falta textura, metadatos o frame.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import {
  ACTOR_DIRECTION_BASE,
  ACTOR_IDLE_FRAMES,
  ACTOR_PREPARED_STATES,
  actorFrameColumn,
} from '../actorState';
import { footDepth } from '../presentation';
import {
  atlasRowFor,
  ensureAtlasFrames,
  frameIndexFor,
  readAtlas,
  type AtlasMetadata,
} from '../textureAtlas';
import {
  PROP_ALPHA_BOTTOM_ROW,
  VEHICLE_MODELS,
  decorationSpritePlan,
  propIdForDecoration,
  type DecorationSpriteLookup,
} from './decorationSprites';
import {
  planBuildingPlacements,
  planDecorationPlacements,
  planTerrainStamps,
  TERRAIN_CELL_PX,
  TILE_SCALE,
} from './drawTerritoryScene';
import { HOUSING_PREFAB_IDS, buildingPrefabId, housingFacadeForCategory } from './buildings';
import { pilotNeighborhoodScene } from './pilotScene';
import { listPlayableSceneIds, loadPlayableScene } from './playableScenes';
import {
  DECORATION_FOOTPRINTS_PX,
  HOUSING_VISUAL_TIERS,
  type TerritorySceneConfig,
} from './sceneModel';
import { buildTerrainGrid, TERRAIN_DRAW_ORDER, TERRAIN_FAMILY_STATUS } from './terrainAutotile';
import { ambientEffectPlan, ambientFramesUsed } from './ambientEffects';

interface PngImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs') as { PNG: { sync: { read: (bytes: Buffer) => PngImage } } };

const root = new URL('../../../../..', import.meta.url);
const readJson = (relativePath: string) =>
  JSON.parse(readFileSync(new URL(relativePath, root), 'utf8'));
const readPng = (relativePath: string) => PNG.sync.read(readFileSync(new URL(relativePath, root)));

const terrainPath = 'assets/generated/tilesets/caribbean-terrain-v002';
const propsPath = 'assets/generated/props/urban-props-v002';
const buildingsPath = 'assets/generated/buildings/community-prefabs-v002';
const citizensPath = 'assets/generated/characters/citizens-atlas-core-v002';
const vehiclesPath = 'assets/generated/vehicles/vehicles-v001';

function cellHasOpaquePixels(
  png: PngImage,
  metadata: { cell: { width: number; height: number } },
  column: number,
  row: number,
): boolean {
  for (let y = 0; y < metadata.cell.height; y += 1) {
    for (let x = 0; x < metadata.cell.width; x += 1) {
      const index =
        ((row * metadata.cell.height + y) * png.width + column * metadata.cell.width + x) * 4;
      if (png.data[index + 3] !== 0) return true;
    }
  }
  return false;
}

function sceneWithAtlas(metadata: AtlasMetadata | null) {
  const frames = new Set<string>(['__BASE']);
  const texture = {
    has: (name: string) => frames.has(name),
    add: (name: string) => {
      frames.add(name);
      return null;
    },
  };
  const scene = {
    cache: {
      json: {
        get: (key: string) => (key.endsWith(':meta') ? metadata : undefined),
      },
    },
    textures: {
      exists: (key: string) => key === 'game:test' && metadata !== null,
      get: () => texture,
    },
  };
  return { scene: scene as unknown as Phaser.Scene, frames };
}

function metadataFor(relativePath: string): AtlasMetadata {
  return readJson(`${relativePath}.json`) as AtlasMetadata;
}

function terrainConfig(sceneId: string): TerritorySceneConfig {
  const scenes = readJson('apps/web/src/game/territory/data/playable-scenes.json') as {
    scenes: TerritorySceneConfig[];
  };
  const scene = scenes.scenes.find((entry) => entry.sceneId === sceneId);
  if (scene === undefined) throw new Error(`escena ausente: ${sceneId}`);
  return scene;
}

function sceneSize(config: TerritorySceneConfig) {
  return {
    width: config.size.width * config.pixelsPerUnit,
    height: config.size.height * config.pixelsPerUnit,
  };
}

describe('consumidor real: terreno', () => {
  const metadata = metadataFor(terrainPath);
  const png = readPng(`${terrainPath}.png`);
  it('usa el atlas terrain-caribbean-v002', () => {
    expect((metadata as unknown as { assetId: string }).assetId).toBe('terrain-caribbean-v002');
  });

  it('genera la cuadrícula, elige centro o máscara y registra todos los frames en Phaser', () => {
    const config = pilotNeighborhoodScene();
    const size = sceneSize(config);
    const grid = buildTerrainGrid(config, {
      cellPx: TERRAIN_CELL_PX,
      widthPx: size.width,
      heightPx: size.height,
    });
    const plan = planTerrainStamps(config, size.width, size.height);
    expect(plan.grid.columns).toBe(grid.columns);
    expect(plan.stamps).toHaveLength(grid.columns * grid.rows);
    const pilotMaterials = new Set<string>(plan.stamps.map((stamp) => stamp.material));
    for (const material of [
      'grass',
      'dirt',
      'sidewalk',
      'curb',
      'asphalt',
      'patio',
      'commercial-tile',
      'path',
    ]) {
      expect(pilotMaterials.has(material), `el piloto no pinta ${material}`).toBe(true);
    }
    expect(plan.stamps.some((stamp) => stamp.frame.includes(':center:'))).toBe(true);
    expect(plan.stamps.some((stamp) => stamp.frame.includes(':mask:'))).toBe(true);

    const { scene, frames } = sceneWithAtlas(metadata);
    expect(ensureAtlasFrames(scene, 'game:test')).toBe(true);
    for (const stamp of plan.stamps) {
      expect(frames.has(stamp.frame), `frame no registrado: ${stamp.frame}`).toBe(true);
      if (stamp.underlayFrame !== undefined) {
        expect(
          frames.has(stamp.underlayFrame),
          `capa inferior no registrada: ${stamp.underlayFrame}`,
        ).toBe(true);
      }
    }
    expect(frames.has('grass:center:0')).toBe(true);
    expect(frames.has('asphalt:mask:0')).toBe(true);

    // La transición costera usa agua, arena, orilla y malecón con frames reales.
    const coastalConfig = terrainConfig('costa-sintetica');
    const coastalSize = sceneSize(coastalConfig);
    const coastal = planTerrainStamps(coastalConfig, coastalSize.width, coastalSize.height);
    const coastalMaterials = new Set<string>(coastal.stamps.map((stamp) => stamp.material));
    for (const material of ['water', 'sand', 'shore', 'hydraulic']) {
      expect(coastalMaterials.has(material), `la costa no pinta ${material}`).toBe(true);
    }
    for (const stamp of coastal.stamps) {
      expect(frames.has(stamp.frame), `frame costero no registrado: ${stamp.frame}`).toBe(true);
    }
  });

  it('cada frame estampado apunta a una celda real con píxeles visibles del PNG', () => {
    const families = new Map(
      (
        (
          metadata as unknown as {
            families: {
              id: string;
              row: number;
              centerColumns: number[];
              maskColumns: Record<string, number>;
            }[];
          }
        ).families ?? []
      ).map((family) => [family.id, family]),
    );
    const config = pilotNeighborhoodScene();
    const size = sceneSize(config);
    const plan = planTerrainStamps(config, size.width, size.height);
    const checked = new Set<string>();
    for (const stamp of plan.stamps) {
      if (checked.has(stamp.frame)) continue;
      checked.add(stamp.frame);
      const match = /^([a-z-]+):(?:center:([0-3])|mask:(\d+))$/.exec(stamp.frame);
      expect(match, `frame con formato inválido: ${stamp.frame}`).not.toBeNull();
      const family = families.get(match?.[1] ?? '');
      expect(family, `familia ausente: ${stamp.frame}`).toBeDefined();
      const column =
        match?.[2] !== undefined
          ? family!.centerColumns[Number(match[2])]!
          : family!.maskColumns[String(match?.[3])]!;
      expect(
        cellHasOpaquePixels(png, metadata, column, family!.row),
        `celda vacía para ${stamp.frame}`,
      ).toBe(true);
    }
    const usedFamilies = new Set(plan.stamps.map((stamp) => stamp.material));
    for (const material of usedFamilies) {
      expect(TERRAIN_FAMILY_STATUS[material as keyof typeof TERRAIN_FAMILY_STATUS]).toBe(
        'integrated',
      );
    }
    expect(TERRAIN_DRAW_ORDER[0]).toBe('grass');
  });

  it('el renderizado de transiciones no deja huecos con las máscaras reales', () => {
    const coastal = terrainConfig('costa-sintetica');
    const size = sceneSize(coastal);
    const plan = planTerrainStamps(coastal, size.width, size.height);
    const families = new Map(
      (
        (
          metadata as unknown as {
            families: {
              id: string;
              row: number;
              centerColumns: number[];
              maskColumns: Record<string, number>;
            }[];
          }
        ).families ?? []
      ).map((family) => [family.id, family]),
    );
    const columnFor = (frame: string): { row: number; column: number } => {
      const match = /^([a-z-]+):(?:center:([0-3])|mask:(\d+))$/.exec(frame);
      const family = families.get(match?.[1] ?? '');
      if (family === undefined) throw new Error(`familia inexistente: ${frame}`);
      return {
        row: family.row,
        column:
          match?.[2] !== undefined
            ? family.centerColumns[Number(match[2])]!
            : family.maskColumns[String(match?.[3])]!,
      };
    };
    // Cada celda estampa su capa inferior (si es máscara) y luego su frame;
    // los 16×16 píxeles deben quedar opacos con el alfa real del PNG.
    for (const stamp of plan.stamps) {
      if (stamp.frame.includes(':mask:')) {
        expect(stamp.underlayFrame, `máscara sin capa inferior: ${stamp.frame}`).toBeDefined();
      }
      const covered = new Uint8Array(16 * 16);
      for (const frame of [stamp.underlayFrame, stamp.frame]) {
        if (frame === undefined) continue;
        const target = columnFor(frame);
        for (let y = 0; y < 16; y += 1) {
          for (let x = 0; x < 16; x += 1) {
            const offset = ((target.row * 16 + y) * png.width + target.column * 16 + x) * 4;
            if (png.data[offset + 3] !== 0) covered[y * 16 + x] = 1;
          }
        }
      }
      expect(covered.indexOf(0), `hueco en (${stamp.column},${stamp.row})`).toBe(-1);
    }
  });

  it('sin textura o sin metadatos devuelve fallback en lugar de romper', () => {
    const missingTexture = sceneWithAtlas(null);
    expect(ensureAtlasFrames(missingTexture.scene, 'game:test')).toBe(false);
    const missingMetadata = sceneWithAtlas(null);
    expect(readAtlas(missingMetadata.scene, 'game:test')).toBeNull();
    expect(ensureAtlasFrames(missingMetadata.scene, 'game:test')).toBe(false);
  });
});

describe('consumidor real: props', () => {
  const metadata = metadataFor(propsPath);
  const png = readPng(`${propsPath}.png`);
  it('usa el atlas props-urban-v002', () => {
    expect((metadata as unknown as { assetId: string }).assetId).toBe('props-urban-v002');
  });
  const config = pilotNeighborhoodScene();
  const { scene, frames } = sceneWithAtlas(metadata);
  const ready = ensureAtlasFrames(scene, 'game:test');
  const lookup: DecorationSpriteLookup = {
    propsAvailable: ready,
    propFrame: (id) => {
      const frame = frameIndexFor(metadata, id);
      return frame !== null && frames.has(String(frame)) ? String(frame) : null;
    },
    vehiclesAvailable: false,
    vehicleRow: () => null,
    vehicleHasFrame: () => false,
  };

  it('corresponde cada decoración con un frame real y registrado', () => {
    const decorations = config.decorations.filter((decoration) => decoration.kind !== 'car');
    expect(decorations.length).toBeGreaterThan(30);
    const consumedProps = new Set<string>();
    for (const decoration of decorations) {
      const plan = decorationSpritePlan(decoration, lookup);
      expect(plan.kind, `${decoration.kind} debe usar sprite`).toBe('prop');
      if (plan.kind !== 'prop') continue;
      consumedProps.add(plan.id);
      const frame = frameIndexFor(metadata, plan.id);
      expect(frame, `frame inexistente para ${plan.id}`).not.toBeNull();
      expect(frames.has(String(frame))).toBe(true);
      expect(plan.placement.pivotY).toBeGreaterThan(0);
      const entry = (metadata.frames as { id: string; frame?: number }[]).find(
        (item) => item.id === plan.id,
      );
      expect(entry?.frame).toBe(frame);
      expect(
        cellHasOpaquePixels(
          png,
          metadata,
          frame! % metadata.grid.columns,
          Math.floor(frame! / metadata.grid.columns),
        ),
        `celda vacía para ${plan.id}`,
      ).toBe(true);
    }
  });

  it('el piloto consume los 32 props del atlas con frames registrados', () => {
    const allProps = (metadata.frames as { id: string }[]).map((frame) => frame.id);
    expect(allProps).toHaveLength(32);
    const consumed = new Set<string>();
    for (const decoration of config.decorations) {
      if (decoration.kind === 'car') continue;
      const plan = decorationSpritePlan(decoration, lookup);
      if (plan.kind === 'prop') consumed.add(plan.id);
    }
    expect(consumed).toEqual(new Set(allProps));
    // El plan de colocación usa el pivote del prop y una profundidad por pies.
    const placements = planDecorationPlacements(config, lookup);
    expect(placements.length).toBe(config.decorations.length);
    for (const placement of placements) {
      if (placement.plan.kind === 'prop') {
        expect(placement.depth).toBe(footDepth(placement.y));
      }
    }
  });

  it('sin textura, sin frame o con decoración desconocida usa fallback geométrico', () => {
    const unknown = decorationSpritePlan({ kind: 'desconocida' }, lookup);
    expect(unknown.kind).toBe('fallback');
    const missingAtlas = decorationSpritePlan(
      { kind: 'lamp' },
      { ...lookup, propsAvailable: false },
    );
    expect(missingAtlas.kind).toBe('fallback');
    const missingFrame = decorationSpritePlan(
      { kind: 'lamp' },
      { ...lookup, propFrame: () => null },
    );
    expect(missingFrame.kind).toBe('fallback');
    expect(decorationSpritePlan({ kind: 'car', color: 1 }, lookup).kind).toBe('fallback');
  });

  it('las huellas cubren exactamente los sprites escalados reales de props y vehículos', () => {
    const vehiclesMetadata = metadataFor(vehiclesPath);
    const vehiclesPng = readPng(`${vehiclesPath}.png`);
    const boundsFor = (
      sourcePng: PngImage,
      source: { cell: { width: number; height: number } },
      column: number,
      row: number,
    ) => {
      let minX = Number.POSITIVE_INFINITY;
      let maxX = -1;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = -1;
      for (let y = 0; y < source.cell.height; y += 1) {
        for (let x = 0; x < source.cell.width; x += 1) {
          const index =
            ((row * source.cell.height + y) * sourcePng.width + column * source.cell.width + x) *
              4 +
            3;
          if (sourcePng.data[index] === 0) continue;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      }
      return { minX, maxX, minY, maxY };
    };
    const unionRect = (rects: { left: number; top: number; right: number; bottom: number }[]) => {
      const left = Math.min(...rects.map((rect) => rect.left));
      const right = Math.max(...rects.map((rect) => rect.right));
      const top = Math.min(...rects.map((rect) => rect.top));
      const bottom = Math.max(...rects.map((rect) => rect.bottom));
      return { offsetX: left, offsetY: top, width: right - left, height: bottom - top };
    };
    const kinds = Object.keys(
      DECORATION_FOOTPRINTS_PX,
    ) as (keyof typeof DECORATION_FOOTPRINTS_PX)[];
    expect(kinds).toHaveLength(30);
    for (const kind of kinds) {
      if (kind === 'car') continue;
      const ids = new Set<string>();
      for (let variant = 0; variant < 6; variant += 1) {
        const id = propIdForDecoration({ kind, variant });
        if (id !== null) ids.add(id);
      }
      expect(ids.size, `sin props para ${kind}`).toBeGreaterThan(0);
      const rects = [...ids].map((id) => {
        const frame = frameIndexFor(metadata, id);
        expect(frame, `frame ausente: ${id}`).not.toBeNull();
        const bounds = boundsFor(
          png,
          metadata,
          frame! % metadata.grid.columns,
          Math.floor(frame! / metadata.grid.columns),
        );
        const pivotRow = PROP_ALPHA_BOTTOM_ROW[id] ?? 46;
        return {
          left: (bounds.minX - metadata.cell.width / 2) * TILE_SCALE,
          right: (bounds.maxX + 1 - metadata.cell.width / 2) * TILE_SCALE,
          top: (bounds.minY - (pivotRow + 1)) * TILE_SCALE,
          bottom: (bounds.maxY + 1 - (pivotRow + 1)) * TILE_SCALE,
        };
      });
      expect(DECORATION_FOOTPRINTS_PX[kind], `huella de ${kind}`).toEqual(unionRect(rects));
    }
    // Vehículos: unión de los 32 frames (8 modelos × 4 orientaciones), origen
    // (0.5, 28/32) y escala 2, igual que en `drawDecorations`.
    const vehicleRects: { left: number; top: number; right: number; bottom: number }[] = [];
    for (let row = 0; row < vehiclesMetadata.grid.rows; row += 1) {
      for (let column = 0; column < vehiclesMetadata.grid.columns; column += 1) {
        const bounds = boundsFor(vehiclesPng, vehiclesMetadata, column, row);
        vehicleRects.push({
          left: (bounds.minX - vehiclesMetadata.cell.width / 2) * TILE_SCALE,
          right: (bounds.maxX + 1 - vehiclesMetadata.cell.width / 2) * TILE_SCALE,
          top: (bounds.minY - 28) * TILE_SCALE,
          bottom: (bounds.maxY + 1 - 28) * TILE_SCALE,
        });
      }
    }
    expect(DECORATION_FOOTPRINTS_PX.car).toEqual(unionRect(vehicleRects));
    // En los props el pivote deja el borde inferior en el ancla: la profundidad
    // de respaldo coincide con la del sprite. Los vehículos conservan su origen
    // (0.5, 28/32) y pueden tener píxeles hasta 8 px por debajo del ancla.
    for (const kind of kinds) {
      if (kind === 'car') continue;
      const footprint = DECORATION_FOOTPRINTS_PX[kind];
      expect(footprint.offsetY + footprint.height, `borde inferior de ${kind}`).toBe(0);
    }
    expect(DECORATION_FOOTPRINTS_PX.car.offsetY + DECORATION_FOOTPRINTS_PX.car.height).toBe(8);
  });
});

describe('consumidor real: edificios', () => {
  const metadata = metadataFor(buildingsPath);
  const png = readPng(`${buildingsPath}.png`);
  it('usa el atlas buildings-community-v002', () => {
    expect((metadata as unknown as { assetId: string }).assetId).toBe('buildings-community-v002');
  });
  const config = pilotNeighborhoodScene();
  const { scene, frames } = sceneWithAtlas(metadata);
  const ready = ensureAtlasFrames(scene, 'game:test');
  const placements = planBuildingPlacements(config);

  it('selecciona el prefab del arquetipo, registra el frame y respeta anclas y huellas', () => {
    expect(ready).toBe(true);
    expect(placements.length).toBe(config.buildings.length);
    const entries = metadata.frames as {
      id: string;
      frame?: number;
      archetype?: string;
      anchor?: { x: number; y: number };
      footprint?: { width: number; height: number };
    }[];
    for (const placement of placements) {
      const frame = frameIndexFor(metadata, placement.prefabId);
      expect(frame, `sin prefab para ${placement.prefabId}`).not.toBeNull();
      expect(frames.has(String(frame))).toBe(true);
      expect(placement.rect.width).toBeGreaterThan(0);
      expect(placement.rect.height).toBeGreaterThan(0);
      expect(placement.depth).toBe(footDepth(placement.rect.y + placement.rect.height));
      const entry = entries.find((item) => item.id === placement.prefabId);
      expect(entry, `metadatos ausentes para ${placement.prefabId}`).toBeDefined();
      expect(entry?.frame).toBe(frame);
      expect(entry?.anchor ?? { x: 0, y: 0 }).toEqual({ x: 32, y: 62 });
      expect(entry?.anchor!.x).toBeLessThanOrEqual(metadata.cell.width);
      expect(entry?.anchor!.y).toBeLessThanOrEqual(metadata.cell.height);
      expect(entry?.footprint!.width).toBeGreaterThan(0);
      expect(entry?.footprint!.width).toBeLessThanOrEqual(metadata.cell.width);
      expect(entry?.footprint!.height).toBeLessThanOrEqual(metadata.cell.height);
      expect(
        cellHasOpaquePixels(
          png,
          metadata,
          frame! % metadata.grid.columns,
          Math.floor(frame! / metadata.grid.columns),
        ),
      ).toBe(true);
    }
  });

  it('ordena la profundidad por el borde inferior para que el edificio delante ocluya al de atrás', () => {
    const sortedByBottom = [...placements].sort(
      (left, right) => left.rect.y + left.rect.height - (right.rect.y + right.rect.height),
    );
    expect(sortedByBottom.length).toBeGreaterThan(1);
    for (let index = 1; index < sortedByBottom.length; index += 1) {
      const back = sortedByBottom[index - 1]!;
      const front = sortedByBottom[index]!;
      expect(front.depth).toBeGreaterThanOrEqual(back.depth);
    }
    const closest = sortedByBottom.at(-1)!;
    const farthest = sortedByBottom[0]!;
    expect(closest.depth).toBeGreaterThan(farthest.depth);
  });

  it('las casas eligen de forma determinista entre las ocho fachadas modulares', () => {
    const houses = config.buildings.filter((building) => building.archetype === 'casa');
    expect(houses.length).toBeGreaterThan(0);
    for (const house of houses) {
      const first = buildingPrefabId(house);
      expect(HOUSING_PREFAB_IDS).toContain(first);
      expect(buildingPrefabId({ ...house })).toBe(first);
      expect(frameIndexFor(metadata, first)).not.toBeNull();
      expect(frames.has(String(frameIndexFor(metadata, first)))).toBe(true);
    }
    // Los ocho frames existen y tienen píxeles; dos casas con id distinto pueden variar.
    const chosen = new Set<string>();
    for (let index = 0; index < 40; index += 1) {
      const id = buildingPrefabId({ id: `casa-${index}`, archetype: 'casa' });
      chosen.add(id);
      const frame = frameIndexFor(metadata, id)!;
      expect(
        cellHasOpaquePixels(
          png,
          metadata,
          frame % metadata.grid.columns,
          Math.floor(frame / metadata.grid.columns),
        ),
      ).toBe(true);
    }
    expect(chosen.size).toBe(HOUSING_PREFAB_IDS.length);
  });

  it('la categoría de vivienda fija una fachada compartida sin cambiar rect ni profundidad', () => {
    const categories = new Map<string, string>();
    for (const tier of HOUSING_VISUAL_TIERS) {
      const facade = housingFacadeForCategory(tier);
      expect(facade, `sin fachada para ${tier}`).not.toBeNull();
      expect(HOUSING_PREFAB_IDS).toContain(facade!);
      categories.set(tier, facade!);
      // Dos casas de la misma categoría con id distinto comparten fachada.
      expect(
        buildingPrefabId({ id: `casa-${tier}-a`, archetype: 'casa', housingCategory: tier }),
      ).toBe(facade);
      expect(
        buildingPrefabId({ id: `casa-${tier}-b`, archetype: 'casa', housingCategory: tier }),
      ).toBe(facade);
      const frame = frameIndexFor(metadata, facade!);
      expect(frame).not.toBeNull();
      expect(frames.has(String(frame))).toBe(true);
      expect(
        cellHasOpaquePixels(
          png,
          metadata,
          frame! % metadata.grid.columns,
          Math.floor(frame! / metadata.grid.columns),
        ),
      ).toBe(true);
    }
    // Cinco categorías, cinco fachadas distintas del atlas real.
    expect(new Set(categories.values()).size).toBe(HOUSING_VISUAL_TIERS.length);
    // La categoría no altera rect, colisión ni profundidad: solo el frame.
    const house = config.buildings.find((building) => building.archetype === 'casa')!;
    const plain = planBuildingPlacements(config).find(
      (placement) => placement.building.id === house.id,
    )!;
    const classified = planBuildingPlacements({
      ...config,
      buildings: config.buildings.map((building) =>
        building.id === house.id ? { ...building, housingCategory: 'LUXURY' as const } : building,
      ),
    }).find((placement) => placement.building.id === house.id)!;
    expect(classified.rect).toEqual(plain.rect);
    expect(classified.depth).toBe(plain.depth);
    // Un arquetipo no residencial ignora cualquier categoría y conserva su frame.
    expect(buildingPrefabId({ id: 'bodega-x', archetype: 'bodega' })).toBe('bodega');
  });

  it('si falta el atlas o el frame no hay sprite y se conserva el fallback geométrico', () => {
    const missing = sceneWithAtlas(null);
    expect(ensureAtlasFrames(missing.scene, 'game:test')).toBe(false);
    expect(frameIndexFor(null, 'bodega')).toBeNull();
    expect(frameIndexFor(metadata, 'arquetipo-inexistente')).toBeNull();
  });
});

describe('consumidor real: ciudadanos', () => {
  const metadata = metadataFor(citizensPath);
  const png = readPng(`${citizensPath}.png`);
  it('usa el atlas characters-citizens-core-v002', () => {
    expect((metadata as unknown as { assetId: string }).assetId).toBe(
      'characters-citizens-core-v002',
    );
  });

  it('cambia de frame real al caminar, conserva orientación y prepara estados futuros', () => {
    const { scene, frames } = sceneWithAtlas(metadata);
    expect(ensureAtlasFrames(scene, 'game:test')).toBe(true);
    for (const facing of ['south', 'north', 'east', 'west'] as const) {
      const walkFrames = new Set<number>();
      for (let step = 0; step < 4; step += 1) {
        const column = actorFrameColumn({
          state: 'walk',
          facing,
          time: step * 120,
          animate: true,
        });
        walkFrames.add(column);
        expect(frames.has(`0:${column}`), `frame de caminar no registrado: ${column}`).toBe(true);
        const match = /^(\d+):(\d+)$/.exec(`0:${column}`);
        expect(match).not.toBeNull();
        expect(cellHasOpaquePixels(png, metadata, column, 0)).toBe(true);
      }
      expect(walkFrames.size).toBe(4);
      expect(Math.min(...walkFrames)).toBe(ACTOR_DIRECTION_BASE[facing]);

      const idleFrames = new Set<number>();
      for (const time of [0, 650]) {
        const column = actorFrameColumn({ state: 'idle', facing, time, animate: true });
        idleFrames.add(column);
        expect(ACTOR_IDLE_FRAMES[facing]).toContain(column);
        expect(frames.has(`0:${column}`)).toBe(true);
        expect(cellHasOpaquePixels(png, metadata, column, 0)).toBe(true);
      }
      expect(idleFrames.size).toBe(2);
      for (const column of idleFrames) expect(walkFrames.has(column)).toBe(false);
    }
    for (const state of ACTOR_PREPARED_STATES) {
      const layout = (metadata as unknown as { frameLayout: Record<string, number[]> }).frameLayout;
      const framesForState = layout[state];
      expect(framesForState, `estado preparado ausente: ${state}`).toBeDefined();
      for (const column of framesForState!) {
        expect(column).toBeGreaterThanOrEqual(0);
        expect(column).toBeLessThan(metadata.grid.columns);
        expect(cellHasOpaquePixels(png, metadata, column, 0)).toBe(true);
      }
    }
  });

  it('todas las filas de ciudadanos registran sus columnas y tienen píxeles', () => {
    const { scene, frames } = sceneWithAtlas(metadata);
    expect(ensureAtlasFrames(scene, 'game:test')).toBe(true);
    for (let row = 0; row < metadata.grid.rows; row += 1) {
      for (const column of [0, 1, 2, 10, 18, 20, 23, 25, 27]) {
        expect(frames.has(`${row}:${column}`)).toBe(true);
        expect(
          cellHasOpaquePixels(png, metadata, column, row),
          `celda vacía fila ${row} columna ${column}`,
        ).toBe(true);
      }
    }
  });
});

describe('consumidor real: vehículos', () => {
  const metadata = metadataFor(vehiclesPath);
  const png = readPng(`${vehiclesPath}.png`);
  it('usa el atlas vehicles-cuban-v001', () => {
    expect((metadata as unknown as { assetId: string }).assetId).toBe('vehicles-cuban-v001');
  });
  const config = pilotNeighborhoodScene();
  const { scene, frames } = sceneWithAtlas(metadata);
  const vehiclesReady = ensureAtlasFrames(scene, 'game:test');
  const lookup: DecorationSpriteLookup = {
    propsAvailable: false,
    propFrame: () => null,
    vehiclesAvailable: vehiclesReady,
    vehicleRow: (id) => atlasRowFor(metadata, id),
    vehicleHasFrame: (frame) => frames.has(frame),
  };

  it('los coches del piloto usan modelos variados, su calle real y frames registrados', () => {
    const cars = config.decorations.filter((decoration) => decoration.kind === 'car');
    expect(cars.length).toBeGreaterThanOrEqual(6);
    const placements = planDecorationPlacements(config, lookup);
    const models = new Set<string>();
    const directions = new Set<string>();
    for (const placement of placements) {
      if (placement.plan.kind !== 'vehicle') continue;
      const { plan } = placement;
      models.add(plan.model);
      directions.add(plan.direction);
      const row = atlasRowFor(metadata, plan.model);
      expect(row, `modelo sin fila: ${plan.model}`).not.toBeNull();
      expect(plan.frame).toBe(`${row}:${plan.column}`);
      expect(frames.has(plan.frame)).toBe(true);
      expect(cellHasOpaquePixels(png, metadata, plan.column, row!)).toBe(true);
      expect(placement.shadowDepth).toBeLessThan(placement.depth);
    }
    expect(models.size).toBeGreaterThanOrEqual(4);
    expect(directions.has('east') || directions.has('west')).toBe(true);
    expect(directions.has('north') || directions.has('south')).toBe(true);
  });

  it('los ocho modelos y las cuatro orientaciones existen y hay fallback si falta el atlas', () => {
    const models = (metadata.frames as { id: string }[]).map((frame) => frame.id);
    expect(models).toHaveLength(8);
    for (const model of models) {
      for (const column of [0, 1, 2, 3]) {
        const plan = decorationSpritePlan(
          { kind: 'car', color: column < 2 ? 0 : 1, variant: models.indexOf(model) },
          lookup,
          column % 2 === 0 ? 'vertical' : 'horizontal',
        );
        expect(plan.kind).toBe('vehicle');
        if (plan.kind !== 'vehicle') continue;
        expect(plan.model).toBe(model);
        expect(plan.column).toBe(column);
        expect(frames.has(plan.frame)).toBe(true);
        const row = atlasRowFor(metadata, model)!;
        expect(cellHasOpaquePixels(png, metadata, plan.column, row)).toBe(true);
      }
    }
    const missingAtlas = decorationSpritePlan(
      { kind: 'car', color: 1 },
      { ...lookup, vehiclesAvailable: false },
    );
    expect(missingAtlas.kind).toBe('fallback');
    const missingFrame = decorationSpritePlan(
      { kind: 'car', color: 1 },
      { ...lookup, vehicleHasFrame: () => false },
    );
    expect(missingFrame.kind).toBe('fallback');
  });

  it('el inventario consumido y la simetría del arte coinciden con la documentación', () => {
    const used = new Set<string>();
    for (const sceneId of listPlayableSceneIds()) {
      const sceneConfig = loadPlayableScene(sceneId);
      const placements = planDecorationPlacements(sceneConfig, lookup);
      for (const placement of placements) {
        if (placement.plan.kind !== 'vehicle') continue;
        used.add(placement.plan.frame);
      }
    }
    expect([...used].sort()).toEqual([
      '0:1',
      '0:2',
      '1:3',
      '2:3',
      '3:1',
      '4:0',
      '4:1',
      '5:3',
      '6:1',
      '7:1',
      '7:3',
    ]);
    expect(32 - used.size).toBe(21);
    const cellPixels = (row: number, column: number) => {
      const pixels: number[] = [];
      for (let y = 0; y < metadata.cell.height; y += 1) {
        for (let x = 0; x < metadata.cell.width; x += 1) {
          const index =
            ((row * metadata.cell.height + y) * png.width + column * metadata.cell.width + x) * 4;
          pixels.push(...png.data.slice(index, index + 4));
        }
      }
      return pixels;
    };
    for (let row = 0; row < metadata.grid.rows; row += 1) {
      expect(cellPixels(row, 0), `vertical ${row}`).toEqual(cellPixels(row, 2));
      expect(cellPixels(row, 1), `horizontal ${row}`).toEqual(cellPixels(row, 3));
    }
  });
});

describe('consumidor real: efectos e iconos de escena', () => {
  const effectsMetadata = metadataFor('assets/generated/effects/ambient-fx-core-v001');
  const effectsPng = readPng('assets/generated/effects/ambient-fx-core-v001.png');
  const iconsMetadata = metadataFor('assets/generated/ui/icons-world-v001');
  const iconsPng = readPng('assets/generated/ui/icons-world-v001.png');

  it('usa los atlas effects-ambient-core-v001 y ui-icons-world-v001 con píxeles reales', () => {
    expect((effectsMetadata as unknown as { assetId: string }).assetId).toBe(
      'effects-ambient-core-v001',
    );
    expect((iconsMetadata as unknown as { assetId: string }).assetId).toBe('ui-icons-world-v001');
    const effects = sceneWithAtlas(effectsMetadata);
    expect(ensureAtlasFrames(effects.scene, 'game:test')).toBe(true);
    for (const id of [
      'soft-shadow',
      'dust',
      'leaf-a',
      'leaf-b',
      'ripple-a',
      'ripple-b',
      'sparkle',
    ]) {
      const frame = frameIndexFor(effectsMetadata, id);
      expect(frame, `sin frame de efecto ${id}`).not.toBeNull();
      expect(effects.frames.has(String(frame))).toBe(true);
      expect(
        cellHasOpaquePixels(
          effectsPng,
          effectsMetadata,
          frame! % effectsMetadata.grid.columns,
          Math.floor(frame! / effectsMetadata.grid.columns),
        ),
      ).toBe(true);
    }
    const icons = sceneWithAtlas(iconsMetadata);
    expect(ensureAtlasFrames(icons.scene, 'game:test')).toBe(true);
    const door = frameIndexFor(iconsMetadata, 'door');
    expect(door).not.toBeNull();
    expect(icons.frames.has(String(door))).toBe(true);
    expect(
      cellHasOpaquePixels(
        iconsPng,
        iconsMetadata,
        door! % iconsMetadata.grid.columns,
        Math.floor(door! / iconsMetadata.grid.columns),
      ),
    ).toBe(true);
  });
});

const sceneBundle = readJson('apps/web/src/game/territory/data/playable-scenes.json') as {
  scenes: TerritorySceneConfig[];
};
const assetsSource = readFileSync(new URL('../assets.ts', import.meta.url), 'utf8');

describe('auditoría de frames: edificios', () => {
  const metadata = metadataFor(buildingsPath);

  it('los 15 arquetipos aparecen en contenido y las 8 viviendas son resolubles', () => {
    const archetypes = new Set<string>();
    for (const scene of sceneBundle.scenes) {
      for (const building of scene.buildings) archetypes.add(building.archetype);
    }
    expect(archetypes.size).toBe(15);
    for (const archetype of archetypes) {
      if (archetype === 'casa') continue;
      expect(frameIndexFor(metadata, archetype), `sin prefab ${archetype}`).not.toBeNull();
    }
    const housing = new Set(
      HOUSING_PREFAB_IDS.map((_, index) =>
        buildingPrefabId({ id: `casa-auditoria-${index}`, archetype: 'casa' }),
      ),
    );
    expect(housing.size).toBe(HOUSING_PREFAB_IDS.length);
    for (const id of housing) expect(frameIndexFor(metadata, id)).not.toBeNull();
  });
});

describe('auditoría de frames: vehículos estáticos', () => {
  const metadata = metadataFor(vehiclesPath);
  const lookup: DecorationSpriteLookup = {
    propsAvailable: true,
    propFrame: () => null,
    vehiclesAvailable: true,
    vehicleRow: (id) => atlasRowFor(metadata, id),
    vehicleHasFrame: () => true,
  };

  it('los 8 modelos y las 4 orientaciones aparecen en contenido real', () => {
    const models = new Set<string>();
    const directions = new Set<string>();
    for (const scene of sceneBundle.scenes) {
      for (const placement of planDecorationPlacements(scene, lookup)) {
        if (placement.plan.kind !== 'vehicle') continue;
        models.add(placement.plan.model);
        directions.add(placement.plan.direction);
      }
    }
    expect([...models].sort()).toEqual([...VEHICLE_MODELS].sort());
    expect([...directions].sort()).toEqual(['east', 'north', 'south', 'west']);
  });
});

describe('auditoría de frames: ciudadanos', () => {
  const core = metadataFor(citizensPath);
  const spare = metadataFor('assets/generated/characters/citizens-atlas-spare-v002');

  it('el runtime cubre las 6 filas con NPC y las 2 sobrantes quedan fuera', () => {
    const roster = readFileSync(
      new URL('../../../../../packages/npc/src/first-neighborhood.ts', import.meta.url),
      'utf8',
    );
    const npcCount = (roster.match(/npcId: '/g) ?? []).length;
    expect(npcCount).toBe(6);
    expect((core as unknown as { grid: { rows: number } }).grid.rows).toBe(npcCount);
    expect((core as unknown as { frames: unknown[] }).frames).toHaveLength(npcCount);
    expect((spare as unknown as { grid: { rows: number } }).grid.rows).toBe(2);
    expect((spare as unknown as { frames: unknown[] }).frames).toHaveLength(2);
    expect(assetsSource).toContain('citizens-atlas-core-v002.png');
    expect(assetsSource).not.toContain('citizens-atlas-v002.png');
    expect(assetsSource).not.toContain('citizens-atlas-spare-v002.png');
  });
});

describe('auditoría de frames: efectos e iconos separados', () => {
  const effectsCore = metadataFor('assets/generated/effects/ambient-fx-core-v001');
  const effectsFuture = metadataFor('assets/generated/effects/ambient-fx-future-v001');
  const iconsCore = metadataFor('assets/generated/ui/icons-world-v001');
  const iconsFuture = metadataFor('assets/generated/ui/icons-phone-v001');

  it('el pack de efectos runtime coincide exactamente con los frames usados', () => {
    const used = new Set<string>();
    for (const scene of sceneBundle.scenes) {
      for (const id of ambientFramesUsed(ambientEffectPlan(scene, false))) used.add(id);
    }
    const coreIds = new Set(
      (effectsCore as unknown as { frames: { id: string }[] }).frames.map((frame) => frame.id),
    );
    expect([...coreIds].sort()).toEqual([...used].sort());
    const futureIds = new Set(
      (effectsFuture as unknown as { frames: { id: string }[] }).frames.map((frame) => frame.id),
    );
    expect(futureIds.size).toBe(9);
    for (const id of futureIds) expect(used.has(id)).toBe(false);
    expect(assetsSource).toContain('ambient-fx-core-v001.png');
    expect(assetsSource).not.toContain('ambient-fx-v001.png');
    expect(assetsSource).not.toContain('ambient-fx-future-v001.png');
  });

  it('el pack de iconos runtime conserva solo door y el resto queda draft', () => {
    const coreIds = (iconsCore as unknown as { frames: { id: string }[] }).frames.map(
      (frame) => frame.id,
    );
    expect(coreIds).toEqual(['door']);
    const futureIds = (iconsFuture as unknown as { frames: { id: string }[] }).frames.map(
      (frame) => frame.id,
    );
    expect(futureIds).toHaveLength(31);
    expect(futureIds).not.toContain('door');
    expect(assetsSource).toContain('icons-world-v001.png');
    expect(assetsSource).not.toContain('icons-v001.png');
    expect(assetsSource).not.toContain('icons-phone-v001.png');
  });
});
