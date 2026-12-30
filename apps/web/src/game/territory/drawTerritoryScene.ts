/**
 * Renderizador de una escena territorial a partir de su configuración.
 *
 * Phaser solo dibuja lo que dice el config. No hay coordenadas provinciales ni
 * nombres de archivo dispersos: los edificios se pintan con el prefab de su
 * arquetipo (VIS-001) y las capas siguen la plantilla.
 */
import { footDepth } from '../presentation';
import { regionKeyFor, type RegionObject } from '../assets/regionVisibility';
import type Phaser from 'phaser';
import { GAME_ASSETS } from '../assets';
import { atlasRowFor, ensureAtlasFrames, frameIndexFor, readAtlas } from '../textureAtlas';
import {
  BUILDING_VISUAL_PAD_PX,
  DECORATION_FOOTPRINTS_PX,
  INTERACTION_MARKER_PX,
  JETTY_HEIGHT_PX,
  PARK_FOOTPRINT_PX,
  SCENE_TEMPLATES,
  blockingFindings,
  interactionLabelBox,
  parseSceneConfig,
  validateSceneConfig,
  type BuildingSpec,
  type CoastalFeature,
  type Decoration,
  type LayerId,
  type TerritorySceneConfig,
} from './sceneModel';
import { drawPrefab, drawParkPrefab } from './prefabs';
import {
  TERRAIN_DRAW_ORDER,
  TERRAIN_PRIORITY,
  buildTerrainGrid,
  terrainAt,
  terrainCenterVariant,
  terrainFrameAt,
  type TerrainGrid,
  type TerrainMaterial,
} from './terrainAutotile';
import {
  decorationSpritePlan,
  vehicleOrientationForPoint,
  type DecorationSpriteLookup,
  type DecorationSpritePlan,
} from './decorationSprites';
import { buildingPrefabId } from './buildings';

const GROUND = 0x3d3326;
const DIRT = 0x5b4a35;
const GROUND_LINE = 0x4a3d2c;
const SIDEWALK = 0x8b7c68;
const ROAD = 0x252a31;
const ROAD_BASE = 0x2b2f35;
const CURB = 0x9a8a73;
const SEA = 0x2e6f8e;
const FOAM = 0xd8ecf2;
const SAND = 0xd9c39a;

const DEPTH: Readonly<Record<LayerId, number>> = Object.freeze({
  ground: 0,
  roads: 1,
  parks: 2,
  coastal: 3,
  buildings: 4,
  'street-furniture': 5,
  'interaction-points': 9,
});

/**
 * Dibuja una escena. Acepta datos sin tipar a propósito: el renderizador nunca
 * consume una configuración sin pasar por el parsing estructural y el
 * validador semántico compartido.
 */
export function drawTerritoryScene(scene: Phaser.Scene, input: unknown) {
  const parsed = parseSceneConfig(input);
  if (!parsed.ok) {
    throw new Error(
      `config de escena malformada: ${parsed.findings.map((finding) => finding.code).join(', ')}`,
    );
  }
  const config = parsed.config;
  // Misma validación que se usa fuera de Phaser: si hay un error bloqueante,
  // no se dibuja nada fuera de la escena.
  const blocking = blockingFindings(validateSceneConfig(config));
  if (blocking.length > 0) {
    throw new Error(
      `config de escena inválida: ${blocking.map((finding) => finding.code).join(', ')}`,
    );
  }
  const template = SCENE_TEMPLATES[config.templateId];
  const px = (value: number): number => value * config.pixelsPerUnit;
  const width = px(config.size.width);
  const height = px(config.size.height);

  const labels: Phaser.GameObjects.Text[] = [];
  const lamps: { x: number; y: number }[] = [];
  const statics: { key: string; object: RegionObject }[] = [];
  let terrainTextured = false;
  for (const layer of template.layers) {
    switch (layer) {
      case 'ground':
        terrainTextured = drawGround(scene, config, width, height);
        break;
      case 'roads':
        drawRoads(scene, config, width, height, terrainTextured);
        break;
      case 'parks':
        drawParks(scene, config);
        break;
      case 'coastal':
        drawCoastal(scene, config, terrainTextured);
        break;
      case 'buildings':
        drawBuildings(scene, config, statics);
        break;
      case 'street-furniture':
        drawDecorations(scene, config, lamps, statics);
        break;
      case 'interaction-points':
        drawInteractionPoints(scene, config, labels);
        break;
    }
  }
  return { labels, lamps, statics };
}

export const TILE_SCALE = 2;
export const TILE_SIZE_PX = 16;
export const TERRAIN_CELL_PX = TILE_SIZE_PX * TILE_SCALE;

export interface TerrainStamp {
  readonly column: number;
  readonly row: number;
  readonly material: TerrainMaterial;
  readonly frame: string;
  /** Material inferior que rellena la celda bajo una máscara recortada. */
  readonly underlayFrame?: string;
}

/** Material de menor prioridad entre los vecinos que la máscara deja ver. */
function underlayFrameFor(
  grid: TerrainGrid,
  column: number,
  row: number,
  material: TerrainMaterial,
): string | null {
  const ownPriority = TERRAIN_PRIORITY[material];
  let chosen: TerrainMaterial | null = null;
  let chosenPriority = -1;
  for (const [deltaColumn, deltaRow] of [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ] as const) {
    const neighbour = terrainAt(grid, column + deltaColumn, row + deltaRow);
    if (neighbour === null || neighbour === material) continue;
    const priority = TERRAIN_PRIORITY[neighbour];
    if (priority < ownPriority && priority > chosenPriority) {
      chosen = neighbour;
      chosenPriority = priority;
    }
  }
  if (chosen === null) return null;
  return `${chosen}:center:${terrainCenterVariant(column, row, chosen)}`;
}

export interface TerrainStampPlan {
  readonly grid: ReturnType<typeof buildTerrainGrid>;
  readonly stamps: readonly TerrainStamp[];
}

/** Plan puro de estampado del terreno: una entrada por celda, en orden estable. */
export function planTerrainStamps(
  config: TerritorySceneConfig,
  width: number,
  height: number,
): TerrainStampPlan {
  const grid = buildTerrainGrid(config, {
    cellPx: TERRAIN_CELL_PX,
    widthPx: width,
    heightPx: height,
  });
  const stamps: TerrainStamp[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let column = 0; column < grid.columns; column += 1) {
      const material = terrainAt(grid, column, row) ?? 'grass';
      const frame = terrainFrameAt(grid, column, row);
      const underlayFrame = frame.includes(':mask:')
        ? underlayFrameFor(grid, column, row, material)
        : null;
      stamps.push({
        column,
        row,
        material,
        frame,
        ...(underlayFrame !== null ? { underlayFrame } : {}),
      });
    }
  }
  return { grid, stamps };
}

export interface BuildingPlacement {
  readonly building: BuildingSpec;
  readonly archetype: BuildingSpec['archetype'];
  /** Frame real del atlas de prefabs: arquetipo o variante modular de vivienda. */
  readonly prefabId: string;
  readonly rect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly depth: number;
}

/** Rectángulo y profundidad de cada edificio; el más al sur se dibuja encima. */
export function planBuildingPlacements(config: TerritorySceneConfig): readonly BuildingPlacement[] {
  const px = (value: number): number => value * config.pixelsPerUnit;
  return config.buildings.map((building) => {
    const rect = {
      x: px(building.x),
      y: px(building.y),
      width: px(building.width),
      height: px(building.height),
    };
    return {
      building,
      archetype: building.archetype,
      prefabId: buildingPrefabId(building),
      rect,
      depth: footDepth(rect.y + rect.height),
    };
  });
}

/**
 * Pinta el terreno completo en una única RenderTexture por escena.
 * Cada celda usa una variante de centro o una máscara de transición según sus
 * vecinos. Las celdas se estampan por prioridad ascendente para que un borde
 * recortado revele siempre el material correcto y no queden huecos.
 */
function renderTerrainTexture(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  width: number,
  height: number,
): boolean {
  const key = GAME_ASSETS.terrain.key;
  if (!ensureAtlasFrames(scene, key)) return false;
  const { stamps } = planTerrainStamps(config, width, height);
  const texture = scene.textures.get(key);
  const stampsByMaterial = new Map<TerrainMaterial, TerrainStamp[]>();
  for (const stamp of stamps) {
    if (!texture.has(stamp.frame)) return false;
    if (stamp.underlayFrame !== undefined && !texture.has(stamp.underlayFrame)) return false;
    const list = stampsByMaterial.get(stamp.material);
    if (list === undefined) stampsByMaterial.set(stamp.material, [stamp]);
    else list.push(stamp);
  }
  const renderTexture = scene.add
    .renderTexture(0, 0, width, height)
    .setOrigin(0, 0)
    .setDepth(DEPTH.ground);
  for (const material of TERRAIN_DRAW_ORDER) {
    const list = stampsByMaterial.get(material);
    if (list === undefined) continue;
    for (const stamp of list) {
      if (stamp.underlayFrame !== undefined) {
        renderTexture.stamp(
          key,
          stamp.underlayFrame,
          stamp.column * TERRAIN_CELL_PX,
          stamp.row * TERRAIN_CELL_PX,
          { originX: 0, originY: 0, scale: TILE_SCALE },
        );
      }
      renderTexture.stamp(
        key,
        stamp.frame,
        stamp.column * TERRAIN_CELL_PX,
        stamp.row * TERRAIN_CELL_PX,
        { originX: 0, originY: 0, scale: TILE_SCALE },
      );
    }
  }
  return true;
}

function drawGround(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  width: number,
  height: number,
): boolean {
  const px = (value: number): number => value * config.pixelsPerUnit;
  const textured = renderTerrainTexture(scene, config, width, height);
  const g = scene.add.graphics().setDepth(textured ? DEPTH.ground + 0.05 : DEPTH.ground);
  if (!textured) {
    g.fillStyle(GROUND, 1).fillRect(0, 0, width, height);
    for (let y = 0; y < height; y += 24) {
      g.fillStyle(GROUND_LINE, 0.18).fillRect(0, y, width, 1);
    }
    if (config.ground.dirtEdge === true) {
      g.fillStyle(DIRT, 1).fillRect(0, 0, width, 10);
    }
  }
  for (const building of config.buildings) {
    g.fillStyle(SIDEWALK, textured ? 0.22 : 0.5).fillRoundedRect(
      px(building.x) - BUILDING_VISUAL_PAD_PX.left,
      px(building.y) - BUILDING_VISUAL_PAD_PX.left,
      px(building.width) + BUILDING_VISUAL_PAD_PX.left + BUILDING_VISUAL_PAD_PX.right,
      px(building.height) + BUILDING_VISUAL_PAD_PX.left + BUILDING_VISUAL_PAD_PX.right,
      3,
    );
  }
  return textured;
}

function drawRoads(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  width: number,
  height: number,
  terrainTextured: boolean,
): void {
  // Con textura, calles y aceras se resuelven en la cuadrícula de autotiling.
  if (terrainTextured) return;
  const px = (value: number): number => value * config.pixelsPerUnit;
  const g = scene.add.graphics().setDepth(DEPTH.roads);
  for (const road of config.roads) {
    const at = px(road.at);
    const size = px(road.width);
    const sidewalk = px(road.sidewalk);
    if (road.orientation === 'horizontal') {
      if (sidewalk > 0) g.fillStyle(CURB, 0.95).fillRect(0, at - sidewalk, width, sidewalk);
      g.fillStyle(ROAD_BASE, 1).fillRect(0, at, width, size);
      g.fillStyle(ROAD, 1).fillRect(0, at + size * 0.38, width, 2);
      g.lineStyle(1, 0xf0c674, 0.55);
      for (let x = 8; x < width; x += 34) {
        g.lineBetween(x, at + size / 2, x + 16, at + size / 2);
      }
      if (sidewalk > 0) {
        g.fillStyle(CURB, 0.95).fillRect(0, at + size, width, sidewalk);
        g.fillStyle(0xe7d7b8, 0.8);
        for (let x = 12; x < width; x += 62) {
          g.fillRect(x, at + size + sidewalk - 3, 8, 3);
        }
      }
    } else {
      if (sidewalk > 0) g.fillStyle(CURB, 0.95).fillRect(at - sidewalk, 0, sidewalk, height);
      g.fillStyle(ROAD_BASE, 1).fillRect(at, 0, size, height);
      g.fillStyle(ROAD, 1).fillRect(at + size * 0.48, 0, 2, height);
      g.lineStyle(1, 0xf0c674, 0.55);
      for (let y = 8; y < height; y += 34) {
        g.lineBetween(at + size / 2, y, at + size / 2, y + 16);
      }
      if (sidewalk > 0) {
        g.fillStyle(CURB, 0.95).fillRect(at + size, 0, sidewalk, height);
        g.fillStyle(0xe7d7b8, 0.8);
        for (let y = 12; y < height; y += 62) {
          g.fillRect(at + size + sidewalk - 8, y, 3, 8);
        }
      }
    }
  }
}

function drawParks(scene: Phaser.Scene, config: TerritorySceneConfig): void {
  if (config.parks.length === 0) return;
  const key = GAME_ASSETS.buildings.key;
  const ready = ensureAtlasFrames(scene, key);
  const parkFrame = ready ? frameIndexFor(readAtlas(scene, key), 'parque') : null;
  const g = scene.add.graphics().setDepth(DEPTH.parks);
  for (const park of config.parks) {
    const x = park.x * config.pixelsPerUnit;
    const y = park.y * config.pixelsPerUnit;
    const rect = {
      x: x + PARK_FOOTPRINT_PX.offsetX,
      y: y + PARK_FOOTPRINT_PX.offsetY,
      width: PARK_FOOTPRINT_PX.width,
      height: PARK_FOOTPRINT_PX.height,
    };
    if (ready && parkFrame !== null && scene.textures.get(key).has(String(parkFrame))) {
      scene.add
        .image(rect.x, rect.y, key, String(parkFrame))
        .setOrigin(0, 0)
        .setDisplaySize(rect.width, rect.height)
        .setDepth(DEPTH.parks);
    } else {
      drawParkPrefab(g, rect);
    }
  }
}

function drawCoastal(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  terrainTextured: boolean,
): void {
  if (config.coastal.length === 0) return;
  const g = scene.add.graphics().setDepth(DEPTH.coastal);
  for (const feature of config.coastal) {
    // Mar y playa ya están en la cuadrícula de autotiling; el muelle sigue
    // siendo geométrico porque no tiene frame en el atlas.
    if (terrainTextured && feature.kind !== 'jetty') continue;
    drawCoastalFeature(g, feature, config.pixelsPerUnit);
  }
}

function drawCoastalFeature(
  g: Phaser.GameObjects.Graphics,
  feature: CoastalFeature,
  pixelsPerUnit: number,
): void {
  const x = feature.x * pixelsPerUnit;
  const y = feature.y * pixelsPerUnit;
  if (feature.kind === 'sea') {
    g.fillStyle(SEA, 1).fillRect(
      x,
      y,
      feature.width * pixelsPerUnit,
      feature.height * pixelsPerUnit,
    );
    g.fillStyle(FOAM, 0.55).fillRect(x, y, feature.width * pixelsPerUnit, 2);
    return;
  }
  if (feature.kind === 'beach') {
    g.fillStyle(SAND, 1).fillRect(
      x,
      y,
      feature.width * pixelsPerUnit,
      feature.height * pixelsPerUnit,
    );
    g.fillStyle(FOAM, 0.5).fillRect(x, y, feature.width * pixelsPerUnit, 2);
    return;
  }
  g.fillStyle(0x6d4d32, 1).fillRect(x, y, feature.length * pixelsPerUnit, JETTY_HEIGHT_PX - 2);
  g.fillStyle(0x8f6b4f, 1).fillRect(x, y + JETTY_HEIGHT_PX - 2, feature.length * pixelsPerUnit, 2);
}

function drawBuildings(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  statics: { key: string; object: RegionObject }[],
): void {
  const key = GAME_ASSETS.buildings.key;
  const ready = ensureAtlasFrames(scene, key);
  const atlas = readAtlas(scene, key);
  const texture = ready ? scene.textures.get(key) : null;
  for (const placement of planBuildingPlacements(config)) {
    const { building, rect, depth, prefabId } = placement;
    const frame = frameIndexFor(atlas, prefabId) ?? frameIndexFor(atlas, placement.archetype);
    if (texture !== null && frame !== null && texture.has(String(frame))) {
      const image = scene.add
        .image(rect.x, rect.y, key, String(frame))
        .setOrigin(0, 0)
        .setDisplaySize(rect.width, rect.height)
        .setDepth(depth);
      statics.push({ key: regionKeyFor(rect.x, rect.y + rect.height), object: image });
    } else {
      const g = scene.add.graphics().setDepth(depth);
      drawPrefab(g, building.archetype, rect);
      statics.push({ key: regionKeyFor(rect.x, rect.y + rect.height), object: g });
    }
  }
}

export interface DecorationPlacement {
  readonly decoration: Decoration;
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  /** Capa de profundidad de la sombra suave (debajo del sprite). */
  readonly shadowDepth: number;
  readonly plan: DecorationSpritePlan;
}

/**
 * Plan puro de colocación de props y vehículos: posición, profundidad,
 * orientación según la calle real y plan de sprite con fallback. Lo usan el
 * renderizador y las pruebas sin Phaser.
 */
export function planDecorationPlacements(
  config: TerritorySceneConfig,
  lookup: DecorationSpriteLookup,
): readonly DecorationPlacement[] {
  return config.decorations.map((decoration) => {
    const x = decoration.x * config.pixelsPerUnit;
    const y = decoration.y * config.pixelsPerUnit;
    const orientation = vehicleOrientationForPoint(config.roads, config.pixelsPerUnit, x, y);
    const plan = decorationSpritePlan(decoration, lookup, orientation);
    const footprint = DECORATION_FOOTPRINTS_PX[decoration.kind];
    return {
      decoration,
      x,
      y,
      depth:
        plan.kind === 'fallback'
          ? footDepth(y + (footprint?.offsetY ?? 0) + (footprint?.height ?? 0))
          : footDepth(y),
      shadowDepth: footDepth(y) - 0.02,
      plan,
    };
  });
}

function drawDecorations(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  lamps: { x: number; y: number }[],
  statics: { key: string; object: RegionObject }[],
): void {
  const propKey = GAME_ASSETS.props.key;
  const propsReady = ensureAtlasFrames(scene, propKey);
  const propsAtlas = readAtlas(scene, propKey);
  const propTexture = propsReady ? scene.textures.get(propKey) : null;
  const vehicleKey = GAME_ASSETS.vehicles.key;
  const vehiclesReady = ensureAtlasFrames(scene, vehicleKey);
  const vehiclesAtlas = readAtlas(scene, vehicleKey);
  const vehicleTexture = vehiclesReady ? scene.textures.get(vehicleKey) : null;
  const effectsKey = GAME_ASSETS.effects.key;
  const effectsReady = ensureAtlasFrames(scene, effectsKey);
  const effectsAtlas = readAtlas(scene, effectsKey);
  const shadowFrame = effectsReady ? frameIndexFor(effectsAtlas, 'soft-shadow') : null;
  const lookup: DecorationSpriteLookup = {
    propsAvailable: propsReady,
    propFrame: (id: string) => {
      const frame = frameIndexFor(propsAtlas, id);
      if (frame === null || propTexture === null || !propTexture.has(String(frame))) return null;
      return String(frame);
    },
    vehiclesAvailable: vehiclesReady,
    vehicleRow: (id: string) => atlasRowFor(vehiclesAtlas, id),
    vehicleHasFrame: (frame: string) => vehicleTexture !== null && vehicleTexture.has(frame),
  };
  for (const placement of planDecorationPlacements(config, lookup)) {
    const { decoration, x, y, depth, plan } = placement;
    if (plan.kind === 'prop') {
      const image = scene.add
        .image(x, y, propKey, plan.frame)
        .setOrigin(0.5, plan.placement.pivotY)
        .setScale(TILE_SCALE)
        .setDepth(depth);
      statics.push({ key: regionKeyFor(x, y), object: image });
      // Posición de la bombilla, no del poste: la capa nocturna enciende aquí.
      if (decoration.kind === 'lamp') lamps.push({ x: x + 1, y });
      continue;
    }
    if (plan.kind === 'vehicle') {
      if (shadowFrame !== null && effectsReady) {
        const shadow = scene.add
          .image(x + 1, y + 1, effectsKey, String(shadowFrame))
          .setOrigin(0.5, 0.5)
          .setDisplaySize(34, 12)
          .setDepth(placement.shadowDepth);
        statics.push({ key: regionKeyFor(x, y), object: shadow });
      }
      const vehicle = scene.add
        .image(x, y, vehicleKey, plan.frame)
        .setOrigin(0.5, 28 / 32)
        .setScale(TILE_SCALE)
        .setDepth(depth);
      statics.push({ key: regionKeyFor(x, y), object: vehicle });
      continue;
    }
    const g = scene.add.graphics().setDepth(depth);
    drawDecoration(g, decoration, x, y);
    statics.push({ key: regionKeyFor(x, y), object: g });
  }
}

function drawDecoration(
  g: Phaser.GameObjects.Graphics,
  decoration: Decoration,
  x: number,
  y: number,
): void {
  switch (decoration.kind) {
    case 'palm': {
      const palm = DECORATION_FOOTPRINTS_PX.palm;
      const height = palm.height - 4;
      g.fillStyle(0x7a5230, 1).fillRect(x, y - height, 2, height);
      g.fillStyle(0x3f7d3b, 1);
      for (let i = 0; i < 5; i += 1) {
        const angle = (Math.PI * 2 * i) / 5 + decoration.variant * 0.4;
        g.fillTriangle(
          x + 1,
          y - height,
          x + 1 + Math.cos(angle) * 9,
          y - height + Math.sin(angle) * 4,
          x + 1 + Math.cos(angle + 0.45) * 7,
          y - height + Math.sin(angle + 0.45) * 4 + 3,
        );
      }
      g.fillStyle(0x5a8f4d, 1).fillCircle(x + 1, y - height, 3);
      break;
    }
    case 'lamp': {
      g.fillStyle(0x2c2924, 1).fillRect(x, y, 2, 14);
      g.fillStyle(0xf2c14e, 0.9).fillCircle(x + 1, y, 4);
      g.fillStyle(0xf2c14e, 0.15).fillCircle(x + 1, y, 11);
      break;
    }
    case 'car': {
      const car = DECORATION_FOOTPRINTS_PX.car;
      g.fillStyle(0x1a1410, 0.35).fillEllipse(x + 11, y + 7, car.width, 5);
      g.fillStyle(decoration.color, 1).fillRoundedRect(x, y, car.width - 2, 6, 2);
      g.fillStyle(0x9bc7cd, 1)
        .fillRect(x + 5, y + 1, 5, 3)
        .fillRect(x + 13, y + 1, 5, 3);
      g.fillStyle(0x1f2933, 1)
        .fillCircle(x + 5, y + 7, 2)
        .fillCircle(x + 17, y + 7, 2);
      break;
    }
    case 'clothesline': {
      const line = DECORATION_FOOTPRINTS_PX.clothesline;
      g.lineStyle(1, 0xb9a88f, 0.8);
      g.lineBetween(x, y, x + line.width, y + 6);
      const clothes = [0xe06b4f, 0x4f9ad6, 0xd9b44a, 0x7cb342];
      clothes.forEach((color, index) => {
        g.fillStyle(color, 0.9).fillRect(x + 8 + index * 22, y + 2, 10, 8);
      });
      break;
    }
    case 'crates': {
      const crates = DECORATION_FOOTPRINTS_PX.crates;
      const step = (crates.width - 2) / 5;
      for (let i = 0; i < 5; i += 1) {
        g.fillStyle(0x9b5d3e, 1).fillRect(x + i * step, y, 4, 5);
        g.fillStyle(0x6f9a57, 1).fillCircle(x + 2 + i * step, y - 2, 3);
      }
      break;
    }
    case 'cart': {
      const cart = DECORATION_FOOTPRINTS_PX.cart;
      g.fillStyle(0x7b4b2d, 1).fillRect(x, y, cart.width - 2, 8);
      g.fillStyle(0xf5e6c8, 1).fillRect(x, y - 4, cart.width - 2, 3);
      g.fillStyle(0x2c2924, 1)
        .fillCircle(x + 2, y + 9, 2)
        .fillCircle(x + 16, y + 9, 2);
      g.fillStyle(0xb4473f, 1).fillRect(x + 4, y - 2, 3, 2);
      break;
    }
    case 'domino': {
      const domino = DECORATION_FOOTPRINTS_PX.domino;
      g.fillStyle(0x6d4d32, 1).fillRect(x, y, domino.width - 3, 6);
      g.fillStyle(0x2c2924, 1)
        .fillRect(x + 3, y + 6, 2, 4)
        .fillRect(x + 10, y + 6, 2, 4);
      g.fillStyle(0xe7d7b8, 1).fillCircle(x + 7, y, 1);
      break;
    }
    default: {
      // Emergencia geométrica común para props sin textura: un objeto discreto
      // con sombra y altura según la huella declarada, nunca un hueco vacío.
      const footprint = DECORATION_FOOTPRINTS_PX[decoration.kind];
      const width = Math.max(6, Math.min(20, footprint?.width ?? 12));
      const height = Math.max(6, Math.min(26, footprint?.height ?? 14));
      g.fillStyle(0x1a1410, 0.28).fillEllipse(x, y, width, 4);
      g.fillStyle(0x8a6a4a, 1).fillRect(x - width / 2, y - height, width, height);
      g.fillStyle(0xc9a06a, 0.7).fillRect(x - width / 2, y - height, width, 2);
      break;
    }
  }
}

function drawInteractionPoints(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  labels: Phaser.GameObjects.Text[],
): void {
  const sceneWidthPx = config.size.width * config.pixelsPerUnit;
  for (const point of config.interactionPoints) {
    const x = point.x * config.pixelsPerUnit;
    const y = point.y * config.pixelsPerUnit;
    // La etiqueta usa la misma caja calculada por el validador. Si no cabe a la
    // derecha, se desplaza: el recorte es explícito y no depende de Phaser.
    const label = interactionLabelBox(point, config.pixelsPerUnit, sceneWidthPx);
    scene.add
      .circle(x, y, INTERACTION_MARKER_PX.radius, 0x38bdf8, 0.9)
      .setStrokeStyle(INTERACTION_MARKER_PX.stroke, 0xfff1d2)
      .setDepth(DEPTH['interaction-points']);
    labels.push(
      scene.add
        .text(label.x, label.y, point.label, {
          fontFamily: 'monospace',
          fontSize: '15px',
          color: '#fff1d2',
          backgroundColor: '#1b1209cc',
          padding: { x: 3, y: 1 },
        })
        .setDepth(DEPTH['interaction-points'] + 1),
    );
  }
}
