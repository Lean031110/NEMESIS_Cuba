import type Phaser from 'phaser';
import { composeAvatar, type AvatarSprite, type CharacterAppearance } from '@nemesis/domain';
import { GAME_ASSETS } from './assets';
import type { MovementDirection } from './movementClient';
import { actorFrameColumn, actorVisualState } from './actorState';
import { footDepth, poseFrame } from './presentation';
import { ensureAtlasFrames, readAtlas } from './textureAtlas';

const WIDTH = 20;
const HEIGHT = 32;
const CITIZEN_WIDTH = 16;
const CITIZEN_HEIGHT = 24;
const CITIZEN_COLUMNS = 29;
const CITIZEN_SCALE = 2;

/** Arte de emergencia del piloto TEST_ONLY si el atlas no está disponible. */
function fallbackActorAtlas(scene: Phaser.Scene, shirt: number): string {
  const key = 'pilot:actor:' + shirt;
  if (scene.textures.exists(key)) return key;
  const atlas = scene.textures.createCanvas(key, WIDTH * 3, HEIGHT * 4);
  if (!atlas) throw new Error('No se pudo crear la textura del personaje');
  const ctx = atlas.getContext();
  const directions = ['south', 'north', 'east', 'west'] as const;
  directions.forEach((direction, row) => {
    for (let frame = 0; frame < 3; frame++) {
      const x = frame * WIDTH,
        y = row * HEIGHT;
      atlas.add(direction + '-' + frame, 0, x, y, WIDTH, HEIGHT);
      ctx.save();
      ctx.translate(x, y);
      if (direction === 'west') {
        ctx.translate(WIDTH, 0);
        ctx.scale(-1, 1);
      }
      const side = direction === 'east' || direction === 'west';
      const stride = [0, 2, -2][frame] ?? 0;
      const ink = '#2f2119',
        skin = '#d6a477',
        jeans = '#2f3b4a';
      const cloth = '#' + shirt.toString(16).padStart(6, '0');
      function rect(color: string, left: number, top: number, w: number, h: number) {
        ctx.fillStyle = color;
        ctx.fillRect(left, top, w, h);
      }
      for (const sign of [-1, 1]) {
        const leg = 8 + sign * (side ? stride : 3);
        const lift = sign * stride > 0 ? 2 : 0;
        rect(jeans, leg, 21, 4, 10 - lift);
        rect(ink, leg, 29 - lift, 5, 3);
        const arm = 8 + sign * (side ? -stride : 6);
        rect(skin, arm, 15, 4, 8 - lift);
        rect(cloth, arm, 13, 4, 5);
      }
      rect(cloth, 5, 12, 10, 11);
      rect(skin, 8, 10, 4, 4);
      rect(skin, 5, 3, 11, 8);
      rect(ink, 4, 1, 11, 5);
      rect(ink, 6, 0, 7, 2);
      rect(ink, 4, 4, side ? 5 : 2, 4);
      if (direction === 'north') rect(ink, 5, 5, 11, 5);
      else {
        rect(ink, 13, 6, 2, 2);
        if (!side) rect(ink, 7, 6, 2, 2);
      }
      ctx.restore();
    }
  });
  atlas.refresh();
  return key;
}

/* ------------------------------------------------------------------ *
 * Composición de frames de jugador desde el catálogo real de apariencia.
 * Mantiene la misma cuadrícula 16×24 y la misma distribución de columnas
 * que el atlas de ciudadanos producido.
 * ------------------------------------------------------------------ */

type Grid = string[][];

function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => row.slice());
}

function blankGrid(): Grid {
  return Array.from({ length: CITIZEN_HEIGHT }, () =>
    Array.from({ length: CITIZEN_WIDTH }, () => '.'),
  );
}

function setCell(grid: Grid, x: number, y: number, value: string): void {
  const row = grid[y];
  if (row === undefined || x < 0 || x >= CITIZEN_WIDTH) return;
  row[x] = value;
}

function fromSprite(sprite: AvatarSprite): Grid {
  return sprite.pixels.map((row) => row.slice());
}

function shiftLeg(
  source: Grid,
  columnTest: (x: number) => boolean,
  deltaY: number,
  deltaX: number,
): Grid {
  const result = cloneGrid(source);
  for (let y = 16; y <= 21; y += 1) {
    for (let x = 0; x < CITIZEN_WIDTH; x += 1) {
      if (columnTest(x)) setCell(result, x, y, '.');
    }
  }
  for (let y = 16; y <= 21; y += 1) {
    for (let x = 0; x < CITIZEN_WIDTH; x += 1) {
      if (!columnTest(x)) continue;
      const value = source[y]?.[x];
      if (value === undefined || value === '.') continue;
      setCell(result, x + deltaX, Math.min(21, y + deltaY), value);
    }
  }
  return result;
}

function northGrid(base: Grid): Grid {
  const grid = cloneGrid(base);
  for (let y = 0; y < grid.length; y += 1) {
    for (let x = 0; x < CITIZEN_WIDTH; x += 1) {
      const value = grid[y]?.[x];
      if (value === 'D' || value === 'M') setCell(grid, x, y, 'S');
    }
  }
  for (let y = 2; y <= 7; y += 1) {
    for (let x = 5; x <= 10; x += 1) setCell(grid, x, y, 'H');
  }
  setCell(grid, 5, 6, 'S');
  setCell(grid, 10, 6, 'S');
  return grid;
}

function eastGrid(base: Grid): Grid {
  const grid = cloneGrid(base);
  for (let x = 5; x <= 10; x += 1) {
    if (grid[6]?.[x] === 'D') setCell(grid, x, 6, 'S');
    if (grid[7]?.[x] === 'M') setCell(grid, x, 7, 'S');
  }
  setCell(grid, 9, 6, 'D');
  setCell(grid, 11, 6, 'D');
  setCell(grid, 11, 7, 'M');
  setCell(grid, 13, 4, 'H');
  return grid;
}

function mirrorGrid(grid: Grid): Grid {
  return grid.map((row) => row.slice().reverse());
}

/** Pose de reposo propia de una orientación; distinta del primer frame de caminar. */
function idleGrid(base: Grid, frame: number): Grid {
  const grid = cloneGrid(base);
  if (frame === 0) {
    for (const y of [11, 12, 13]) {
      if (base[y]?.[3] !== '.') setCell(grid, 2, y, 'O');
      if (base[y]?.[12] !== '.') setCell(grid, 13, y, 'O');
    }
  } else {
    for (const y of [10, 11]) {
      if (base[y]?.[3] !== '.') setCell(grid, 2, y, 'S');
      if (base[y]?.[12] !== '.') setCell(grid, 13, y, 'S');
    }
  }
  return grid;
}

function citizenColumns(appearance: CharacterAppearance): {
  readonly frames: readonly Grid[];
  readonly palette: Readonly<Record<string, string>>;
} {
  const sprite = composeAvatar(appearance);
  const base = fromSprite(sprite);
  const frames: Grid[] = Array.from({ length: CITIZEN_COLUMNS }, () => blankGrid());
  frames[0] = idleGrid(base, 0);
  frames[1] = idleGrid(base, 1);
  const north = northGrid(base);
  frames[6] = north;
  frames[7] = shiftLeg(north, (x) => x <= 7, -1, 0);
  frames[8] = shiftLeg(north, (x) => x >= 8, -1, 0);
  frames[9] = shiftLeg(north, (x) => x <= 7, 1, 1);
  const east = eastGrid(base);
  frames[10] = east;
  frames[11] = shiftLeg(east, (x) => x <= 7, -1, 0);
  frames[12] = shiftLeg(east, (x) => x >= 8, -1, 0);
  frames[13] = shiftLeg(east, (x) => x <= 7, 0, 1);
  const west = mirrorGrid(east);
  frames[14] = west;
  frames[15] = shiftLeg(west, (x) => x >= 8, -1, 0);
  frames[16] = shiftLeg(west, (x) => x <= 7, -1, 0);
  frames[17] = shiftLeg(west, (x) => x >= 8, 0, -1);
  frames[2] = base;
  frames[3] = shiftLeg(base, (x) => x <= 7, -1, 0);
  frames[4] = shiftLeg(base, (x) => x >= 8, -1, 0);
  frames[5] = shiftLeg(base, (x) => x <= 7, 0, 1);
  const interact = cloneGrid(base);
  for (let x = 13; x <= 15; x += 1) {
    setCell(interact, x, 11, 'S');
    setCell(interact, x, 12, 'S');
  }
  setCell(interact, 12, 10, 'O');
  setCell(interact, 13, 10, 'O');
  frames[18] = interact;
  const interact2 = cloneGrid(interact);
  setCell(interact2, 14, 13, 'S');
  setCell(interact2, 15, 13, 'S');
  frames[19] = interact2;
  const sit = cloneGrid(base);
  for (let y = 17; y <= 21; y += 1) {
    for (let x = 0; x < CITIZEN_WIDTH; x += 1) setCell(sit, x, y, '.');
  }
  for (let x = 3; x <= 12; x += 1) {
    setCell(sit, x, 17, 'B');
    setCell(sit, x, 18, 'B');
  }
  for (let x = 4; x <= 11; x += 1) setCell(sit, x, 19, 'O');
  for (let x = 3; x <= 6; x += 1) setCell(sit, x, 20, 'B');
  for (let x = 9; x <= 12; x += 1) setCell(sit, x, 20, 'B');
  frames[20] = sit;
  const phone = cloneGrid(base);
  for (let y = 8; y <= 11; y += 1) setCell(phone, 13, y, 'S');
  setCell(phone, 12, 10, 'O');
  setCell(phone, 13, 7, 'D');
  setCell(phone, 14, 7, 'D');
  setCell(phone, 13, 8, 'D');
  frames[21] = phone;
  const phone2 = cloneGrid(phone);
  setCell(phone2, 14, 8, 'D');
  setCell(phone2, 14, 9, 'S');
  frames[22] = phone2;
  const idleNorth = northGrid(base);
  frames[23] = idleGrid(idleNorth, 0);
  frames[24] = idleGrid(idleNorth, 1);
  const idleEast = eastGrid(base);
  frames[25] = idleGrid(idleEast, 0);
  frames[26] = idleGrid(idleEast, 1);
  const idleWest = mirrorGrid(idleEast);
  frames[27] = idleGrid(idleWest, 0);
  frames[28] = idleGrid(idleWest, 1);
  return { frames, palette: sprite.palette };
}

function playerAtlas(scene: Phaser.Scene, appearance: CharacterAppearance): string | null {
  const key =
    'pilot:player:' +
    [
      appearance.skin,
      appearance.hairStyle,
      appearance.hairColor,
      appearance.outfit,
      appearance.accessory,
    ].join('|');
  if (scene.textures.exists(key)) return key;
  const { frames, palette } = citizenColumns(appearance);
  const texture = scene.textures.createCanvas(key, CITIZEN_COLUMNS * CITIZEN_WIDTH, CITIZEN_HEIGHT);
  if (texture === null) return null;
  const ctx = texture.getContext();
  frames.forEach((grid, column) => {
    for (let y = 0; y < grid.length; y += 1) {
      for (let x = 0; x < grid[y]!.length; x += 1) {
        const value = grid[y]![x];
        if (value === undefined || value === '.') continue;
        const color = palette[value];
        if (color === undefined) continue;
        ctx.fillStyle = color;
        ctx.fillRect(column * CITIZEN_WIDTH + x, y, 1, 1);
      }
    }
    texture.add(String(column), 0, column * CITIZEN_WIDTH, 0, CITIZEN_WIDTH, CITIZEN_HEIGHT);
  });
  texture.refresh();
  return key;
}

export interface ActorOptions {
  /** Apariencia del catálogo para el personaje jugador. */
  readonly appearance?: CharacterAppearance;
  /** Variante visual estable para NPC. */
  readonly variantIndex?: number;
}

export function createActor(
  scene: Phaser.Scene,
  x: number,
  y: number,
  shirt: number,
  name: string,
  activity: string,
  options: ActorOptions = {},
) {
  const container = scene.add.container(x, y).setDepth(footDepth(y));
  const shadow = scene.add.ellipse(0, -1, 18, 5, 0x000000, 0.35);
  const citizensKey = GAME_ASSETS.citizens.key;
  const citizensReady =
    options.appearance === undefined &&
    scene.textures.exists(citizensKey) &&
    ensureAtlasFrames(scene, citizensKey);
  const citizensAtlas = citizensReady ? readAtlas(scene, citizensKey) : null;
  const playerKey =
    options.appearance !== undefined && scene.textures !== undefined
      ? playerAtlas(scene, options.appearance)
      : null;

  let body: Phaser.GameObjects.Image;
  let variant: 'citizens' | 'player' | 'fallback';
  let row = 0;

  if (playerKey !== null) {
    variant = 'player';
    body = scene.add
      .image(0, 0, playerKey, '0')
      .setOrigin(0.5, 23 / CITIZEN_HEIGHT)
      .setScale(CITIZEN_SCALE);
  } else if (citizensReady && citizensAtlas !== null) {
    variant = 'citizens';
    const rows = Math.max(1, citizensAtlas.grid.rows);
    row = Math.abs(options.variantIndex ?? shirt) % rows;
    body = scene.add
      .image(0, 0, citizensKey, `${row}:0`)
      .setOrigin(0.5, 23 / CITIZEN_HEIGHT)
      .setScale(CITIZEN_SCALE);
  } else {
    variant = 'fallback';
    body = scene.add.image(0, 0, fallbackActorAtlas(scene, shirt), 'south-0').setOrigin(0.5, 1);
  }

  const labelY = variant === 'fallback' ? -HEIGHT - 2 : -CITIZEN_HEIGHT * CITIZEN_SCALE - 2;
  const style = {
    fontFamily: 'monospace',
    fontSize: '15px',
    color: '#fff1d2',
    backgroundColor: '#1b1209aa',
  };
  const label = scene.add.text(0, labelY, name, style).setOrigin(0.5, 1);
  const detail = scene.add
    .text(0, 3, activity, { ...style, fontSize: '12px', color: '#f7d9a0' })
    .setOrigin(0.5, 0);
  container.add([shadow, body, label, detail]);

  function pose(facing: MovementDirection, walking: boolean, time: number, animate = true) {
    if (variant === 'fallback') {
      const frame = poseFrame(facing, walking, time);
      if (body.frame.name !== frame) body.setFrame(frame);
      return;
    }
    const column = actorFrameColumn({
      state: actorVisualState(walking && animate),
      facing,
      time,
      animate,
    });
    const frame = variant === 'player' ? String(column) : `${row}:${column}`;
    if (body.frame.name !== frame) body.setFrame(frame);
  }

  return { container, label, activity: detail, pose };
}
