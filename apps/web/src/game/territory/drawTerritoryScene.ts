/**
 * Renderizador de una escena territorial a partir de su configuración.
 *
 * Phaser solo dibuja lo que dice el config. No hay coordenadas provinciales ni
 * nombres de archivo dispersos: los edificios se pintan con el prefab de su
 * arquetipo (VIS-001) y las capas siguen la plantilla.
 */
import { footDepth } from '../presentation';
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
  for (const layer of template.layers) {
    switch (layer) {
      case 'ground':
        drawGround(scene, config, width, height);
        break;
      case 'roads':
        drawRoads(scene, config, width, height);
        break;
      case 'parks':
        drawParks(scene, config);
        break;
      case 'coastal':
        drawCoastal(scene, config);
        break;
      case 'buildings':
        drawBuildings(scene, config);
        break;
      case 'street-furniture':
        drawDecorations(scene, config);
        break;
      case 'interaction-points':
        drawInteractionPoints(scene, config, labels);
        break;
    }
  }
  return labels;
}

const TILE_SCALE = 2;

function tileSprite(
  scene: Phaser.Scene,
  key: string,
  frame: string,
  x: number,
  y: number,
  width: number,
  height: number,
  depth: number,
): Phaser.GameObjects.TileSprite | null {
  if (!ensureAtlasFrames(scene, key)) return null;
  if (!scene.textures.get(key).has(frame)) return null;
  return scene.add
    .tileSprite(x, y, width / TILE_SCALE, height / TILE_SCALE, key, frame)
    .setOrigin(0, 0)
    .setScale(TILE_SCALE)
    .setDepth(depth);
}

function drawGround(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  width: number,
  height: number,
): void {
  const px = (value: number): number => value * config.pixelsPerUnit;
  const terrainKey = GAME_ASSETS.terrain.key;
  const textured = tileSprite(
    scene,
    terrainKey,
    'grass:center:0',
    0,
    0,
    width,
    height,
    DEPTH.ground,
  );
  const g = scene.add.graphics().setDepth(textured ? DEPTH.ground + 0.05 : DEPTH.ground);
  if (textured === null) {
    g.fillStyle(GROUND, 1).fillRect(0, 0, width, height);
    for (let y = 0; y < height; y += 24) {
      g.fillStyle(GROUND_LINE, 0.18).fillRect(0, y, width, 1);
    }
  }
  if (config.ground.dirtEdge === true) {
    // Borde de tierra, no una playa: el conjunto INLAND no tiene litoral.
    if (
      textured !== null &&
      tileSprite(scene, terrainKey, 'dirt:center:0', 0, 0, width, 10, DEPTH.ground + 0.02) !== null
    ) {
      // Textura de tierra en la franja superior.
    } else {
      g.fillStyle(DIRT, 1).fillRect(0, 0, width, 10);
    }
  }
  for (const building of config.buildings) {
    g.fillStyle(SIDEWALK, textured === null ? 0.5 : 0.22).fillRoundedRect(
      px(building.x) - BUILDING_VISUAL_PAD_PX.left,
      px(building.y) - BUILDING_VISUAL_PAD_PX.left,
      px(building.width) + BUILDING_VISUAL_PAD_PX.left + BUILDING_VISUAL_PAD_PX.right,
      px(building.height) + BUILDING_VISUAL_PAD_PX.left + BUILDING_VISUAL_PAD_PX.right,
      3,
    );
  }
}

function drawRoads(
  scene: Phaser.Scene,
  config: TerritorySceneConfig,
  width: number,
  height: number,
): void {
  const px = (value: number): number => value * config.pixelsPerUnit;
  const terrainKey = GAME_ASSETS.terrain.key;
  const textured = ensureAtlasFrames(scene, terrainKey);
  const g = scene.add.graphics().setDepth(textured ? DEPTH.roads - 0.05 : DEPTH.roads);
  for (const road of config.roads) {
    const at = px(road.at);
    const size = px(road.width);
    const sidewalk = px(road.sidewalk);
    if (road.orientation === 'horizontal') {
      if (textured) {
        if (sidewalk > 0)
          tileSprite(
            scene,
            terrainKey,
            'sidewalk:center:0',
            0,
            at - sidewalk,
            width,
            sidewalk,
            DEPTH.roads,
          );
        tileSprite(scene, terrainKey, 'asphalt:center:0', 0, at, width, size, DEPTH.roads + 0.02);
        if (sidewalk > 0)
          tileSprite(
            scene,
            terrainKey,
            'sidewalk:center:1',
            0,
            at + size,
            width,
            sidewalk,
            DEPTH.roads + 0.01,
          );
        continue;
      }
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
      if (textured) {
        if (sidewalk > 0)
          tileSprite(
            scene,
            terrainKey,
            'sidewalk:center:2',
            at - sidewalk,
            0,
            sidewalk,
            height,
            DEPTH.roads,
          );
        tileSprite(scene, terrainKey, 'asphalt:center:1', at, 0, size, height, DEPTH.roads + 0.02);
        if (sidewalk > 0)
          tileSprite(
            scene,
            terrainKey,
            'sidewalk:center:3',
            at + size,
            0,
            sidewalk,
            height,
            DEPTH.roads + 0.01,
          );
        continue;
      }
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

function drawCoastal(scene: Phaser.Scene, config: TerritorySceneConfig): void {
  if (config.coastal.length === 0) return;
  const terrainKey = GAME_ASSETS.terrain.key;
  const textured = ensureAtlasFrames(scene, terrainKey);
  const g = scene.add.graphics().setDepth(DEPTH.coastal);
  for (const feature of config.coastal) {
    if (textured && feature.kind === 'sea') {
      tileSprite(
        scene,
        terrainKey,
        'water:center:0',
        feature.x * config.pixelsPerUnit,
        feature.y * config.pixelsPerUnit,
        feature.width * config.pixelsPerUnit,
        feature.height * config.pixelsPerUnit,
        DEPTH.coastal,
      );
      continue;
    }
    if (textured && feature.kind === 'beach') {
      tileSprite(
        scene,
        terrainKey,
        'sand:center:0',
        feature.x * config.pixelsPerUnit,
        feature.y * config.pixelsPerUnit,
        feature.width * config.pixelsPerUnit,
        feature.height * config.pixelsPerUnit,
        DEPTH.coastal,
      );
      continue;
    }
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

function drawBuildings(scene: Phaser.Scene, config: TerritorySceneConfig): void {
  const key = GAME_ASSETS.buildings.key;
  const ready = ensureAtlasFrames(scene, key);
  const atlas = readAtlas(scene, key);
  const texture = ready ? scene.textures.get(key) : null;
  config.buildings.forEach((building: BuildingSpec) => {
    const rect = {
      x: building.x * config.pixelsPerUnit,
      y: building.y * config.pixelsPerUnit,
      width: building.width * config.pixelsPerUnit,
      height: building.height * config.pixelsPerUnit,
    };
    const depth = footDepth(rect.y + rect.height);
    const frame = frameIndexFor(atlas, building.archetype);
    if (texture !== null && frame !== null && texture.has(String(frame))) {
      scene.add
        .image(rect.x, rect.y, key, String(frame))
        .setOrigin(0, 0)
        .setDisplaySize(rect.width, rect.height)
        .setDepth(depth);
    } else {
      const g = scene.add.graphics().setDepth(depth);
      drawPrefab(g, building.archetype, rect);
    }
  });
}

function drawDecorations(scene: Phaser.Scene, config: TerritorySceneConfig): void {
  const propKey = GAME_ASSETS.props.key;
  const propsReady = ensureAtlasFrames(scene, propKey);
  const propsAtlas = readAtlas(scene, propKey);
  const levelsKey = GAME_ASSETS.vehicles.key;
  const vehiclesReady = ensureAtlasFrames(scene, levelsKey);
  const vehiclesAtlas = readAtlas(scene, levelsKey);
  for (const decoration of config.decorations) {
    const x = decoration.x * config.pixelsPerUnit;
    const y = decoration.y * config.pixelsPerUnit;
    if (propsReady && drawDecorationSprite(scene, decoration, x, y, propKey, propsAtlas)) {
      continue;
    }
    if (vehiclesReady && drawVehicleSprite(scene, decoration, x, y, levelsKey, vehiclesAtlas)) {
      continue;
    }
    const footprint = DECORATION_FOOTPRINTS_PX[decoration.kind];
    const g = scene.add.graphics().setDepth(footDepth(y + footprint.offsetY + footprint.height));
    drawDecoration(g, decoration, x, y);
  }
}

const PROP_BY_DECORATION: Readonly<Record<string, string>> = Object.freeze({
  palm: 'palm-large',
  lamp: 'street-lamp',
  clothesline: 'laundry-line',
  crates: 'crate',
  cart: 'market-stall',
  domino: 'domino-table',
});

function drawDecorationSprite(
  scene: Phaser.Scene,
  decoration: Decoration,
  x: number,
  y: number,
  key: string,
  atlas: ReturnType<typeof readAtlas>,
): boolean {
  if (decoration.kind === 'car' || decoration.kind === 'lamp') return false;
  let id = PROP_BY_DECORATION[decoration.kind];
  if (decoration.kind === 'palm' && decoration.variant % 3 === 0) id = 'palm-small';
  if (id === undefined) return false;
  const frame = frameIndexFor(atlas, id);
  if (frame === null || !scene.textures.get(key).has(String(frame))) return false;
  scene.add
    .image(x, y, key, String(frame))
    .setOrigin(0.5, 46 / 48)
    .setScale(TILE_SCALE)
    .setDepth(footDepth(y));
  return true;
}

function drawVehicleSprite(
  scene: Phaser.Scene,
  decoration: Decoration,
  x: number,
  y: number,
  key: string,
  atlas: ReturnType<typeof readAtlas>,
): boolean {
  if (decoration.kind !== 'car') return false;
  const row = atlasRowFor(atlas, 'almendron');
  if (row === null) return false;
  const column = decoration.color % 2 === 0 ? 1 : 3;
  const frame = `${row}:${column}`;
  if (!scene.textures.get(key).has(frame)) return false;
  scene.add
    .image(x, y, key, frame)
    .setOrigin(0.5, 28 / 32)
    .setScale(TILE_SCALE)
    .setDepth(footDepth(y));
  return true;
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
