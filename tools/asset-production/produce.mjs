#!/usr/bin/env node
/**
 * Productor procedural de assets 2D originales de NÉMESIS CUBA.
 *
 * Genera PNG con alfa, metadatos de atlas/animación, el manifiesto de la
 * galería y las fichas del registro canónico. Es determinista: ejecutarlo dos
 * veces produce los mismos bytes y los mismos hashes.
 *
 * Requisito: `npm run build -w @nemesis/domain` (usa la composición real del
 * catálogo de apariencia para los sprites de ciudadanos).
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { composeAvatar } from '../../packages/domain/dist/avatarSprite.js';
import {
  createCanvas,
  setPixel,
  clearPixel,
  getPixel,
  rect,
  outlineRect,
  hLine,
  vLine,
  ellipse,
  fillPolygon,
  copyCell,
  savePng,
  saveJson,
  toroidalNoise,
} from './lib/pixel.mjs';
import { syncOwnerVisualReview } from '../assets-gallery/owner-approvals.mjs';
import {
  OWNER_RIGHTS_FILE,
  syncOwnerRightsAuthorization,
} from '../assets-gallery/owner-rights-authorizations.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const out = (relative) => resolve(root, relative);

const PRODUCER = 'procedural-png';
const LICENSE = Object.freeze({
  id: 'LicenseRef-Nemesis-Cuba-Assets-1.0',
  version: '1.0',
  commercialUse: true,
  modification: true,
  attribution: false,
  file: 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md',
  scope: 'nemesis-cuba-game-only',
  embeddedDistribution: true,
  standaloneRedistribution: false,
  thirdPartyReuse: false,
  aiTraining: false,
});

const PALETTE = {
  grass: ['#5d8a4a', '#4f7740', '#6f9b57', '#86ad66'],
  dirt: ['#8a6a4a', '#7a5c3f', '#9a7a58', '#6b5038'],
  path: ['#b79870', '#a58660', '#c6a983', '#94775a'],
  sand: ['#ddc79a', '#cfb587', '#ecd9b0', '#c4a878'],
  shore: ['#93b9a6', '#7fa995', '#a7cdb9', '#6f9888'],
  water: ['#2e6f8e', '#265f7d', '#3b86a6', '#58a5c2'],
  cobblestone: ['#8b8478', '#777166', '#a09a8d', '#66615a'],
  asphalt: ['#3a3f45', '#32373c', '#474d54', '#2a2e33'],
  sidewalk: ['#b3a58c', '#a1937b', '#c2b59c', '#8f826c'],
  curb: ['#cfc3aa', '#bcb097', '#ded3ba', '#a79b84'],
  patio: ['#a8805f', '#966f51', '#b98f6c', '#86624a'],
  hydraulic: ['#cf8d74', '#e3d5b8', '#7ba6a0', '#b95f4d'],
  'interior-wood': ['#9a6b42', '#875c38', '#ad7c50', '#75502f'],
  'commercial-tile': ['#c9d1c6', '#b6c0b4', '#dde4da', '#a4b0a4'],
  garden: ['#446b3c', '#385d32', '#557f49', '#7da35f'],
};

const TERRAIN = [
  ['grass', 'Césped tropical'],
  ['dirt', 'Tierra'],
  ['path', 'Camino de tierra'],
  ['sand', 'Arena'],
  ['shore', 'Orilla'],
  ['water', 'Agua'],
  ['cobblestone', 'Adoquín'],
  ['asphalt', 'Calle asfaltada'],
  ['sidewalk', 'Acera'],
  ['curb', 'Bordillo'],
  ['patio', 'Patio'],
  ['hydraulic', 'Baldosa hidráulica'],
  ['interior-wood', 'Piso interior de madera'],
  ['commercial-tile', 'Suelo comercial'],
  ['garden', 'Zona ajardinada'],
];

const TERRAIN_COLUMNS = 20;
const TILE = 16;

/** Familias que buildTerrainGrid pinta hoy en las escenas/configuraciones actuales. */
const TERRAIN_FAMILY_STATUS = Object.freeze({
  grass: 'integrated',
  dirt: 'integrated',
  garden: 'integrated',
  'interior-wood': 'integrated',
  path: 'integrated',
  patio: 'integrated',
  'commercial-tile': 'integrated',
  hydraulic: 'integrated',
  cobblestone: 'integrated',
  sidewalk: 'integrated',
  curb: 'integrated',
  asphalt: 'integrated',
  sand: 'integrated',
  shore: 'integrated',
  water: 'integrated',
});

function terrainTileBase(material, variant) {
  const colors = PALETTE[material];
  const tile = createCanvas(TILE, TILE);
  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      const noise = toroidalNoise(x, y, TILE, variant + material.length * 7);
      let color = colors[0];
      if (
        material === 'cobblestone' ||
        material === 'hydraulic' ||
        material === 'commercial-tile'
      ) {
        const mortar = x === 0 || y === 0 || (material === 'hydraulic' && (x + y) % 8 === 0);
        color = mortar ? colors[1] : ([(x >> 2) & 1 ? colors[0] : colors[2]][0] ?? colors[0]);
        if (material === 'hydraulic' && !mortar) {
          const pattern = (x % 8 < 4 && y % 8 < 4) || (x % 8 >= 4 && y % 8 >= 4);
          color = pattern ? colors[2] : colors[0];
          if (x % 8 === 4 && y % 8 === 4) color = colors[1];
          if ((x % 8 === 2 || x % 8 === 6) && (y % 8 === 2 || y % 8 === 6)) color = colors[3];
        }
      } else if (material === 'asphalt') {
        color = noise > 0.82 ? colors[2] : noise < 0.16 ? colors[3] : colors[0];
      } else if (material === 'water' || material === 'shore') {
        const wave = Math.sin((x + variant * 3) / 2.2) + Math.cos(y / 3.1 + variant);
        color = wave > 0.9 ? colors[2] : wave < -0.9 ? colors[1] : colors[0];
      } else if (material === 'interior-wood') {
        color = y % 5 === 4 ? colors[1] : (y + x + variant) % 7 === 0 ? colors[2] : colors[0];
        if ((x + variant * 5) % 11 === 0) color = colors[3];
      } else if (material === 'garden') {
        color = noise > 0.72 ? colors[2] : noise < 0.2 ? colors[1] : colors[0];
        if (noise > 0.965) color = colors[3];
      } else if (material === 'grass' || material === 'patio') {
        color = noise > 0.78 ? colors[2] : noise < 0.18 ? colors[1] : colors[0];
      } else {
        color = noise > 0.8 ? colors[2] : noise < 0.18 ? colors[1] : colors[0];
      }
      setPixel(tile, x, y, color);
    }
  }
  if (material === 'asphalt') {
    for (let x = 0; x < TILE; x += 8) setPixel(tile, x + 2, 8, '#e0b45c');
  }
  return tile;
}

function terrainMaskTile(material, mask) {
  const tile = terrainTileBase(material, 10 + (mask % 4));
  const north = (mask & 1) !== 0;
  const east = (mask & 2) !== 0;
  const south = (mask & 4) !== 0;
  const west = (mask & 8) !== 0;
  for (let y = 0; y < TILE; y += 1) {
    for (let x = 0; x < TILE; x += 1) {
      const jag = (x + y) % 2;
      let cut = false;
      if (!north && y < 3 - jag) cut = true;
      if (!south && y > TILE - 4 + jag) cut = true;
      if (!west && x < 3 - jag) cut = true;
      if (!east && x > TILE - 4 + jag) cut = true;
      if (!north && !west && x + y < 5) cut = true;
      if (!north && !east && TILE - 1 - x + y < 5) cut = true;
      if (!south && !west && x + (TILE - 1 - y) < 5) cut = true;
      if (!south && !east && TILE - 1 - x + (TILE - 1 - y) < 5) cut = true;
      if (cut) clearPixel(tile, x, y);
      else if (y < 4 && north && (x + y) % 5 === 0) setPixel(tile, x, y, PALETTE[material][2]);
    }
  }
  return tile;
}

function buildTerrain() {
  const width = TERRAIN_COLUMNS * TILE;
  const height = TERRAIN.length * TILE;
  const png = createCanvas(width, height);
  const families = [];
  TERRAIN.forEach(([id, label], row) => {
    for (let variant = 0; variant < 4; variant += 1) {
      const tile = terrainTileBase(id, variant);
      for (let y = 0; y < TILE; y += 1) {
        for (let x = 0; x < TILE; x += 1) {
          setPixel(png, variant * TILE + x, row * TILE + y, getPixel(tile, x, y));
        }
      }
    }
    for (let mask = 0; mask < 16; mask += 1) {
      const column = 4 + mask;
      const tile = terrainMaskTile(id, mask);
      for (let y = 0; y < TILE; y += 1) {
        for (let x = 0; x < TILE; x += 1) {
          setPixel(png, column * TILE + x, row * TILE + y, getPixel(tile, x, y));
        }
      }
    }
    const collision =
      id === 'water'
        ? 'blocked'
        : id === 'shore'
          ? 'slow'
          : id === 'interior-wood'
            ? 'interior'
            : 'walkable';
    families.push({
      id,
      label,
      row,
      centerColumns: [0, 1, 2, 3],
      maskColumns: Object.fromEntries(
        Array.from({ length: 16 }, (_, mask) => [String(mask), 4 + mask]),
      ),
      collision,
      seamless: id !== 'asphalt',
      integrationStatus: TERRAIN_FAMILY_STATUS[id],
    });
  });
  return { png, families };
}

const PROPS = [
  ['palm-large', 'Palmera grande', 'vegetation', 32, 46, 10, 6],
  ['palm-small', 'Palmera pequeña', 'vegetation', 24, 34, 8, 5],
  ['tropical-tree', 'Árbol tropical', 'vegetation', 30, 42, 10, 7],
  ['bush', 'Arbusto', 'vegetation', 22, 18, 12, 6],
  ['flower-planter', 'Jardinera con flores', 'vegetation', 24, 18, 16, 7],
  ['potted-plant', 'Maceta ornamental', 'vegetation', 14, 22, 10, 5],
  ['bench', 'Banco de parque', 'furniture', 28, 14, 24, 7],
  ['street-lamp', 'Farola', 'furniture', 14, 44, 6, 4],
  ['trash-can', 'Papelera', 'furniture', 14, 16, 10, 5],
  ['bus-stop', 'Parada de guagua', 'furniture', 28, 34, 22, 6],
  ['street-sign', 'Señal de calle', 'furniture', 14, 30, 5, 3],
  ['fence', 'Valla', 'furniture', 30, 16, 30, 4],
  ['fountain', 'Fuente', 'furniture', 32, 32, 26, 12],
  ['mailbox', 'Buzón', 'furniture', 14, 22, 8, 5],
  ['outdoor-table', 'Mesa exterior', 'furniture', 22, 16, 18, 7],
  ['chair', 'Silla', 'furniture', 10, 16, 8, 5],
  ['kiosk', 'Quiosco', 'furniture', 32, 38, 26, 9],
  ['market-stall', 'Puesto de mercado', 'furniture', 32, 32, 28, 8],
  ['crate', 'Caja de mercado', 'object', 16, 14, 14, 8],
  ['colonial-urn', 'Jarra colonial', 'object', 12, 16, 8, 4],
  ['rock', 'Roca', 'nature', 18, 12, 16, 6],
  ['grass-tuft', 'Mata de césped', 'nature', 12, 10, 10, 3],
  ['laundry-line', 'Tendedera', 'ambient', 32, 24, 30, 3],
  ['domino-table', 'Mesa de dominó', 'ambient', 26, 18, 22, 7],
  ['fire-hydrant', 'Hidrante', 'furniture', 12, 18, 6, 4],
  ['park-swing', 'Columpio', 'furniture', 30, 40, 24, 7],
  ['slide', 'Tobogán', 'furniture', 28, 38, 22, 8],
  ['picnic-table', 'Mesa de picnic', 'furniture', 30, 22, 26, 8],
  ['bicycle-rack', 'Soporte de bicicletas', 'furniture', 28, 20, 24, 5],
  ['potted-tree', 'Árbol en maceta', 'nature', 22, 38, 12, 6],
  ['newspaper-stand', 'Puesto de prensa', 'furniture', 24, 34, 20, 7],
  ['clothes-basket', 'Cesta de ropa', 'object', 18, 16, 14, 6],
];

function drawProp(png, ox, oy, kind) {
  const px = (x, y, color, alpha) => setPixel(png, ox + x, oy + y, color, alpha);
  const box = (x, y, w, h, color, alpha) => rect(png, ox + x, oy + y, w, h, color, alpha);
  switch (kind) {
    case 'palm-large':
    case 'palm-small': {
      const tall = kind === 'palm-large';
      const cx = tall ? 16 : 12;
      const baseY = tall ? 45 : 33;
      const topY = tall ? 10 : 8;
      for (let y = topY; y <= baseY; y += 1) {
        px(
          cx + Math.round(Math.sin((y - topY) / 5) * 1.5),
          y,
          (y + topY) % 3 === 0 ? '#6d4a2d' : '#8b623b',
        );
        if (y % 4 === 0) px(cx + 1 + Math.round(Math.sin((y - topY) / 5) * 1.5), y, '#5b3a22');
      }
      const leaves = 7;
      for (let i = 0; i < leaves; i += 1) {
        const angle = (Math.PI * 2 * i) / leaves - Math.PI / 2;
        const length = tall ? 13 : 9;
        for (let step = 0; step < length; step += 1) {
          const lx = cx + Math.cos(angle) * step;
          const ly = topY + Math.sin(angle) * step * 0.65 + Math.abs(step) * 0.18;
          px(Math.round(lx), Math.round(ly), step % 3 === 0 ? '#3f7d3b' : '#5a9b4b');
          if (step > 2 && step % 2 === 0) {
            px(Math.round(lx), Math.round(ly) + 1, '#2f6632');
          }
        }
      }
      box(cx - 2, topY - 2, 5, 4, '#4a8a44');
      box(cx - 1, topY - 1, 3, 2, '#d9b44a');
      break;
    }
    case 'tropical-tree': {
      box(13, 24, 5, 18, '#6d4a2d');
      box(14, 24, 2, 18, '#8b623b');
      ellipse(png, 16 + ox, 15 + oy, 13, 11, '#3f7d3b');
      ellipse(png, 11 + ox, 13 + oy, 8, 7, '#5a9b4b');
      ellipse(png, 21 + ox, 14 + oy, 8, 7, '#4f8a42');
      box(9, 20, 4, 3, '#2f6632');
      box(20, 9, 5, 3, '#86b85f');
      px(16, 12, '#c94f3f');
      px(12, 17, '#d9b44a');
      break;
    }
    case 'bush':
      ellipse(png, 11 + ox, 9 + oy, 10, 7, '#446b3c');
      ellipse(png, 7 + ox, 8 + oy, 6, 5, '#5a8f4d');
      ellipse(png, 16 + ox, 7 + oy, 5, 4, '#6fa35a');
      box(6, 14, 12, 2, '#2f4d2c');
      break;
    case 'flower-planter':
      box(1, 9, 22, 8, '#8a5a3a');
      box(2, 8, 20, 2, '#b07a52');
      for (let i = 0; i < 6; i += 1) {
        px(4 + i * 3, 6, i % 2 ? '#e8764f' : '#e8c25a');
        px(4 + i * 3, 7, '#4f8a42');
        px(5 + i * 3, 7, '#3f7d3b');
      }
      break;
    case 'potted-plant':
      fillPolygon(
        png,
        [
          [ox + 3, oy + 13],
          [ox + 11, oy + 13],
          [ox + 9, oy + 21],
          [ox + 5, oy + 21],
        ],
        '#b66a4a',
      );
      box(3, 12, 8, 2, '#d07a55');
      box(6, 4, 2, 9, '#3f7d3b');
      box(3, 6, 4, 2, '#5a9b4b');
      box(8, 5, 4, 2, '#5a9b4b');
      box(4, 3, 3, 2, '#6fa35a');
      break;
    case 'bench':
      box(1, 3, 26, 3, '#7a5230');
      box(1, 7, 26, 3, '#9a6b42');
      box(2, 10, 3, 4, '#3f3a35');
      box(23, 10, 3, 4, '#3f3a35');
      box(5, 1, 2, 3, '#5b3a22');
      box(21, 1, 2, 3, '#5b3a22');
      break;
    case 'street-lamp':
      box(6, 10, 2, 33, '#2f3338');
      box(5, 42, 4, 2, '#1f2328');
      fillPolygon(
        png,
        [
          [ox + 2, oy + 6],
          [ox + 12, oy + 6],
          [ox + 10, oy + 2],
          [ox + 4, oy + 2],
        ],
        '#2f3338',
      );
      box(4, 7, 6, 3, '#f2c14e');
      box(5, 8, 4, 1, '#fff1c2');
      break;
    case 'trash-can':
      box(3, 4, 8, 11, '#4d6a5a');
      box(4, 3, 6, 2, '#344a3f');
      box(5, 2, 4, 1, '#2f3f38');
      box(4, 6, 1, 7, '#6f8a7a');
      break;
    case 'bus-stop':
      box(4, 4, 22, 2, '#4d7fae');
      box(4, 6, 2, 22, '#3b4a52');
      box(22, 6, 2, 22, '#3b4a52');
      box(6, 8, 16, 8, '#f4e6c8');
      box(8, 10, 12, 2, '#4d7fae');
      box(8, 13, 8, 1, '#8a6a4a');
      box(4, 28, 20, 2, '#5b6a72');
      box(24, 14, 2, 12, '#3b4a52');
      box(20, 13, 8, 4, '#d9b44a');
      break;
    case 'street-sign':
      box(6, 10, 2, 19, '#4a4f55');
      box(2, 2, 10, 10, '#2e6f8e');
      outlineRect(png, ox + 2, oy + 2, 10, 10, '#f4e6c8');
      box(4, 5, 6, 1, '#f4e6c8');
      box(6, 4, 2, 4, '#f4e6c8');
      break;
    case 'fence':
      for (let i = 0; i < 6; i += 1) box(1 + i * 5, 3, 2, 12, '#e8e1cf');
      box(0, 6, 30, 2, '#c9c0aa');
      box(0, 11, 30, 2, '#c9c0aa');
      break;
    case 'fountain':
      ellipse(png, ox + 16, oy + 17, 15, 12, '#b8b0a0');
      ellipse(png, ox + 16, oy + 16, 12, 8, '#4f9bb5');
      ellipse(png, ox + 16, oy + 16, 8, 5, '#7fc3d8');
      box(14, 6, 4, 10, '#d8d1c2');
      box(12, 4, 8, 3, '#eee7d8');
      box(15, 1, 2, 4, '#d8ecf2');
      px(13, 2, '#d8ecf2');
      px(19, 3, '#d8ecf2');
      break;
    case 'mailbox':
      box(3, 5, 8, 12, '#4d7fae');
      box(2, 3, 10, 4, '#3b6a96');
      box(5, 8, 4, 1, '#f4e6c8');
      box(6, 17, 2, 4, '#2f3338');
      break;
    case 'outdoor-table':
      box(2, 4, 18, 3, '#9a6b42');
      box(2, 7, 18, 2, '#6d4a2d');
      box(4, 9, 2, 6, '#3f3a35');
      box(16, 9, 2, 6, '#3f3a35');
      box(8, 2, 4, 2, '#d07a55');
      break;
    case 'chair':
      box(2, 1, 6, 3, '#7a5230');
      box(2, 4, 6, 3, '#9a6b42');
      box(2, 7, 2, 8, '#3f3a35');
      box(6, 7, 2, 8, '#3f3a35');
      break;
    case 'kiosk':
      fillPolygon(
        png,
        [
          [ox + 2, oy + 13],
          [ox + 30, oy + 13],
          [ox + 26, oy + 5],
          [ox + 6, oy + 5],
        ],
        '#b4473f',
      );
      for (let i = 0; i < 4; i += 1) {
        fillPolygon(
          png,
          [
            [ox + 6 + i * 6, oy + 5],
            [ox + 9 + i * 6, oy + 5],
            [ox + 8 + i * 6, oy + 13],
            [ox + 5 + i * 6, oy + 13],
          ],
          '#f4e6c8',
        );
      }
      box(4, 14, 24, 20, '#e8dcc3');
      box(4, 14, 24, 2, '#8a6a4a');
      box(7, 18, 18, 7, '#4d7fae');
      box(9, 20, 6, 2, '#f4e6c8');
      box(18, 20, 5, 2, '#f4e6c8');
      box(6, 28, 20, 5, '#a8805f');
      box(14, 30, 4, 4, '#7a5230');
      break;
    case 'market-stall':
      box(1, 12, 30, 4, '#9a6b42');
      box(3, 16, 2, 14, '#6d4a2d');
      box(27, 16, 2, 14, '#6d4a2d');
      for (let i = 0; i < 5; i += 1) {
        box(2 + i * 6, 5, 5, 6, i % 2 ? '#d9b44a' : '#b4473f');
        px(4 + i * 6, 14, i % 2 ? '#c94f3f' : '#6fa35a');
      }
      box(0, 4, 32, 2, '#7b3f2d');
      break;
    case 'crate':
      box(1, 2, 14, 11, '#9b6b3f');
      outlineRect(png, ox + 1, oy + 2, 14, 11, '#6d4a2d');
      hLine(png, ox + 1, oy + 7, 14, '#7b5230');
      vLine(png, ox + 8, oy + 2, 11, '#7b5230');
      box(3, 0, 4, 3, '#6fa35a');
      box(9, 0, 4, 3, '#e8c25a');
      break;
    case 'colonial-urn':
      box(3, 3, 6, 9, '#b86a4a');
      box(2, 2, 8, 2, '#d98a63');
      box(4, 12, 4, 2, '#8a4d36');
      box(4, 5, 4, 1, '#e8dcc3');
      break;
    case 'rock':
      fillPolygon(
        png,
        [
          [ox + 1, oy + 10],
          [ox + 4, oy + 3],
          [ox + 12, oy + 2],
          [ox + 17, oy + 8],
          [ox + 15, oy + 11],
          [ox + 3, oy + 11],
        ],
        '#7d7a72',
      );
      fillPolygon(
        png,
        [
          [ox + 4, oy + 4],
          [ox + 11, oy + 3],
          [ox + 14, oy + 7],
          [ox + 6, oy + 7],
        ],
        '#9a978e',
      );
      box(2, 10, 14, 2, '#5f5c55');
      break;
    case 'grass-tuft':
      for (let i = 0; i < 5; i += 1) {
        box(2 + i * 2, 3 + (i % 2), 1, 7 - (i % 2), i % 2 ? '#6f9b57' : '#4f7740');
      }
      box(1, 8, 10, 2, '#3f6a38');
      break;
    case 'fire-hydrant':
      box(4, 4, 4, 12, '#c94f3f');
      box(3, 3, 6, 2, '#9b6b3f');
      box(5, 2, 2, 2, '#e8a33d');
      box(2, 8, 8, 2, '#b4473f');
      box(2, 15, 8, 2, '#8a3d35');
      break;
    case 'park-swing': {
      box(2, 3, 26, 2, '#5b6a72');
      box(3, 4, 2, 34, '#4a5a62');
      box(25, 4, 2, 34, '#4a5a62');
      box(8, 5, 1, 18, '#9a9a8a');
      box(21, 5, 1, 18, '#9a9a8a');
      box(7, 23, 16, 3, '#9a6b42');
      box(7, 26, 16, 1, '#6d4a2d');
      box(7, 22, 2, 3, '#5b6a72');
      box(21, 22, 2, 3, '#5b6a72');
      break;
    }
    case 'slide': {
      box(4, 6, 4, 30, '#4d7fae');
      box(4, 5, 10, 3, '#3b6a96');
      for (const [x, y, w] of [
        [7, 8, 14],
        [12, 12, 12],
        [16, 16, 9],
        [19, 20, 7],
        [21, 24, 5],
      ]) {
        box(x, y, w, 2, '#d9b44a');
      }
      box(4, 33, 18, 3, '#5b6a72');
      box(9, 6, 2, 8, '#5b6a72');
      break;
    }
    case 'picnic-table': {
      box(2, 5, 26, 3, '#9a6b42');
      box(2, 8, 26, 1, '#6d4a2d');
      box(1, 12, 12, 2, '#8a5a3a');
      box(17, 12, 12, 2, '#8a5a3a');
      box(7, 8, 2, 12, '#3f3a35');
      box(21, 8, 2, 12, '#3f3a35');
      box(4, 2, 5, 3, '#e06b4f');
      break;
    }
    case 'bicycle-rack': {
      box(2, 16, 24, 2, '#5b6a72');
      for (let i = 0; i < 4; i += 1) {
        const x = 3 + i * 6;
        box(x, 4, 2, 13, '#7d8a8f');
        box(x, 4, 5, 2, '#7d8a8f');
      }
      box(1, 14, 26, 1, '#3f4a50');
      break;
    }
    case 'potted-tree': {
      box(7, 26, 4, 11, '#6d4a2d');
      box(6, 35, 6, 2, '#5b3a22');
      ellipse(png, ox + 11, oy + 18, 10, 9, '#3f7d3b');
      ellipse(png, ox + 8, oy + 16, 6, 6, '#5a9b4b');
      ellipse(png, ox + 14, oy + 17, 5, 5, '#4f8a42');
      box(6, 38, 8, 1, '#8a5a3a');
      px(11, 15, '#c94f3f');
      break;
    }
    case 'newspaper-stand': {
      box(3, 10, 18, 22, '#8a6a4a');
      box(2, 8, 20, 4, '#5b6a72');
      box(4, 12, 16, 8, '#f4e6c8');
      box(5, 14, 14, 1, '#3f3a35');
      box(5, 16, 11, 1, '#6d6a60');
      box(5, 22, 6, 8, '#4d7fae');
      box(12, 22, 6, 8, '#d9b44a');
      box(5, 31, 3, 5, '#3f3a35');
      box(16, 31, 3, 5, '#3f3a35');
      break;
    }
    case 'clothes-basket': {
      box(2, 6, 14, 9, '#b98f6c');
      box(1, 5, 16, 2, '#d0a780');
      box(4, 3, 4, 3, '#e06b4f');
      box(9, 2, 4, 4, '#4f9ad6');
      box(4, 9, 10, 1, '#8a5a3a');
      break;
    }
    case 'laundry-line':
      hLine(png, ox + 1, oy + 2, 30, '#c9c0aa');
      box(1, 2, 2, 20, '#6d4a2d');
      box(29, 2, 2, 20, '#6d4a2d');
      box(6, 3, 6, 9, '#e06b4f');
      box(14, 3, 6, 11, '#4f9ad6');
      box(22, 3, 5, 8, '#e8c25a');
      box(7, 4, 4, 1, '#f4e6c8');
      break;
    case 'domino-table':
      box(1, 4, 24, 4, '#8a5a3a');
      box(3, 8, 2, 9, '#3f3a35');
      box(21, 8, 2, 9, '#3f3a35');
      box(10, 7, 6, 3, '#f4e6c8');
      px(11, 8, '#2f3338');
      px(14, 8, '#2f3338');
      box(6, 2, 4, 3, '#4d7fae');
      box(16, 2, 4, 3, '#b4473f');
      break;
    default:
      box(6, 6, 20, 20, '#8a6a4a');
  }
}

function buildProps() {
  const cellWidth = 32;
  const cellHeight = 48;
  const columns = 8;
  const rows = Math.ceil(PROPS.length / columns);
  const png = createCanvas(columns * cellWidth, rows * cellHeight);
  const frames = PROPS.map(
    ([id, label, category, width, height, footprintWidth, footprintHeight], index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      drawProp(png, column * cellWidth, row * cellHeight, id);
      return {
        id,
        label,
        category,
        frame: index,
        width,
        height,
        anchor: { x: 16, y: 46 },
        footprint: { width: footprintWidth, height: footprintHeight },
      };
    },
  );
  return { png, frames, columns, rows, cellWidth, cellHeight };
}

const BUILDINGS = [
  ['bodega', 'Bodega', 'service', '#e8a33d', 64, 44],
  ['cadeca', 'CADECA', 'service', '#d9b44a', 64, 44],
  ['mercado', 'Mercado', 'service', '#d06a5a', 64, 48],
  ['escuela', 'Escuela', 'institution', '#c38b4f', 64, 48],
  ['consultorio', 'Consultorio', 'institution', '#5bb7c9', 64, 44],
  ['hospital', 'Hospital', 'institution', '#e4e6e8', 64, 52],
  ['farmacia', 'Farmacia', 'service', '#62a86b', 64, 44],
  ['postal', 'Oficina postal', 'service', '#4d7fae', 64, 44],
  ['delegacion', 'Delegación', 'institution', '#7f8fa6', 64, 48],
  ['banco', 'Banco', 'service', '#6d8fb8', 64, 48],
  ['restaurante', 'Restaurante', 'service', '#c46a45', 64, 44],
  ['cafeteria', 'Cafetería', 'service', '#a8785a', 64, 42],
  ['transporte', 'Transporte', 'service', '#7d8a8f', 64, 42],
  ['parque', 'Parque', 'environment', '#6f9a57', 64, 44],
  ['casa', 'Vivienda', 'housing', '#d58b72', 64, 42],
  ['vivienda-economy', 'Vivienda económica', 'housing', '#c98f6a', 56, 36],
  ['vivienda-standard', 'Vivienda estándar', 'housing', '#d58b72', 60, 38],
  ['vivienda-family', 'Vivienda familiar', 'housing', '#cf9b84', 64, 42],
  ['vivienda-upper', 'Vivienda alta', 'housing', '#d9ac90', 64, 46],
  ['vivienda-luxury', 'Vivienda de lujo', 'housing', '#e0bd9e', 64, 52],
  ['vivienda-repartida', 'Vivienda repartida', 'housing', '#c9866a', 64, 46],
  ['vivienda-portal', 'Vivienda con portal', 'housing', '#d49a7a', 62, 40],
  ['vivienda-escalonada', 'Vivienda escalonada', 'housing', '#caa07e', 64, 50],
];

function shade(hex, factor) {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) =>
    Math.max(
      0,
      Math.min(255, Math.round(Number.parseInt(value.slice(offset, offset + 2), 16) * factor)),
    ),
  );
  return '#' + channels.map((channel) => channel.toString(16).padStart(2, '0')).join('');
}

function drawBuilding(png, ox, oy, kind, category, baseColor, width, height, index = 0) {
  const box = (x, y, w, h, color, alpha) => rect(png, ox + x, oy + y, w, h, color, alpha);
  const outline = (x, y, w, h, color) => outlineRect(png, ox + x, oy + y, w, h, color);
  const px = (x, y, color) => setPixel(png, ox + x, oy + y, color);
  const trim = '#f5e6c8';
  const roofTones = ['#8a4a34', '#7b3f2d', '#9a5a3e', '#6d4636'];
  const roof = roofTones[(kind.length + index) % roofTones.length];
  const variant = (kind.charCodeAt(0) + kind.charCodeAt(1) + index) % 3;
  const wood = '#5b3824';
  const glass = '#9bc7cd';
  const cx = 32;
  if (kind === 'parque') {
    box(4, 14, 56, 44, '#4f6d3b');
    box(30, 16, 4, 40, '#d6bd8a');
    box(8, 32, 48, 4, '#d6bd8a');
    ellipse(png, ox + 14, oy + 20, 7, 6, '#7fb069');
    ellipse(png, ox + 49, oy + 24, 6, 5, '#7fb069');
    ellipse(png, ox + 16, oy + 46, 6, 5, '#5a8f4d');
    ellipse(png, ox + 32, oy + 34, 7, 6, '#d8e6e8');
    ellipse(png, ox + 32, oy + 34, 4, 3, '#74b3c4');
    box(10, 36, 9, 2, '#8b5e3c');
    box(44, 40, 9, 2, '#8b5e3c');
    box(12, 38, 2, 4, '#5b3824');
    box(46, 42, 2, 4, '#5b3824');
    return;
  }
  const left = Math.max(5, Math.round((64 - width) / 2));
  const top = 62 - height;
  ellipse(png, ox + cx, oy + 58, width * 0.55, 5, '#1a1410', 70);
  box(left, top + 8, width, height - 8, baseColor);
  box(left, top + 8, width, 3, trim);
  box(left - 3, top, width + 6, 7, '#2d1f17');
  box(left - 3, top, width + 6, 4, roof);
  box(left + width - 12, top - 4, 5, 5, '#3b3f45');
  box(left + 4, top - 3, 1, 5, '#2c2924');
  box(left + 2, top - 5, 6, 2, '#b4473f');
  // Cornisa, bajante y zócalo comunes con variación de tono y posición.
  box(left - 2, top + 6, width + 4, 1, shade(roof, 0.7));
  box(left + width - 2 - variant, top + 8, 1, height - 10, shade(baseColor, 0.72));
  box(left, 58, width, 4, shade(baseColor, 0.78));
  box(left + 4, 60, width - 8, 2, '#b9ab93');
  if (category === 'housing') {
    fillPolygon(
      png,
      [
        [ox + left - 4, oy + top + 2],
        [ox + cx, oy + top - 8],
        [ox + left + width + 4, oy + top + 2],
      ],
      '#a5513c',
    );
    for (let i = 0; i < 4; i += 1) {
      box(left + 4 + i * ((width - 8) / 4), top + 1, (width - 8) / 4 - 1, 3, '#c26a50');
    }
    for (let row = 0; row < 2; row += 1) {
      for (let x = left - 2 + row; x < left + width + 2; x += 4) {
        box(x, top + 2 + row * 2, 2, 1, row % 2 === 0 ? '#8a4a34' : '#c26a50');
      }
    }
    box(cx - 5, 62 - 14, 10, 14, wood);
    box(cx - 6, 62 - 15, 12, 2, '#7a4a30');
    box(cx + 3, 62 - 10, 2, 2, '#e8c25a');
    box(left + 6, top + 16, 9, 8, '#f5c76b');
    box(left + width - 15, top + 16, 9, 8, '#f5c76b');
    outline(left + 6, top + 16, 9, 8, '#3d2a1e');
    outline(left + width - 15, top + 16, 9, 8, '#3d2a1e');
    box(left + 5, top + 24, 11, 1, '#e8dcc3');
    box(left + width - 16, top + 24, 11, 1, '#e8dcc3');
    box(left + 5, top + 30, width - 10, 2, '#8f6b4f');
    box(left + 5, top + 32, width - 10, 2, '#d7b184');
    if (variant !== 1) {
      // Persianas / rejas de ventana.
      box(left + 6, top + 17, 2, 6, '#b06a48');
      box(left + width - 8, top + 17, 2, 6, '#b06a48');
    }
    if (variant === 2) {
      // Macetas bajo las ventanas.
      box(left + 6, top + 25, 9, 2, '#5a8f4d');
      box(left + width - 15, top + 25, 9, 2, '#5a8f4d');
      px(left + 8, top + 24, '#e8764f');
      px(left + width - 13, top + 24, '#e8c25a');
    }
    if (
      kind === 'vivienda-upper' ||
      kind === 'vivienda-luxury' ||
      kind === 'vivienda-family' ||
      kind === 'vivienda-escalonada' ||
      kind === 'vivienda-repartida'
    ) {
      box(left + 4, top + 27, width - 8, 3, '#6d4a2d');
      for (let i = 0; i < 5; i += 1)
        box(left + 6 + i * ((width - 12) / 5), top + 25, 2, 3, '#6d4a2d');
    }
    if (kind === 'vivienda-luxury') {
      box(left, top - 2, width, 2, '#d9b44a');
      for (let i = 0; i < 3; i += 1) box(left + 12 + i * 14, top + 28, 4, 6, trim);
    }
    if (kind === 'vivienda-repartida') {
      // Portón lateral y ventanas adicionales de vivienda compartida.
      box(left + width - 13, 62 - 16, 8, 16, wood);
      box(left + width - 12, 62 - 15, 6, 14, '#7a4a30');
      box(left + 4, top + 34, 8, 6, '#9bc7cd');
      outline(left + 4, top + 34, 8, 6, '#3d2a1e');
    }
    if (kind === 'vivienda-portal') {
      // Portal con arco y banco lateral.
      fillPolygon(
        png,
        [
          [ox + cx - 9, oy + 62 - 14],
          [ox + cx - 6, oy + 62 - 20],
          [ox + cx, oy + 62 - 22],
          [ox + cx + 6, oy + 62 - 20],
          [ox + cx + 9, oy + 62 - 14],
        ],
        trim,
      );
      box(cx - 4, 62 - 14, 8, 14, wood);
      box(left + 3, 56, 10, 2, '#9a6b42');
      box(left + 4, 58, 2, 4, '#3f3a35');
      box(left + 10, 58, 2, 4, '#3f3a35');
    }
    if (kind === 'vivienda-escalonada') {
      // Segunda planta escalonada y barandilla corrida.
      box(left + width * 0.5, top - 3, width * 0.5, 5, shade(baseColor, 0.86));
      for (let i = 0; i < 4; i += 1) {
        box(left + width * 0.5 + 3 + i * 7, top - 1, 4, 3, '#9bc7cd');
      }
      box(left + 2, top + 33, width - 4, 2, '#6d4a2d');
      for (let x = left + 4; x < left + width - 3; x += 5) {
        box(x, top + 30, 1, 4, '#6d4a2d');
      }
    }
    return;
  }
  box(left + 4, top + 10, width - 8, 6, '#f6f1e5');
  box(left + 6, 62 - 14, 10, 14, wood);
  box(left + 7, 62 - 13, 8, 1, '#7a4a30');
  box(left + width - 20, top + 18, 12, 9, glass);
  outline(left + width - 20, top + 18, 12, 9, '#3d2a1e');
  box(left + 8, top + 18, 11, 9, glass);
  outline(left + 8, top + 18, 11, 9, '#3d2a1e');
  if (kind === 'bodega') {
    for (let i = 0; i < 6; i += 1) {
      box(
        left + 5 + i * ((width - 10) / 6),
        top + 9,
        (width - 10) / 6,
        4,
        i % 2 === 0 ? '#d94d3f' : trim,
      );
    }
  } else if (kind === 'banco') {
    for (let i = 0; i < 4; i += 1) {
      box(left + 8 + i * ((width - 16) / 4), top + 10, 4, height - 20, '#f1f2f3');
    }
    box(cx - 10, top + 20, 20, 5, '#2f5f8f');
    box(cx - 12, top + 19, 24, 1, '#d7b047');
  } else if (kind === 'cadeca') {
    box(cx - 2, top + 20, 4, 10, '#9b6a1f');
    box(cx - 6, top + 24, 12, 3, '#9b6a1f');
  } else if (kind === 'hospital') {
    box(cx - 2, top + 18, 4, 12, '#c84a3c');
    box(cx - 6, top + 22, 12, 4, '#c84a3c');
  } else if (kind === 'farmacia') {
    box(cx - 2, top + 20, 4, 11, '#3f7d3b');
    box(cx - 6, top + 23, 12, 4, '#3f7d3b');
    box(left, top + 9, width, 4, '#3f7d3b');
  } else if (kind === 'consultorio') {
    box(cx - 2, top + 18, 4, 10, '#e7f0e7');
    box(cx - 6, top + 21, 12, 4, '#e7f0e7');
  } else if (kind === 'escuela') {
    for (let i = 0; i < 4; i += 1) {
      box(left + 6 + i * ((width - 12) / 4), top + 14, 3, height - 22, '#e9d6b2');
    }
    box(cx + 12, top + 3, 2, 12, '#d9b44a');
    box(cx + 14, top + 3, 7, 5, '#c84a3c');
  } else if (kind === 'mercado') {
    for (let i = 0; i < 4; i += 1) {
      box(
        left + 4 + i * ((width - 8) / 4),
        top + 14,
        (width - 8) / 4,
        4,
        i % 2 === 0 ? '#d9b44a' : '#b4473f',
      );
    }
    ellipse(png, ox + left + 12, oy + top + 22, 3, 3, '#5d8b46');
    ellipse(png, ox + left + 26, oy + top + 22, 3, 3, '#d06a5a');
  } else if (kind === 'postal') {
    box(cx - 8, top + 12, 16, 8, '#f4f1e6');
    outline(cx - 8, top + 12, 16, 8, '#4d7fae');
    box(cx - 8, top + 12, 8, 2, '#4d7fae');
    box(cx, top + 12, 8, 2, '#4d7fae');
  } else if (kind === 'delegacion') {
    for (let i = 0; i < 3; i += 1) {
      box(left + 10 + i * ((width - 20) / 3), top + 18, 4, height - 26, '#e9e2d4');
    }
    box(cx - 1, top - 2, 2, 14, '#435a7a');
    box(cx, top - 1, 8, 5, '#d64545');
  } else if (kind === 'restaurante') {
    for (let i = 0; i < 5; i += 1) {
      box(
        left + 4 + i * ((width - 8) / 5),
        top + 10,
        (width - 8) / 5,
        4,
        i % 2 === 0 ? '#f4e6c8' : '#b4473f',
      );
    }
    box(cx - 9, top + 19, 18, 4, '#f6f1e5');
  } else if (kind === 'cafeteria') {
    box(left, top + 9, width, 4, '#7b4b2d');
    box(cx - 9, top + 19, 18, 4, '#f4e6c8');
    box(left + 6, top + 26, 12, 2, '#3f6d4a');
  } else if (kind === 'transporte') {
    box(left + 4, top + 11, width - 8, height - 21, '#3b4a52');
    box(left + 8, top + 15, width - 16, 8, glass);
    box(cx - 9, 62 - 15, 18, 5, '#d9b44a');
  }
  box(left + 3, top + 34, width - 6, 2, '#d7b184');
  // Detalles de fachada de servicio/institución según variante.
  if (variant !== 0) {
    box(left + width - 11, top + 28, 7, 5, '#d8d1c2');
    box(left + width - 10, top + 29, 5, 1, '#a9a49a');
    box(left + width - 10, top + 31, 5, 1, '#a9a49a');
  }
  if (
    kind === 'bodega' ||
    kind === 'mercado' ||
    kind === 'cafeteria' ||
    kind === 'restaurante' ||
    kind === 'farmacia'
  ) {
    // Toldo corto con franjas.
    for (let i = 0; i < 6; i += 1) {
      box(
        left + 4 + i * ((width - 8) / 6),
        top + 17,
        (width - 8) / 6,
        2,
        i % 2 === 0 ? '#b4473f' : '#f4e6c8',
      );
    }
  }
  if (variant === 2) {
    // Farol y buzón de fachada.
    box(left + width - 7, top + 17, 2, 2, '#e8c25a');
    box(left + 4, top + 28, 5, 4, '#4d7fae');
  }
}

function buildBuildings() {
  const cell = 64;
  const columns = 4;
  const rows = Math.ceil(BUILDINGS.length / columns);
  const png = createCanvas(columns * cell, rows * cell);
  const frames = BUILDINGS.map(([id, label, category, color, width, height], index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    drawBuilding(png, column * cell, row * cell, id, category, color, width, height, index);
    return {
      id,
      label,
      category,
      frame: index,
      archetype: id.startsWith('vivienda-') ? 'casa' : id,
      footprint: { width, height },
      anchor: { x: 32, y: 62 },
      origin: 'bottom-center',
      variant: (id.length + index) % 3,
    };
  });
  return { png, frames, columns, rows, cellWidth: cell, cellHeight: cell };
}

const NPC_APPEARANCES = [
  {
    skin: 'skin-canela',
    hairStyle: 'hair-corto',
    hairColor: 'haircolor-negro',
    outfit: 'outfit-guayabera',
    accessory: 'accessory-ninguno',
  },
  {
    skin: 'skin-ebano',
    hairStyle: 'hair-afro',
    hairColor: 'haircolor-negro',
    outfit: 'outfit-camiseta',
    accessory: 'accessory-gorra',
  },
  {
    skin: 'skin-jaguey',
    hairStyle: 'hair-trenzas',
    hairColor: 'haircolor-castano',
    outfit: 'outfit-vestido',
    accessory: 'accessory-panuelo',
  },
  {
    skin: 'skin-mamey',
    hairStyle: 'hair-mono',
    hairColor: 'haircolor-negro',
    outfit: 'outfit-uniforme',
    accessory: 'accessory-espejuelos',
  },
  {
    skin: 'skin-trigueno',
    hairStyle: 'hair-rapado',
    hairColor: 'haircolor-castano',
    outfit: 'outfit-deportivo',
    accessory: 'accessory-ninguno',
  },
  {
    skin: 'skin-ebano',
    hairStyle: 'hair-mono',
    hairColor: 'haircolor-tinte',
    outfit: 'outfit-guayabera',
    accessory: 'accessory-espejuelos',
  },
  {
    skin: 'skin-jaguey',
    hairStyle: 'hair-corto',
    hairColor: 'haircolor-cano',
    outfit: 'outfit-uniforme',
    accessory: 'accessory-ninguno',
  },
  {
    skin: 'skin-canela',
    hairStyle: 'hair-afro',
    hairColor: 'haircolor-castano',
    outfit: 'outfit-vestido',
    accessory: 'accessory-gorra',
  },
];

export const CITIZEN = {
  frameWidth: 16,
  frameHeight: 24,
  columns: 29,
  frames: {
    idle: [0, 1],
    'walk-south': [2, 3, 4, 5],
    'walk-north': [6, 7, 8, 9],
    'walk-east': [10, 11, 12, 13],
    'walk-west': [14, 15, 16, 17],
    interact: [18, 19],
    sit: [20],
    phone: [21, 22],
    'idle-north': [23, 24],
    'idle-east': [25, 26],
    'idle-west': [27, 28],
  },
  animations: [
    { name: 'idle', frames: [0, 1], fps: 2, loop: true },
    { name: 'walk-south', frames: [2, 3, 4, 5], fps: 8, loop: true },
    { name: 'walk-north', frames: [6, 7, 8, 9], fps: 8, loop: true },
    { name: 'walk-east', frames: [10, 11, 12, 13], fps: 8, loop: true },
    { name: 'walk-west', frames: [14, 15, 16, 17], fps: 8, loop: true },
    { name: 'interact', frames: [18, 19], fps: 4, loop: false },
    { name: 'sit', frames: [20], fps: 1, loop: false },
    { name: 'phone', frames: [21, 22], fps: 3, loop: true },
    { name: 'idle-north', frames: [23, 24], fps: 1.5, loop: true },
    { name: 'idle-east', frames: [25, 26], fps: 1.5, loop: true },
    { name: 'idle-west', frames: [27, 28], fps: 1.5, loop: true },
  ],
};

function cloneGrid(grid) {
  return grid.map((row) => row.slice());
}

function blankGrid() {
  return Array.from({ length: CITIZEN.frameHeight }, () =>
    Array.from({ length: CITIZEN.frameWidth }, () => '.'),
  );
}

function fromSprite(sprite) {
  return sprite.pixels.map((row) => row.slice());
}

function setGrid(grid, x, y, value) {
  if (y < 0 || y >= grid.length || x < 0 || x >= grid[0].length) return;
  grid[y][x] = value;
}

function shiftLeg(grid, columnTest, deltaY, deltaX) {
  const result = cloneGrid(grid);
  for (let y = 16; y <= 21; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      if (!columnTest(x)) continue;
      setGrid(result, x, y, '.');
    }
  }
  for (let y = 16; y <= 21; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      if (!columnTest(x)) continue;
      const value = grid[y][x];
      if (value === '.') continue;
      setGrid(result, x + deltaX, Math.min(21, y + deltaY), value);
    }
  }
  return result;
}

function northGrid(base) {
  const grid = cloneGrid(base);
  for (let y = 0; y < grid.length; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      if (grid[y][x] === 'D' || grid[y][x] === 'M') grid[y][x] = 'S';
    }
  }
  for (let y = 2; y <= 7; y += 1) {
    for (let x = 5; x <= 10; x += 1) {
      if (y <= 5 || (x >= 5 && x <= 10)) setGrid(grid, x, y, 'H');
    }
  }
  setGrid(grid, 5, 6, 'S');
  setGrid(grid, 10, 6, 'S');
  return grid;
}

function eastGrid(base) {
  const grid = cloneGrid(base);
  for (let x = 5; x <= 10; x += 1) {
    if (grid[6][x] === 'D') grid[6][x] = 'S';
    if (grid[7][x] === 'M') grid[7][x] = 'S';
  }
  setGrid(grid, 9, 6, 'D');
  setGrid(grid, 11, 6, 'D');
  setGrid(grid, 11, 7, 'M');
  setGrid(grid, 13, 4, 'H');
  return grid;
}

function mirrorGrid(grid) {
  return grid.map((row) => row.slice().reverse());
}

/** Pose de reposo propia de una orientación; distinta del primer frame de caminar. */
function idleGrid(base, frame) {
  const grid = cloneGrid(base);
  if (frame === 0) {
    for (const y of [11, 12, 13]) {
      if (base[y]?.[3] !== '.') setGrid(grid, 2, y, 'O');
      if (base[y]?.[12] !== '.') setGrid(grid, 13, y, 'O');
    }
  } else {
    for (const y of [10, 11]) {
      if (base[y]?.[3] !== '.') setGrid(grid, 2, y, 'S');
      if (base[y]?.[12] !== '.') setGrid(grid, 13, y, 'S');
    }
  }
  return grid;
}

function citizenFrames(appearance) {
  const sprite = composeAvatar(appearance);
  const base = fromSprite(sprite);
  const palette = sprite.palette;
  const frames = Array.from({ length: CITIZEN.columns }, blankGrid);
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
  const southWalk = [
    base,
    shiftLeg(base, (x) => x <= 7, -1, 0),
    shiftLeg(base, (x) => x >= 8, -1, 0),
    shiftLeg(base, (x) => x <= 7, 0, 1),
  ];
  frames[2] = southWalk[0];
  frames[3] = southWalk[1];
  frames[4] = southWalk[2];
  frames[5] = southWalk[3];
  const interact = cloneGrid(base);
  for (let x = 13; x <= 15; x += 1) {
    setGrid(interact, x, 11, 'S');
    setGrid(interact, x, 12, 'S');
  }
  setGrid(interact, 12, 10, 'O');
  setGrid(interact, 13, 10, 'O');
  frames[18] = interact;
  const interact2 = cloneGrid(interact);
  setGrid(interact2, 14, 13, 'S');
  setGrid(interact2, 15, 13, 'S');
  frames[19] = interact2;
  const sit = cloneGrid(base);
  for (let y = 17; y <= 21; y += 1) {
    for (let x = 0; x < 16; x += 1) setGrid(sit, x, y, '.');
  }
  for (let x = 3; x <= 12; x += 1) {
    setGrid(sit, x, 17, 'B');
    setGrid(sit, x, 18, 'B');
  }
  for (let x = 4; x <= 11; x += 1) setGrid(sit, x, 19, 'O');
  for (let x = 3; x <= 6; x += 1) setGrid(sit, x, 20, 'B');
  for (let x = 9; x <= 12; x += 1) setGrid(sit, x, 20, 'B');
  frames[20] = sit;
  const phone = cloneGrid(base);
  for (let y = 8; y <= 11; y += 1) setGrid(phone, 13, y, 'S');
  setGrid(phone, 12, 10, 'O');
  setGrid(phone, 13, 7, 'D');
  setGrid(phone, 14, 7, 'D');
  setGrid(phone, 13, 8, 'D');
  frames[21] = phone;
  const phone2 = cloneGrid(phone);
  setGrid(phone2, 14, 8, 'D');
  setGrid(phone2, 14, 9, 'S');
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
  return { frames, palette };
}

function paintCitizenFrame(png, offsetX, offsetY, grid, palette) {
  for (let y = 0; y < grid.length; y += 1) {
    for (let x = 0; x < grid[y].length; x += 1) {
      const key = grid[y][x];
      if (key === '.') continue;
      const color = palette[key];
      if (color === undefined) continue;
      setPixel(png, offsetX + x, offsetY + y, color);
    }
  }
}

function buildCitizens() {
  const png = createCanvas(
    CITIZEN.columns * CITIZEN.frameWidth,
    NPC_APPEARANCES.length * CITIZEN.frameHeight,
  );
  NPC_APPEARANCES.forEach((appearance, row) => {
    const { frames, palette } = citizenFrames(appearance);
    frames.forEach((grid, column) => {
      paintCitizenFrame(png, column * CITIZEN.frameWidth, row * CITIZEN.frameHeight, grid, palette);
    });
  });
  return {
    png,
    citizens: NPC_APPEARANCES.map((appearance, index) => ({
      index,
      id: 'citizen-' + (index + 1),
      appearance,
      row: index,
    })),
  };
}

const VEHICLES = [
  ['almendron', 'Almendrón', '#7ba6a0'],
  ['car-modern', 'Automóvil moderno', '#c94f3f'],
  ['motorcycle', 'Motocicleta', '#3b4a52'],
  ['bicycle', 'Bicicleta', '#d9b44a'],
  ['tricycle', 'Triciclo', '#5b7f8c'],
  ['guagua', 'Guagua', '#e8a33d'],
  ['van', 'Furgoneta', '#f4e6c8'],
  ['service-vehicle', 'Vehículo de servicio', '#4d7fae'],
];

function drawVehicle(png, ox, oy, kind, color, orientation) {
  const box = (x, y, w, h, c) => rect(png, ox + x, oy + y, w, h, c);
  const wheel = '#1f2933';
  const glass = '#9bc7cd';
  const horizontal = orientation === 'east' || orientation === 'west';
  if (kind === 'bicycle') {
    if (horizontal) {
      box(4, 18, 8, 2, wheel);
      box(20, 18, 8, 2, wheel);
      box(6, 12, 18, 2, color);
      box(14, 9, 2, 8, '#5b6a72');
      box(20, 10, 2, 8, '#5b6a72');
      box(9, 7, 6, 2, '#2f3338');
    } else {
      box(12, 6, 8, 2, wheel);
      box(12, 24, 8, 2, wheel);
      box(14, 8, 2, 16, color);
      box(12, 14, 8, 2, '#5b6a72');
    }
    return;
  }
  if (kind === 'motorcycle') {
    if (horizontal) {
      ellipse(png, ox + 9, oy + 22, 4, 4, wheel);
      ellipse(png, ox + 23, oy + 22, 4, 4, wheel);
      box(7, 15, 20, 5, color);
      box(15, 11, 8, 4, '#2f3338');
      box(24, 13, 2, 9, '#5b6a72');
      box(11, 11, 3, 4, '#2f3338');
    } else {
      ellipse(png, ox + 16, oy + 8, 4, 4, wheel);
      ellipse(png, ox + 16, oy + 26, 4, 4, wheel);
      box(12, 10, 8, 16, color);
      box(11, 14, 10, 7, '#2f3338');
    }
    return;
  }
  const isBus = kind === 'guagua';
  const isVan = kind === 'van' || kind === 'service-vehicle';
  if (horizontal) {
    const length = isBus ? 28 : isVan ? 24 : 22;
    const startX = Math.round((32 - length) / 2);
    ellipse(png, ox + 16, oy + 26, length * 0.45, 3, '#1a1410', 70);
    box(startX, 12, length, 11, color);
    box(startX + 2, 10, length - 4, 3, shade(color, 0.78));
    box(startX + 4, 14, isBus ? 7 : 6, 5, glass);
    box(startX + (isBus ? 18 : 13), 14, isBus ? 7 : 6, 5, glass);
    box(startX + 3, 22, 5, 4, wheel);
    box(startX + length - 8, 22, 5, 4, wheel);
    box(startX + 4, 23, 3, 2, '#c9c6bd');
    box(startX + length - 7, 23, 3, 2, '#c9c6bd');
    box(startX - 1, 17, 2, 3, '#f2c14e');
    box(startX + length - 1, 17, 2, 2, '#c94f3f');
    box(startX, 24, length, 1, '#1f2933');
    box(startX + length / 2 - 1, 13, 3, 2, '#2f3338');
    if (isBus) {
      box(startX, 18, length, 2, '#f4e6c8');
      for (let i = 0; i < 4; i += 1) box(startX + 3 + i * 6, 13, 4, 3, glass);
    }
    if (kind === 'service-vehicle') box(startX + 10, 9, 6, 3, '#e8a33d');
    if (kind === 'car-modern') box(startX + 2, 18, length - 4, 1, shade(color, 1.25));
    if (kind === 'almendron') {
      box(startX + 5, 9, length - 12, 3, shade(color, 1.15));
      box(startX + 1, 19, length - 2, 1, '#f4e6c8');
      box(startX + 1, 22, 2, 4, '#d8d1c2');
      box(startX + length - 3, 22, 2, 4, '#d8d1c2');
      box(startX + 9, 8, 5, 1, '#d8d1c2');
    }
  } else {
    const length = isBus ? 28 : isVan ? 24 : 22;
    const startY = Math.round((32 - length) / 2);
    ellipse(png, ox + 16, oy + startY + length - 2, 12, 3, '#1a1410', 70);
    box(11, startY, 10, length, color);
    box(9, startY + 2, 3, length - 6, shade(color, 0.78));
    box(19, startY + 2, 3, length - 6, shade(color, 0.78));
    box(13, startY + 4, 6, isBus ? 7 : 5, glass);
    box(13, startY + length - (isBus ? 13 : 11), 6, 5, glass);
    box(8, startY + 3, 3, 5, wheel);
    box(21, startY + 3, 3, 5, wheel);
    box(8, startY + length - 8, 3, 5, wheel);
    box(21, startY + length - 8, 3, 5, wheel);
    box(13, startY - 1, 3, 2, '#f2c14e');
    box(16, startY - 1, 3, 2, '#f2c14e');
    box(13, startY + length - 1, 3, 2, '#c94f3f');
    box(16, startY + length - 1, 3, 2, '#c94f3f');
    box(10, startY + Math.round(length / 2), 2, 2, '#2f3338');
    box(20, startY + Math.round(length / 2), 2, 2, '#2f3338');
    if (isBus) box(11, startY + length - 4, 10, 2, '#f4e6c8');
    if (kind === 'service-vehicle') box(12, startY + 1, 8, 3, '#e8a33d');
    if (kind === 'car-modern') box(13, startY + 2, 1, length - 4, shade(color, 1.25));
    if (kind === 'almendron') {
      box(13, startY + 6, 6, 2, shade(color, 1.15));
      box(12, startY + 1, 8, 1, '#f4e6c8');
      box(12, startY + length - 3, 8, 2, '#d8d1c2');
    }
  }
}

function buildVehicles() {
  const cell = 32;
  const orientations = ['south', 'east', 'north', 'west'];
  const png = createCanvas(orientations.length * cell, VEHICLES.length * cell);
  const frames = VEHICLES.map(([id, label, color], row) => {
    orientations.forEach((orientation, column) => {
      drawVehicle(png, column * cell, row * cell, id, color, orientation);
    });
    return {
      id,
      label,
      row,
      frame: row * orientations.length,
      color,
      orientations,
      anchor: { x: 16, y: 28 },
      footprint: { width: 20, height: 10 },
      animations: orientations.map((orientation) => ({
        name: 'move-' + orientation,
        frames: [row * orientations.length + orientations.indexOf(orientation)],
        fps: 6,
        loop: true,
      })),
    };
  });
  return {
    png,
    frames,
    columns: orientations.length,
    rows: VEHICLES.length,
    cellWidth: cell,
    cellHeight: cell,
  };
}

const FURNITURE = [
  ['bed-single', 'Cama individual', 16, 24],
  ['bed-double', 'Cama doble', 30, 24],
  ['sofa', 'Sofá', 30, 16],
  ['table', 'Mesa', 16, 14],
  ['chair', 'Silla', 10, 12],
  ['wardrobe', 'Armario', 18, 24],
  ['shelf', 'Estantería', 20, 24],
  ['stove', 'Cocina', 18, 18],
  ['fridge', 'Nevera', 14, 22],
  ['sink', 'Lavabo', 14, 14],
  ['toilet', 'Inodoro', 12, 14],
  ['tv', 'Televisor', 18, 12],
  ['counter', 'Mostrador', 24, 12],
  ['register', 'Caja registradora', 12, 10],
  ['locker', 'Archivo', 14, 20],
  ['desk', 'Escritorio', 22, 14],
  ['plant', 'Planta interior', 12, 18],
  ['crate-goods', 'Mercancía', 14, 12],
  ['reception', 'Recepción', 28, 14],
  ['kitchen-unit', 'Mueble de cocina', 20, 12],
  ['bath-shower', 'Ducha', 14, 16],
  ['bookshelf', 'Biblioteca', 22, 24],
  ['rug', 'Alfombra', 26, 14],
  ['lamp-floor', 'Lámpara de pie', 10, 20],
];

const FURNITURE_COLORS = {
  wood: '#8a5a3a',
  dark: '#5b3a22',
  cloth: '#4f9ad6',
  white: '#e8e1cf',
  steel: '#9aa8b0',
  screen: '#26333a',
  green: '#4f8a42',
};

function drawFurniture(png, ox, oy, kind) {
  const box = (x, y, w, h, c) => rect(png, ox + x, oy + y, w, h, c);
  const outline = (x, y, w, h, c) => outlineRect(png, ox + x, oy + y, w, h, c);
  const c = FURNITURE_COLORS;
  switch (kind) {
    case 'bed-single':
    case 'bed-double': {
      const width = kind === 'bed-double' ? 28 : 14;
      box(1, 1, width, 22, c.wood);
      box(2, 2, width - 2, 8, c.white);
      box(2, 10, width - 2, 12, c.cloth);
      box(3, 3, width - 4, 3, '#c9d8e0');
      box(2, 20, width - 2, 2, c.dark);
      break;
    }
    case 'sofa':
      box(1, 4, 28, 11, c.cloth);
      box(1, 2, 28, 4, shade(c.cloth, 0.8));
      box(3, 7, 11, 6, shade(c.cloth, 1.15));
      box(16, 7, 11, 6, shade(c.cloth, 1.15));
      box(1, 13, 3, 3, c.dark);
      box(26, 13, 3, 3, c.dark);
      break;
    case 'table':
      box(1, 4, 14, 6, c.wood);
      box(1, 10, 2, 4, c.dark);
      box(13, 10, 2, 4, c.dark);
      break;
    case 'chair':
      box(2, 1, 6, 3, c.dark);
      box(2, 4, 6, 4, c.wood);
      box(2, 8, 2, 4, c.dark);
      box(6, 8, 2, 4, c.dark);
      break;
    case 'wardrobe':
      box(1, 1, 16, 23, c.wood);
      box(2, 2, 6, 21, shade(c.wood, 1.15));
      box(9, 2, 7, 21, shade(c.wood, 0.9));
      box(8, 10, 1, 4, '#d9b44a');
      box(1, 22, 16, 2, c.dark);
      break;
    case 'shelf':
    case 'bookshelf': {
      const width = kind === 'bookshelf' ? 20 : 18;
      box(1, 1, width, 23, c.wood);
      for (let shelf = 0; shelf < 4; shelf += 1) {
        box(2, 3 + shelf * 5, width - 2, 4, c.dark);
        for (let i = 0; i < 4; i += 1) {
          const color = ['#c94f3f', '#4d7fae', '#d9b44a', '#5d8a4a'][(i + shelf) % 4];
          box(3 + i * Math.floor((width - 4) / 4), 3 + shelf * 5, 3, 4, color);
        }
      }
      break;
    }
    case 'stove':
      box(1, 4, 16, 14, c.steel);
      box(3, 2, 5, 2, c.dark);
      box(10, 2, 5, 2, c.dark);
      box(3, 8, 12, 8, c.screen);
      box(6, 6, 6, 1, c.white);
      break;
    case 'fridge':
      box(1, 1, 12, 21, c.white);
      outline(1, 1, 12, 21, c.steel);
      box(2, 8, 10, 1, c.steel);
      box(10, 10, 1, 4, c.dark);
      box(10, 3, 1, 3, c.dark);
      break;
    case 'sink':
      box(1, 3, 12, 10, c.white);
      box(3, 5, 8, 5, '#7fc3d8');
      box(6, 1, 2, 4, c.steel);
      break;
    case 'toilet':
      box(3, 1, 6, 3, c.white);
      ellipse(png, ox + 6, oy + 9, 5, 4, c.white);
      ellipse(png, ox + 6, oy + 9, 3, 2, '#7fc3d8');
      box(2, 12, 8, 2, c.steel);
      break;
    case 'tv':
      box(1, 2, 16, 10, c.screen);
      outline(1, 2, 16, 10, c.dark);
      box(3, 4, 12, 6, '#3b6a8a');
      box(7, 12, 4, 2, c.dark);
      break;
    case 'counter':
      box(1, 3, 22, 9, c.wood);
      box(1, 1, 22, 3, c.white);
      box(3, 5, 6, 5, shade(c.wood, 1.2));
      box(14, 5, 6, 5, shade(c.wood, 1.2));
      break;
    case 'register':
      box(1, 4, 10, 5, c.steel);
      box(3, 1, 6, 4, c.screen);
      for (let i = 0; i < 3; i += 1) box(3 + i * 3, 5, 2, 2, c.white);
      break;
    case 'locker':
      box(1, 1, 12, 19, c.steel);
      for (let i = 0; i < 2; i += 1) {
        outline(2, 2 + i * 9, 10, 8, c.dark);
        box(9, 5 + i * 9, 1, 2, c.white);
      }
      break;
    case 'desk':
      box(1, 4, 20, 6, c.wood);
      box(1, 10, 2, 4, c.dark);
      box(19, 10, 2, 4, c.dark);
      box(4, 1, 8, 4, c.white);
      box(14, 2, 5, 3, c.screen);
      break;
    case 'plant':
      box(2, 12, 8, 6, '#b66a4a');
      box(5, 2, 2, 10, c.green);
      box(2, 5, 4, 3, '#6fa35a');
      box(7, 7, 4, 3, '#6fa35a');
      break;
    case 'crate-goods':
      box(1, 4, 12, 8, c.wood);
      box(3, 1, 4, 4, '#d9b44a');
      box(8, 2, 4, 3, '#5d8a4a');
      break;
    case 'reception':
      box(1, 4, 26, 10, c.wood);
      box(1, 2, 26, 4, c.white);
      box(4, 6, 8, 6, shade(c.wood, 1.2));
      box(16, 6, 8, 6, shade(c.wood, 1.2));
      break;
    case 'kitchen-unit':
      box(1, 4, 18, 8, c.wood);
      box(1, 2, 18, 4, c.white);
      box(4, 5, 5, 6, c.dark);
      box(11, 5, 5, 6, c.dark);
      box(8, 1, 4, 2, c.steel);
      break;
    case 'bath-shower':
      box(1, 2, 12, 13, '#cfe4ea');
      outline(1, 2, 12, 13, c.steel);
      box(3, 1, 2, 4, c.steel);
      ellipse(png, ox + 9, oy + 6, 2, 2, c.steel);
      break;
    case 'rug':
      box(1, 3, 24, 10, '#c94f3f');
      box(3, 5, 20, 6, '#d9b44a');
      box(6, 7, 14, 2, '#7ba6a0');
      break;
    case 'lamp-floor':
      box(4, 2, 2, 17, c.dark);
      box(2, 1, 6, 4, '#f2c14e');
      box(1, 18, 8, 2, c.dark);
      break;
    default:
      box(2, 2, 12, 12, c.wood);
  }
}

function buildFurniture() {
  const cell = 32;
  const columns = 6;
  const rows = Math.ceil(FURNITURE.length / columns);
  const png = createCanvas(columns * cell, rows * cell);
  const frames = FURNITURE.map(([id, label, width, height], index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    drawFurniture(png, column * cell, row * cell, id);
    return {
      id,
      label,
      frame: index,
      width,
      height,
      anchor: { x: 16, y: 28 },
      footprint: { width, height },
      collision: id !== 'rug',
      zone:
        id.includes('register') || id.includes('counter') || id.includes('reception')
          ? 'commerce'
          : id.startsWith('bed') || id === 'sofa' || id === 'rug'
            ? 'home'
            : 'institution',
    };
  });
  return { png, frames, columns, rows, cellWidth: cell, cellHeight: cell };
}

const EFFECTS = [
  'rain-a',
  'rain-b',
  'puddle',
  'ripple-a',
  'ripple-b',
  'leaf-a',
  'leaf-b',
  'smoke-a',
  'smoke-b',
  'sparkle',
  'selection-ring',
  'reward-a',
  'reward-b',
  'leaf-pile',
  'soft-shadow',
  'dust',
];

function buildEffects() {
  const cell = 16;
  const columns = 8;
  const rows = 2;
  const png = createCanvas(columns * cell, rows * cell);
  const frames = EFFECTS.map((id, index) => {
    const ox = (index % columns) * cell;
    const oy = Math.floor(index / columns) * cell;
    switch (id) {
      case 'rain-a':
      case 'rain-b':
        for (let i = 0; i < 3; i += 1) {
          const x = id === 'rain-a' ? 3 + i * 4 : 5 + i * 4;
          for (let y = 2 + i * 3; y < 8 + i * 3; y += 1)
            setPixel(png, ox + x, oy + y, '#bfe3f2', 200);
        }
        break;
      case 'puddle':
        ellipse(png, ox + 8, oy + 9, 7, 4, '#5aa5c2', 150);
        ellipse(png, ox + 6, oy + 8, 3, 1.5, '#d8ecf2', 160);
        break;
      case 'ripple-a':
      case 'ripple-b': {
        const radius = id === 'ripple-a' ? 4 : 6;
        for (let x = 0; x < 16; x += 1) {
          for (const y of [8 - radius, 8 + radius]) {
            if (Math.abs(x - 8) <= radius) setPixel(png, ox + x, oy + y, '#d8ecf2', 170);
          }
        }
        break;
      }
      case 'leaf-a':
      case 'leaf-b':
        fillPolygon(
          png,
          [
            [ox + 4, oy + 8],
            [ox + 11, oy + (id === 'leaf-a' ? 4 : 7)],
            [ox + 10, oy + 11],
            [ox + 6, oy + 12],
          ],
          '#5a9b4b',
        );
        setPixel(png, ox + 7, oy + 8, '#86b85f');
        break;
      case 'smoke-a':
      case 'smoke-b':
        ellipse(
          png,
          ox + 8,
          oy + 9,
          id === 'smoke-a' ? 4 : 5,
          id === 'smoke-a' ? 3 : 4,
          '#c9c9c1',
          130,
        );
        ellipse(png, ox + 6, oy + 7, 3, 2, '#e3e3dc', 110);
        break;
      case 'sparkle':
        for (let i = 2; i <= 6; i += 1) {
          setPixel(png, ox + 8, oy + i, '#ffe08a');
          setPixel(png, ox + 8, oy + 15 - i, '#ffe08a');
          setPixel(png, ox + i, oy + 8, '#ffe08a');
          setPixel(png, ox + 15 - i, oy + 8, '#ffe08a');
        }
        setPixel(png, ox + 8, oy + 8, '#fff6d0');
        break;
      case 'selection-ring':
        for (let x = 0; x < 16; x += 1) {
          for (let y = 0; y < 16; y += 1) {
            const d = Math.hypot(x - 7.5, y - 7.5);
            if (d > 6.2 && d < 7.5) setPixel(png, ox + x, oy + y, '#38bdf8', 220);
          }
        }
        break;
      case 'reward-a':
      case 'reward-b':
        ellipse(
          png,
          ox + 8,
          oy + 8,
          id === 'reward-a' ? 5 : 7,
          id === 'reward-a' ? 5 : 7,
          '#f2c14e',
          id === 'reward-a' ? 230 : 120,
        );
        ellipse(png, ox + 8, oy + 8, 3, 3, '#fff6d0');
        break;
      case 'leaf-pile':
        ellipse(png, ox + 8, oy + 10, 6, 3, '#7a5230', 200);
        ellipse(png, ox + 10, oy + 8, 4, 2, '#5a9b4b', 220);
        break;
      case 'soft-shadow':
        ellipse(png, ox + 8, oy + 10, 7, 3, '#000000', 110);
        break;
      case 'dust':
        for (const [x, y] of [
          [4, 10],
          [8, 8],
          [11, 11],
        ])
          ellipse(png, ox + x, oy + y, 2, 1.5, '#d9c39a', 150);
        break;
      default:
        break;
    }
    return { id, frame: index, flags: id === 'soft-shadow' || id === 'dust' ? 'loop' : 'one-shot' };
  });
  return { png, frames, columns, rows, cellWidth: cell, cellHeight: cell };
}

const ICONS = [
  'home',
  'people',
  'chat',
  'world',
  'territory',
  'wallet',
  'inventory',
  'missions',
  'profile',
  'notifications',
  'settings',
  'cup',
  'nem',
  'cup-r',
  'bank',
  'cadeca',
  'transfer',
  'market',
  'taxes',
  'rewards',
  'energy',
  'hunger',
  'mood',
  'reputation',
  'connection',
  'route',
  'destination',
  'phone',
  'door',
  'atm',
  'container',
  'help',
];

function drawIcon(png, ox, oy, id) {
  const box = (x, y, w, h, c, a) => rect(png, ox + x, oy + y, w, h, c, a);
  const line = (x1, y1, x2, y2, c) => {
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
    for (let i = 0; i <= steps; i += 1) {
      const x = Math.round(x1 + ((x2 - x1) * i) / Math.max(1, steps));
      const y = Math.round(y1 + ((y2 - y1) * i) / Math.max(1, steps));
      setPixel(png, ox + x, oy + y, c);
    }
  };
  const ink = '#f4e6c8';
  const gold = '#d9b44a';
  const teal = '#3fb8a8';
  const coral = '#e8764f';
  switch (id) {
    case 'home':
      fillPolygon(
        png,
        [
          [ox + 8, oy + 3],
          [ox + 14, oy + 8],
          [ox + 2, oy + 8],
        ],
        coral,
      );
      box(4, 8, 8, 5, ink);
      box(7, 10, 2, 3, '#5b3824');
      break;
    case 'people':
      ellipse(png, ox + 5, oy + 6, 2, 2, ink);
      ellipse(png, ox + 11, oy + 6, 2, 2, ink);
      box(2, 9, 6, 4, teal);
      box(8, 9, 6, 4, teal);
      break;
    case 'chat':
      box(2, 4, 12, 7, ink);
      fillPolygon(
        png,
        [
          [ox + 4, oy + 11],
          [ox + 8, oy + 11],
          [ox + 4, oy + 14],
        ],
        ink,
      );
      box(4, 6, 2, 2, teal);
      box(7, 6, 2, 2, teal);
      box(10, 6, 2, 2, teal);
      break;
    case 'world':
      ellipse(png, ox + 8, oy + 8, 6, 6, teal);
      box(3, 7, 10, 1, ink);
      box(7, 2, 2, 12, ink);
      break;
    case 'territory':
      fillPolygon(
        png,
        [
          [ox + 8, oy + 2],
          [ox + 14, oy + 6],
          [ox + 11, oy + 13],
          [ox + 5, oy + 13],
          [ox + 2, oy + 6],
        ],
        '#7cb342',
      );
      box(7, 5, 3, 3, ink);
      break;
    case 'wallet':
      box(2, 5, 12, 8, '#9b6b3f');
      box(9, 8, 5, 3, gold);
      box(11, 9, 1, 1, '#5b3824');
      break;
    case 'inventory':
      box(2, 3, 12, 11, '#9b6b3f');
      box(2, 3, 12, 3, '#7b5230');
      box(4, 7, 8, 2, ink);
      box(4, 10, 5, 2, ink);
      break;
    case 'missions':
      outlineRect(png, ox + 3, oy + 2, 10, 12, ink);
      line(5, 6, 6, 8, teal);
      line(6, 8, 9, 4, teal);
      box(9, 9, 3, 1, gold);
      box(9, 11, 3, 1, gold);
      break;
    case 'profile':
      ellipse(png, ox + 8, oy + 5, 3, 3, ink);
      fillPolygon(
        png,
        [
          [ox + 3, oy + 14],
          [ox + 4, oy + 10],
          [ox + 12, oy + 10],
          [ox + 13, oy + 14],
        ],
        teal,
      );
      break;
    case 'notifications':
      fillPolygon(
        png,
        [
          [ox + 8, oy + 3],
          [ox + 12, oy + 7],
          [ox + 12, oy + 11],
          [ox + 4, oy + 11],
          [ox + 4, oy + 7],
        ],
        gold,
      );
      box(7, 12, 2, 2, ink);
      box(7, 1, 2, 2, coral);
      break;
    case 'settings':
      ellipse(png, ox + 8, oy + 8, 5, 5, ink);
      ellipse(png, ox + 8, oy + 8, 2, 2, '#18262b');
      for (const [x, y] of [
        [8, 1],
        [8, 13],
        [1, 8],
        [13, 8],
      ])
        box(x - 1, y - 1, 3, 3, ink);
      break;
    case 'cup':
      ellipse(png, ox + 8, oy + 8, 6, 6, gold);
      box(6, 5, 4, 6, '#5b3824');
      box(7, 6, 2, 4, gold);
      break;
    case 'nem':
      fillPolygon(
        png,
        [
          [ox + 8, oy + 2],
          [ox + 14, oy + 8],
          [ox + 8, oy + 14],
          [ox + 2, oy + 8],
        ],
        teal,
      );
      line(6, 8, 8, 10, ink);
      line(8, 10, 10, 6, ink);
      break;
    case 'cup-r':
      ellipse(png, ox + 8, oy + 8, 6, 6, teal);
      box(6, 5, 4, 6, '#e8e1cf');
      box(7, 6, 2, 4, teal);
      box(11, 4, 3, 2, gold);
      break;
    case 'bank':
      fillPolygon(
        png,
        [
          [ox + 8, oy + 2],
          [ox + 14, oy + 6],
          [ox + 2, oy + 6],
        ],
        ink,
      );
      for (let i = 0; i < 4; i += 1) box(3 + i * 3, 7, 2, 6, ink);
      box(2, 13, 12, 2, ink);
      break;
    case 'cadeca':
      box(2, 4, 12, 9, '#f4e6c8');
      box(4, 6, 3, 2, gold);
      box(9, 6, 3, 2, gold);
      line(5, 11, 11, 8, '#9b6a1f');
      break;
    case 'transfer':
      line(3, 6, 12, 6, teal);
      line(10, 4, 13, 6, teal);
      line(10, 8, 13, 6, teal);
      line(13, 11, 4, 11, gold);
      line(6, 9, 3, 11, gold);
      line(6, 13, 3, 11, gold);
      break;
    case 'market':
      fillPolygon(
        png,
        [
          [ox + 2, oy + 5],
          [ox + 14, oy + 5],
          [ox + 12, oy + 2],
          [ox + 4, oy + 2],
        ],
        coral,
      );
      box(3, 6, 10, 7, ink);
      box(4, 8, 3, 3, teal);
      box(9, 8, 3, 3, gold);
      break;
    case 'taxes':
      box(2, 3, 12, 11, ink);
      box(4, 5, 8, 1, '#5b3824');
      box(4, 8, 8, 1, '#5b3824');
      box(4, 11, 5, 1, '#5b3824');
      box(10, 9, 3, 4, coral);
      break;
    case 'rewards':
      ellipse(png, ox + 8, oy + 9, 5, 5, gold);
      box(5, 4, 6, 3, coral);
      box(7, 2, 2, 3, '#f4e6c8');
      break;
    case 'energy':
      fillPolygon(
        png,
        [
          [ox + 9, oy + 1],
          [ox + 4, oy + 8],
          [ox + 8, oy + 8],
          [ox + 6, oy + 15],
          [ox + 13, oy + 7],
          [ox + 9, oy + 7],
        ],
        gold,
      );
      break;
    case 'hunger':
      ellipse(png, ox + 8, oy + 10, 6, 4, ink);
      box(3, 8, 2, 5, '#e8e1cf');
      box(6, 8, 2, 5, '#e8e1cf');
      box(11, 7, 2, 6, coral);
      break;
    case 'mood':
      ellipse(png, ox + 8, oy + 8, 6, 6, gold);
      box(5, 6, 2, 2, '#5b3824');
      box(9, 6, 2, 2, '#5b3824');
      line(5, 11, 8, 12, '#5b3824');
      line(8, 12, 11, 11, '#5b3824');
      break;
    case 'reputation':
      fillPolygon(
        png,
        [
          [ox + 8, oy + 2],
          [ox + 10, oy + 7],
          [ox + 14, oy + 7],
          [ox + 11, oy + 10],
          [ox + 12, oy + 14],
          [ox + 8, oy + 11],
          [ox + 4, oy + 14],
          [ox + 5, oy + 10],
          [ox + 2, oy + 7],
          [ox + 6, oy + 7],
        ],
        gold,
      );
      break;
    case 'connection':
      box(3, 10, 2, 4, teal);
      box(6, 8, 2, 6, teal);
      box(9, 6, 2, 8, teal);
      box(12, 3, 2, 11, ink);
      break;
    case 'route':
      line(3, 12, 7, 12, teal);
      line(7, 12, 7, 5, teal);
      line(7, 5, 12, 5, teal);
      box(2, 11, 3, 3, gold);
      box(11, 4, 3, 3, coral);
      break;
    case 'destination':
      fillPolygon(
        png,
        [
          [ox + 8, oy + 14],
          [ox + 4, oy + 7],
          [ox + 8, oy + 2],
          [ox + 12, oy + 7],
        ],
        coral,
      );
      ellipse(png, ox + 8, oy + 7, 2, 2, '#f4e6c8');
      break;
    case 'phone':
      box(5, 2, 6, 12, ink);
      box(6, 4, 4, 7, teal);
      box(7, 12, 2, 1, '#5b3824');
      break;
    case 'door':
      box(4, 2, 8, 12, '#9b6b3f');
      outlineRect(png, ox + 4, oy + 2, 8, 12, '#5b3824');
      box(10, 8, 1, 2, gold);
      break;
    case 'atm':
      box(3, 2, 10, 12, '#4d6a5a');
      box(5, 4, 6, 3, teal);
      box(5, 9, 4, 2, ink);
      box(10, 9, 2, 3, gold);
      break;
    case 'container':
      box(3, 5, 10, 8, '#4d7fae');
      box(3, 4, 10, 2, '#3b6a96');
      box(5, 8, 2, 3, ink);
      box(9, 8, 2, 3, ink);
      break;
    case 'help':
      ellipse(png, ox + 8, oy + 8, 6, 6, teal);
      box(7, 4, 3, 5, ink);
      box(8, 9, 1, 2, ink);
      box(7, 12, 2, 2, ink);
      break;
    default:
      box(4, 4, 8, 8, ink);
  }
}

function buildIcons() {
  const cell = 16;
  const columns = 8;
  const rows = 4;
  const png = createCanvas(columns * cell, rows * cell);
  const frames = ICONS.map((id, index) => {
    drawIcon(png, (index % columns) * cell, Math.floor(index / columns) * cell, id);
    return {
      id,
      frame: index,
      usage:
        id.includes('cup') ||
        ['nem', 'bank', 'cadeca', 'transfer', 'market', 'taxes', 'rewards', 'wallet'].includes(id)
          ? 'economy'
          : 'phone-hud',
    };
  });
  return { png, frames, columns, rows, cellWidth: cell, cellHeight: cell };
}

function copyFrame(
  source,
  target,
  sourceColumn,
  sourceRow,
  cellWidth,
  cellHeight,
  targetColumn,
  targetRow,
) {
  copyCell(
    source,
    target,
    sourceColumn * cellWidth,
    sourceRow * cellHeight,
    cellWidth,
    cellHeight,
    targetColumn * cellWidth,
    targetRow * cellHeight,
  );
}

/** Recorta celdas de un atlas en un PNG nuevo, sin repintar el arte. */
function subsetAtlas(source, cellWidth, cellHeight, picks, targetColumns) {
  const targetRows = Math.ceil(picks.length / targetColumns);
  const png = createCanvas(targetColumns * cellWidth, targetRows * cellHeight);
  picks.forEach((pick, index) => {
    copyFrame(
      source,
      png,
      pick.column,
      pick.row,
      cellWidth,
      cellHeight,
      index % targetColumns,
      Math.floor(index / targetColumns),
    );
  });
  return { png, columns: targetColumns, rows: targetRows };
}

/** Subconjunto de un atlas de frames planos (efectos o iconos), remapeando índices. */
function subsetFlatAtlas(atlas, ids, targetColumns) {
  const picks = ids.map((id) => {
    const frame = atlas.frames.find((entry) => entry.id === id);
    if (frame === undefined)
      throw new Error(`frame ausente en ${atlas.frames[0]?.id ?? 'atlas'}: ${id}`);
    return {
      column: frame.frame % atlas.columns,
      row: Math.floor(frame.frame / atlas.columns),
      frame,
    };
  });
  const { png, columns, rows } = subsetAtlas(
    atlas.png,
    atlas.cellWidth,
    atlas.cellHeight,
    picks,
    targetColumns,
  );
  return {
    png,
    columns,
    rows,
    frames: picks.map((pick, index) => ({
      ...pick.frame,
      frame: index,
      row: Math.floor(index / columns),
      column: index % columns,
    })),
  };
}

/** Subconjunto de filas del atlas de ciudadanos, remapeando filas. */
function subsetCitizens(citizens, startRow, rowCount) {
  const png = createCanvas(CITIZEN.columns * CITIZEN.frameWidth, rowCount * CITIZEN.frameHeight);
  for (let row = 0; row < rowCount; row += 1) {
    for (let column = 0; column < CITIZEN.columns; column += 1) {
      copyFrame(
        citizens.png,
        png,
        column,
        startRow + row,
        CITIZEN.frameWidth,
        CITIZEN.frameHeight,
        column,
        row,
      );
    }
  }
  return {
    png,
    columns: CITIZEN.columns,
    rows: rowCount,
    citizens: citizens.citizens
      .slice(startRow, startRow + rowCount)
      .map((citizen, index) => ({ ...citizen, index, row: index })),
  };
}

function characterExtra(overrides = {}) {
  return {
    schema: 'nemesis.character-atlas/1',
    pivot: { x: 8, y: 23 },
    anchor: { x: 0.5, y: 1 },
    footBaselinePx: 23,
    directions: ['south', 'north', 'east', 'west'],
    frameLayout: CITIZEN.frames,
    idleByFacing: { south: 0, north: 23, east: 25, west: 27 },
    idleFramesByFacing: {
      south: [0, 1],
      north: [23, 24],
      east: [25, 26],
      west: [27, 28],
    },
    preparedStates: ['interact', 'sit', 'phone'],
    animations: CITIZEN.animations,
    priorities: { idle: 0, walk: 1, interact: 2, sit: 3, phone: 2 },
    transitions: {
      idle: ['walk', 'interact', 'sit', 'phone'],
      walk: ['idle'],
      interact: ['idle'],
      sit: ['idle'],
      phone: ['idle'],
    },
    events: { interact: 1, phone: 0 },
    ...overrides,
  };
}

function atlasMetadata({
  assetId,
  image,
  cellWidth,
  cellHeight,
  columns,
  rows,
  frames,
  extra = {},
}) {
  return {
    schema: 'nemesis.asset-atlas/1',
    assetId,
    license: {
      id: LICENSE.id,
      version: LICENSE.version,
      file: LICENSE.file,
      scope: LICENSE.scope,
      commercialUse: LICENSE.commercialUse,
      modification: LICENSE.modification,
      embeddedDistribution: LICENSE.embeddedDistribution,
      standaloneRedistribution: LICENSE.standaloneRedistribution,
      thirdPartyReuse: LICENSE.thirdPartyReuse,
      aiTraining: LICENSE.aiTraining,
    },
    image,
    cell: { width: cellWidth, height: cellHeight },
    grid: { columns, rows },
    origin: 'top-left',
    frames,
    ...extra,
  };
}

const generated = [];
const generatedMetadata = new Map();

function recordAsset(spec) {
  generated.push(spec);
}

async function writeAsset({
  id,
  name,
  category,
  description,
  tags,
  relativePath,
  png,
  metadata,
  integrationStatus,
  sceneUsage,
  integrationNotes,
  consumerChecks = [],
  licenseStatus = 'owner-review-required',
  version = 'v002',
}) {
  const saved = savePng(out(relativePath), png);
  let metadataPath = null;
  if (metadata !== null) {
    metadataPath = relativePath.replace(/\.png$/, '.json');
    await saveJson(out(metadataPath), metadata);
    generatedMetadata.set(id, metadata);
  }
  recordAsset({
    id,
    name,
    category,
    description,
    tags: tags ?? [category],
    version,
    width: png.width,
    height: png.height,
    path: relativePath,
    metadataPath,
    format: 'PNG',
    status: 'draft',
    integrationStatus,
    integrationNotes,
    consumerChecks,
    validationStatus: 'validated',
    licenseStatus,
    licenseId: LICENSE.id,
    licenseFile: LICENSE.file,
    embeddedDistribution: true,
    standaloneRedistribution: false,
    distributionReady: false,
    reviewedBy: null,
    reviewedAt: null,
    licenseEvidence: null,
    provider: PRODUCER,
    provenance:
      'Arte original por código determinista (formas y paletas propias del proyecto). Sin descargas ni recursos de terceros.',
    sceneUsage:
      integrationStatus === 'integrated' || integrationStatus === 'partially-integrated'
        ? [...new Set([...sceneUsage, 'apps/web/src/game/assets.ts'])]
        : sceneUsage,
    prompt: description,
    sha256: saved.sha256,
    bytes: saved.bytes,
  });
}

async function main() {
  // Terreno
  const terrain = buildTerrain();
  await writeAsset({
    id: 'terrain-caribbean-v002',
    name: 'Terrenos caribeños con transiciones',
    category: 'tilesets',
    description:
      '15 materiales en celdas de 16x16: 4 centros sin costuras y 16 máscaras de borde/esquina por material. Perfil INLAND; agua/arena/orilla para COASTAL.',
    tags: ['ground', 'autotile', 'inland', 'coastal', '16x16'],
    relativePath: 'assets/generated/tilesets/caribbean-terrain-v002.png',
    png: terrain.png,
    metadata: atlasMetadata({
      assetId: 'terrain-caribbean-v002',
      image: 'caribbean-terrain-v002.png',
      cellWidth: TILE,
      cellHeight: TILE,
      columns: TERRAIN_COLUMNS,
      rows: TERRAIN.length,
      frames: terrain.families.map((family) => ({
        id: family.id,
        row: family.row,
        label: family.label,
      })),
      extra: {
        schema: 'nemesis.terrain-tileset/1',
        tileSize: TILE,
        grid: { columns: TERRAIN_COLUMNS, rows: TERRAIN.length },
        layout:
          '4 variantes de centro (columnas 0-3) + 16 máscaras (columnas 4-19; bit 1=N, 2=E, 4=S, 8=W)',
        families: terrain.families,
        maskBits: { north: 1, east: 2, south: 4, west: 8 },
      },
    }),
    integrationStatus: 'integrated',
    sceneUsage: [
      'apps/web/src/game/territory/drawTerritoryScene.ts',
      'apps/web/src/game/interiors/InteriorScene.ts',
    ],
    integrationNotes:
      'Las 15 familias tienen consumidor real: grass, dirt, sidewalk, curb, asphalt y patio en calles y viviendas; garden y cobblestone en parques y plazas; path en accesos a lugares; commercial-tile en comercios y bodega; hydraulic y shore en la costa; interior-wood en casas y escuela. Todo material deriva de la geometría autoritativa de la escena. El autotiling mantiene centro o máscara 0-15 y capa inferior opaca.',
    consumerChecks: [
      'apps/web/src/game/territory/terrainAutotile.test.ts',
      'apps/web/src/game/territory/assetConsumers.test.ts',
    ],
  });

  const props = buildProps();
  await writeAsset({
    id: 'props-urban-v002',
    name: 'Mobiliario, vegetación y ambiente urbano',
    category: 'props',
    description:
      '32 props originales de 32x48 como máximo, con punto de apoyo, huella y categoría (vegetación, mobiliario, objeto, naturaleza, ambiente).',
    tags: ['props', 'vegetation', 'street-furniture', 'pixel-art'],
    relativePath: 'assets/generated/props/urban-props-v002.png',
    png: props.png,
    metadata: atlasMetadata({
      assetId: 'props-urban-v002',
      image: 'urban-props-v002.png',
      cellWidth: props.cellWidth,
      cellHeight: props.cellHeight,
      columns: props.columns,
      rows: props.rows,
      frames: props.frames,
      extra: { anchor: { x: 16, y: 46 }, origin: 'bottom-center' },
    }),
    integrationStatus: 'integrated',
    sceneUsage: ['apps/web/src/game/territory/drawTerritoryScene.ts'],
    integrationNotes:
      'Los 32 props tienen consumidor real y colocación en el contenido: vegetación, farolas, bancos, papeleras, parada de guagua, señalización, hidrante, fuente, juegos de parque, kiosco, prensa, buzón, tendedera, mesa de dominó, cesta y vallas. decorationSprites define pivote, política de colisión y variante determinista; cada barrio solo declara tipo y coordenada.',
    consumerChecks: [
      'apps/web/src/game/territory/decorationSprites.test.ts',
      'apps/web/src/game/territory/assetConsumers.test.ts',
    ],
  });

  const buildings = buildBuildings();
  await writeAsset({
    id: 'buildings-community-v002',
    name: 'Prefabs compartidos de servicios y vivienda VIS-001',
    category: 'buildings',
    description:
      '23 prefabs originales de 64x64: 15 arquetipos compartidos y 8 diseños de vivienda (cinco categorías VIS-001 ECONOMY, STANDARD, FAMILY, UPPER, LUXURY y tres tipologías adicionales: repartida, portal y escalonada).',
    tags: ['prefabs', 'VIS-001', 'housing', 'buildings'],
    relativePath: 'assets/generated/buildings/community-prefabs-v002.png',
    png: buildings.png,
    metadata: atlasMetadata({
      assetId: 'buildings-community-v002',
      image: 'community-prefabs-v002.png',
      cellWidth: 64,
      cellHeight: 64,
      columns: buildings.columns,
      rows: buildings.rows,
      frames: buildings.frames,
      extra: { origin: 'bottom-center', anchor: { x: 32, y: 62 } },
    }),
    integrationStatus: 'integrated',
    sceneUsage: ['apps/web/src/game/territory/drawTerritoryScene.ts'],
    integrationNotes:
      'Los 23 frames tienen consumidor real en el renderizador: 15 arquetipos VIS-001 y 8 fachadas modulares de vivienda elegidas de forma determinista por id. Las escenas sintéticas del repositorio usan los 15 arquetipos (el barrio piloto, la zona comercial y la costa); las 8 variantes de vivienda se resuelven para cualquier casa y las pruebas ejercitan las 8. Los tres arquetipos añadidos (cafetería, postal y parque) y el hospital están colocados en contenido sintético existente, sin rasgos provinciales ni geografía real inventada.',
    consumerChecks: [
      'apps/web/src/game/territory/assetConsumers.test.ts',
      'apps/web/src/game/assets.test.ts',
    ],
  });

  const citizens = buildCitizens();
  const citizenCore = subsetCitizens(citizens, 0, 6);
  const citizenSpare = subsetCitizens(citizens, 6, 2);
  await writeAsset({
    id: 'characters-citizens-v002',
    name: 'Atlas maestro de ciudadanos con animaciones',
    category: 'characters',
    description:
      'Atlas maestro de 8 ciudadanos diversos con apariencias del catálogo real (16x24 por celda), idle, caminar en 4 direcciones, interactuar, sentarse y teléfono.',
    tags: ['characters', 'npcs', 'animations', '16x24', 'appearance-catalog', 'source-atlas'],
    relativePath: 'assets/generated/characters/citizens-atlas-v002.png',
    png: citizens.png,
    metadata: atlasMetadata({
      assetId: 'characters-citizens-v002',
      image: 'citizens-atlas-v002.png',
      cellWidth: CITIZEN.frameWidth,
      cellHeight: CITIZEN.frameHeight,
      columns: CITIZEN.columns,
      rows: citizens.citizens.length,
      frames: citizens.citizens,
      extra: characterExtra({ sourceAtlas: null, runtimeAtlas: 'characters-citizens-core-v002' }),
    }),
    integrationStatus: 'not-integrated',
    sceneUsage: [],
    integrationNotes:
      'Atlas maestro de autoría con las 8 filas. No se referencia desde apps/web/src/game/assets.ts: el runtime usa characters-citizens-core-v002 (6 filas con NPC asignado) y las filas 7-8 quedan en characters-citizens-spare-v002. Se conserva para trazabilidad y para ampliar el roster sin repintar.',
    consumerChecks: [],
  });

  await writeAsset({
    id: 'characters-citizens-core-v002',
    name: 'Ciudadanos con animaciones (runtime)',
    category: 'characters',
    description:
      '6 ciudadanos con apariencias del catálogo real (16x24 por celda), idle, caminar en 4 direcciones, interactuar, sentarse y teléfono. Es un recorte determinista del atlas maestro.',
    tags: ['characters', 'npcs', 'animations', '16x24', 'runtime'],
    relativePath: 'assets/generated/characters/citizens-atlas-core-v002.png',
    png: citizenCore.png,
    metadata: atlasMetadata({
      assetId: 'characters-citizens-core-v002',
      image: 'citizens-atlas-core-v002.png',
      cellWidth: CITIZEN.frameWidth,
      cellHeight: CITIZEN.frameHeight,
      columns: citizenCore.columns,
      rows: citizenCore.rows,
      frames: citizenCore.citizens,
      extra: characterExtra({
        sourceAtlas: 'characters-citizens-v002',
        consumedRows: citizenCore.rows,
      }),
    }),
    integrationStatus: 'integrated',
    sceneUsage: [
      'apps/web/src/game/actor.ts',
      'apps/web/src/game/NeighborhoodScene.ts',
      'apps/web/src/game/interiors/InteriorScene.ts',
    ],
    integrationNotes:
      'Las 6 filas tienen NPC asignado en FIRST_NEIGHBORHOOD_NPCS y las 29 columnas de cada fila tienen consumidor: idle y walk en cuatro direcciones, interact al usar puertas u objetos, sit durante la siesta confirmada y en NPC con actividad Descansando/Comiendo, y phone al abrir el teléfono. Cada orientación conserva dos poses de reposo propias (columnas 0-1, 23-24, 25-26, 27-28). Las filas 7-8 no tienen NPC y quedan fuera del runtime en characters-citizens-spare-v002.',
    consumerChecks: [
      'apps/web/src/game/actorState.test.ts',
      'apps/web/src/game/territory/assetConsumers.test.ts',
    ],
  });

  await writeAsset({
    id: 'characters-citizens-spare-v002',
    name: 'Ciudadanos sin NPC asignado (draft)',
    category: 'characters',
    description:
      '2 ciudadanos del atlas maestro sin NPC en el roster actual. Preparados para ampliar la población; no se cargan en runtime.',
    tags: ['characters', 'npcs', 'draft', 'future-population'],
    relativePath: 'assets/generated/characters/citizens-atlas-spare-v002.png',
    png: citizenSpare.png,
    metadata: atlasMetadata({
      assetId: 'characters-citizens-spare-v002',
      image: 'citizens-atlas-spare-v002.png',
      cellWidth: CITIZEN.frameWidth,
      cellHeight: CITIZEN.frameHeight,
      columns: citizenSpare.columns,
      rows: citizenSpare.rows,
      frames: citizenSpare.citizens,
      extra: characterExtra({
        sourceAtlas: 'characters-citizens-v002',
        preparedRows: [6, 7],
      }),
    }),
    integrationStatus: 'prepared',
    sceneUsage: [],
    integrationNotes:
      'Filas 7-8 del atlas maestro. No tienen consumidor porque FIRST_NEIGHBORHOOD_NPCS define 6 NPC visibles; pasarán al runtime cuando el contenido añada población con NPC reales. No se referencian desde apps/web/src/game/assets.ts.',
    consumerChecks: [],
  });

  const vehicles = buildVehicles();
  await writeAsset({
    id: 'vehicles-cuban-v001',
    name: 'Vehículos cubanos originales',
    category: 'vehicles',
    description:
      '8 vehículos (almendrón, auto moderno, moto, bicicleta, triciclo, guagua, furgoneta, servicio) en 4 orientaciones, 32x32 por celda.',
    tags: ['vehicles', 'almendron', 'guagua', 'direction'],
    relativePath: 'assets/generated/vehicles/vehicles-v001.png',
    png: vehicles.png,
    metadata: atlasMetadata({
      assetId: 'vehicles-cuban-v001',
      image: 'vehicles-v001.png',
      cellWidth: 32,
      cellHeight: 32,
      columns: vehicles.columns,
      rows: vehicles.rows,
      frames: vehicles.frames,
      extra: { directions: ['south', 'east', 'north', 'west'], anchor: { x: 16, y: 28 } },
    }),
    integrationStatus: 'integrated',
    version: 'v001',
    sceneUsage: ['apps/web/src/game/territory/drawTerritoryScene.ts'],
    integrationNotes:
      'Alcance integrado: decoración estática aparcada. Los 8 modelos y las 4 orientaciones tienen consumidor real en las escenas sintéticas: la variante elige modelo, la calle más cercana decide este/oeste en horizontal y norte/sur en vertical, y el color decide el sentido. Se dibujan con sombra suave y profundidad. No se simula conducción, tráfico ni colisión porque el servidor no modela vehículos; esas mecánicas quedan fuera del alcance de este pack.',
    consumerChecks: [
      'apps/web/src/game/territory/decorationSprites.test.ts',
      'apps/web/src/game/territory/assetConsumers.test.ts',
    ],
  });

  const furniture = buildFurniture();
  await writeAsset({
    id: 'interiors-furniture-v001',
    name: 'Muebles reutilizables de vivienda, comercio e institución',
    category: 'interiors',
    description:
      '24 muebles originales 32x32 con huella, colisión y zona (hogar, comercio, institución).',
    tags: ['interiors', 'furniture', 'home', 'commerce', 'institution'],
    relativePath: 'assets/generated/interiors/furniture-atlas-v001.png',
    png: furniture.png,
    metadata: atlasMetadata({
      assetId: 'interiors-furniture-v001',
      image: 'furniture-atlas-v001.png',
      cellWidth: 32,
      cellHeight: 32,
      columns: furniture.columns,
      rows: furniture.rows,
      frames: furniture.frames,
      extra: { anchor: { x: 16, y: 28 } },
    }),
    integrationStatus: 'integrated',
    version: 'v001',
    sceneUsage: [
      'apps/web/src/game/interiors/InteriorScene.ts',
      'apps/web/src/game/interiors/interiorTemplates.ts',
    ],
    integrationNotes:
      'Los 24 muebles se consumen en cinco plantillas reutilizables (bodega, mercado, consultorio, escuela y casa) con huella, colisión, pivote y profundidad. El atlas se carga de forma perezosa al entrar y se libera al salir; el jugador camina por el interior y las acciones usan contratos existentes (apps del teléfono y siesta).',
    consumerChecks: [
      'apps/web/src/game/interiors/interiorTemplates.test.ts',
      'apps/web/src/game/interiors/assetInteriors.test.ts',
    ],
  });

  const effects = buildEffects();
  const effectRuntimeIds = [
    'ripple-a',
    'ripple-b',
    'leaf-a',
    'leaf-b',
    'sparkle',
    'soft-shadow',
    'dust',
  ];
  const effectFutureIds = effects.frames
    .map((frame) => frame.id)
    .filter((id) => !effectRuntimeIds.includes(id));
  const effectCore = subsetFlatAtlas(effects, effectRuntimeIds, effectRuntimeIds.length);
  const effectFuture = subsetFlatAtlas(effects, effectFutureIds, effectFutureIds.length);
  await writeAsset({
    id: 'effects-ambient-v001',
    name: 'Atlas maestro de efectos ambientales',
    category: 'effects',
    description:
      'Atlas maestro de 16 efectos de 16x16: lluvia, charcos, ondas, hojas, humo, partículas, anillo de selección, recompensa y sombra suave.',
    tags: ['effects', 'weather', 'low-cost', 'accessibility', 'source-atlas'],
    relativePath: 'assets/generated/effects/ambient-fx-v001.png',
    png: effects.png,
    metadata: atlasMetadata({
      assetId: 'effects-ambient-v001',
      image: 'ambient-fx-v001.png',
      cellWidth: 16,
      cellHeight: 16,
      columns: effects.columns,
      rows: effects.rows,
      frames: effects.frames,
      extra: {
        reducedMotion:
          'usable con movimiento reducido eligiendo flags one-shot o desactivando el bucle',
        loopHazards: false,
        sourceAtlas: null,
        runtimeAtlas: 'effects-ambient-core-v001',
      },
    }),
    integrationStatus: 'not-integrated',
    version: 'v001',
    sceneUsage: [],
    integrationNotes:
      'Atlas maestro de autoría con los 16 efectos. No se referencia desde apps/web/src/game/assets.ts: el runtime usa effects-ambient-core-v001 (7 frames con consumidor) y los 9 restantes quedan en effects-ambient-future-v001 hasta que exista una mecánica confirmada.',
    consumerChecks: [],
  });

  await writeAsset({
    id: 'effects-ambient-core-v001',
    name: 'Efectos ambientales en uso (runtime)',
    category: 'effects',
    description:
      '7 efectos de 16x16 con consumidor real: hojas, ondas, polvo, destello y sombra suave. Recorte determinista del atlas maestro.',
    tags: ['effects', 'runtime', 'low-cost', 'accessibility'],
    relativePath: 'assets/generated/effects/ambient-fx-core-v001.png',
    png: effectCore.png,
    metadata: atlasMetadata({
      assetId: 'effects-ambient-core-v001',
      image: 'ambient-fx-core-v001.png',
      cellWidth: 16,
      cellHeight: 16,
      columns: effectCore.columns,
      rows: effectCore.rows,
      frames: effectCore.frames,
      extra: {
        reducedMotion:
          'usable con movimiento reducido eligiendo flags one-shot o desactivando el bucle',
        loopHazards: false,
        sourceAtlas: 'effects-ambient-v001',
        runtimeFrames: effectRuntimeIds,
      },
    }),
    integrationStatus: 'integrated',
    version: 'v001',
    sceneUsage: [
      'apps/web/src/game/territory/drawTerritoryScene.ts',
      'apps/web/src/game/NeighborhoodScene.ts',
    ],
    integrationNotes:
      'Los 7 frames tienen consumidor real: soft-shadow bajo vehículos, leaf-a/leaf-b junto a vegetación, ripple-a/ripple-b si hay mar, dust mientras el personaje camina y sparkle al llegar a un destino confirmado. El plan respeta prefers-reduced-motion y desactiva bucles y partículas cuando está activo; los bucles se limitan a 8 anclas y los one-shot tienen duración corta. Los 9 frames sin mecánica actual quedan fuera del runtime en effects-ambient-future-v001.',
    consumerChecks: [
      'apps/web/src/game/territory/ambientEffects.test.ts',
      'apps/web/src/game/territory/assetConsumers.test.ts',
    ],
  });

  await writeAsset({
    id: 'effects-ambient-future-v001',
    name: 'Efectos ambientales futuros (draft)',
    category: 'effects',
    description:
      '9 efectos de 16x16 sin consumidor actual: lluvia, charco, humo, anillo de selección, recompensa y hojas acumuladas.',
    tags: ['effects', 'draft', 'future-mechanics'],
    relativePath: 'assets/generated/effects/ambient-fx-future-v001.png',
    png: effectFuture.png,
    metadata: atlasMetadata({
      assetId: 'effects-ambient-future-v001',
      image: 'ambient-fx-future-v001.png',
      cellWidth: 16,
      cellHeight: 16,
      columns: effectFuture.columns,
      rows: effectFuture.rows,
      frames: effectFuture.frames,
      extra: {
        reducedMotion:
          'usable con movimiento reducido eligiendo flags one-shot o desactivando el bucle',
        loopHazards: false,
        sourceAtlas: 'effects-ambient-v001',
        preparedFor:
          'clima, humo, recompensa o selección cuando exista una mecánica confirmada por el servidor',
      },
    }),
    integrationStatus: 'prepared',
    version: 'v001',
    sceneUsage: [],
    integrationNotes:
      'Los 9 frames no tienen consumidor porque el juego no modela clima, humo ni recompensa visual. No se referencian desde apps/web/src/game/assets.ts y no se inventa gameplay para justificarlos.',
    consumerChecks: [],
  });

  const icons = buildIcons();
  const iconRuntimeIds = ['door'];
  const iconFutureIds = icons.frames
    .map((frame) => frame.id)
    .filter((id) => !iconRuntimeIds.includes(id));
  const iconCore = subsetFlatAtlas(icons, iconRuntimeIds, iconRuntimeIds.length);
  const iconFuture = subsetFlatAtlas(icons, iconFutureIds, 8);
  await writeAsset({
    id: 'ui-icons-v001',
    name: 'Atlas maestro de iconografía de teléfono, HUD y economía',
    category: 'ui',
    description:
      'Atlas maestro de 32 iconos originales de 16x16: navegación del teléfono, HUD, estado, monedas CUP/NEM/CUP-R, banco, CADECA, transferencias, mercado e impuestos.',
    tags: ['icons', 'ui', 'phone', 'hud', 'economy', 'source-atlas'],
    relativePath: 'assets/generated/ui/icons-v001.png',
    png: icons.png,
    metadata: atlasMetadata({
      assetId: 'ui-icons-v001',
      image: 'icons-v001.png',
      cellWidth: 16,
      cellHeight: 16,
      columns: icons.columns,
      rows: icons.rows,
      frames: icons.frames,
      extra: {
        sizes: [16, 24, 32],
        scaling: 'nearest-neighbor entero',
        textFree: true,
        sourceAtlas: null,
        runtimeAtlas: 'ui-icons-world-v001',
      },
    }),
    integrationStatus: 'not-integrated',
    version: 'v001',
    sceneUsage: [],
    integrationNotes:
      'Atlas maestro de autoría con los 32 iconos. No se referencia desde apps/web/src/game/assets.ts: el runtime usa ui-icons-world-v001 (door) y los 31 iconos de teléfono/HUD/economía quedan en ui-icons-phone-v001 sin duplicar packages/design-system/Icon.tsx.',
    consumerChecks: [],
  });

  await writeAsset({
    id: 'ui-icons-world-v001',
    name: 'Iconos de mundo (runtime)',
    category: 'ui',
    description:
      'Icono door de 16x16 para marcar puertas interactuables en la escena Phaser. Recorte determinista del atlas maestro.',
    tags: ['icons', 'world', 'runtime'],
    relativePath: 'assets/generated/ui/icons-world-v001.png',
    png: iconCore.png,
    metadata: atlasMetadata({
      assetId: 'ui-icons-world-v001',
      image: 'icons-world-v001.png',
      cellWidth: 16,
      cellHeight: 16,
      columns: iconCore.columns,
      rows: iconCore.rows,
      frames: iconCore.frames,
      extra: {
        sizes: [16, 24, 32],
        scaling: 'nearest-neighbor entero',
        textFree: true,
        sourceAtlas: 'ui-icons-v001',
        runtimeFrames: iconRuntimeIds,
      },
    }),
    integrationStatus: 'integrated',
    version: 'v001',
    sceneUsage: ['apps/web/src/game/NeighborhoodScene.ts'],
    integrationNotes:
      'El icono door marca las puertas de los edificios con interior en la escena Phaser y conserva el fallback geométrico si falta el atlas. Es el único icono PNG con consumidor de mundo; la UI React sigue usando packages/design-system/Icon.tsx y no se sustituye.',
    consumerChecks: ['apps/web/src/game/territory/assetConsumers.test.ts'],
  });

  await writeAsset({
    id: 'ui-icons-phone-v001',
    name: 'Iconos de teléfono, HUD y economía (draft)',
    category: 'ui',
    description:
      '31 iconos de 16x16 para teléfono, HUD, estado y economía. Sin consumidor runtime mientras la UI React use packages/design-system/Icon.tsx.',
    tags: ['icons', 'ui', 'draft', 'design-system'],
    relativePath: 'assets/generated/ui/icons-phone-v001.png',
    png: iconFuture.png,
    metadata: atlasMetadata({
      assetId: 'ui-icons-phone-v001',
      image: 'icons-phone-v001.png',
      cellWidth: 16,
      cellHeight: 16,
      columns: iconFuture.columns,
      rows: iconFuture.rows,
      frames: iconFuture.frames,
      extra: {
        sizes: [16, 24, 32],
        scaling: 'nearest-neighbor entero',
        textFree: true,
        sourceAtlas: 'ui-icons-v001',
        designSystem: 'packages/design-system/Icon.tsx',
        preparedFor: 'UI React de teléfono/HUD/economía si el sistema de diseño adopta el atlas',
      },
    }),
    integrationStatus: 'prepared',
    version: 'v001',
    sceneUsage: [],
    integrationNotes:
      'Los 31 iconos no tienen consumidor PNG porque packages/design-system/Icon.tsx es la autoridad visual de la UI React. No se referencian desde apps/web/src/game/assets.ts y no se duplica el sistema de diseño.',
    consumerChecks: [],
  });

  await mergeCatalog();
  console.log(`PRODUCED ${generated.length} asset atlases.`);
  for (const asset of generated) {
    console.log(
      `- ${asset.id}: ${asset.width}x${asset.height} ${asset.sha256.slice(0, 12)} (${asset.integrationStatus})`,
    );
  }
}

async function mergeCatalog() {
  const manifestPath = out('tools/assets-gallery/manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const legacy = manifest.assets.filter((asset) => !generated.some((item) => item.id === asset.id));
  manifest.schema = 'nemesis.assets-gallery/2';
  manifest.title = 'NEMESIS CUBA - Catálogo de producción';
  manifest.updatedAt = '2026-12-30';
  manifest.policy = {
    licenseId: LICENSE.id,
    licenseFile: LICENSE.file,
    distributionMode: 'embedded-in-official-game-only',
    standaloneRedistributionAllowed: false,
    distributionReady: false,
    requireOwnerReview: true,
    technicalValidationIsNotLegalApproval: true,
    rightsAuthorizationRecord: OWNER_RIGHTS_FILE,
    rightsAuthorizationId: 'NEMESIS-ASSET-RIGHTS-2026-12-30-02',
  };
  const legacyWithLicense = legacy.map((asset) => ({
    ...asset,
    licenseId: LICENSE.id,
    licenseFile: LICENSE.file,
    embeddedDistribution: true,
    standaloneRedistribution: false,
    distributionReady: false,
    reviewedBy: null,
    reviewedAt: null,
    licenseEvidence: null,
  }));
  manifest.assets = [...legacyWithLicense, ...generated];
  // La aceptación visual del titular vive en owner-approvals.json y se
  // reaplica por hash y procedencia: sobrevive a una regeneración idéntica y
  // se invalida si cambia el archivo o su procedencia. No aprueba derechos ni
  // cambia estados legales o de integración.
  syncOwnerVisualReview({ manifest, registry: { assets: [] }, root });

  const registryPath = out('tools/world-content/content/assets/registry.json');
  const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
  const preserved = registry.assets.filter(
    (asset) => !generated.some((item) => item.id === asset.assetId),
  );
  const newRecords = generated.map((asset) => ({
    assetId: asset.id,
    kind: 'sprite-sheet',
    author: 'NÉMESIS CUBA',
    originUrl: 'https://github.com/Lean031110/NEMESIS_Cuba',
    license: { ...LICENSE },
    file: asset.path,
    sha256: asset.sha256,
    status: 'draft',
    licenseStatus: 'owner-review-required',
    distributionReady: false,
    reviewedBy: null,
    reviewedAt: null,
    licenseEvidence: null,
    integrationStatus: asset.integrationStatus,
    validationStatus: asset.validationStatus,
    note: `${asset.description} Arte original por código determinista. Estado: ${asset.integrationStatus}.`,
  }));
  const preservedWithLicense = preserved.map((asset) => {
    const fromManifest = manifest.assets.find((entry) => entry.id === asset.assetId);
    return {
      ...asset,
      license: { ...LICENSE },
      licenseStatus: asset.licenseStatus ?? 'owner-review-required',
      distributionReady: asset.distributionReady ?? false,
      reviewedBy: asset.reviewedBy ?? null,
      reviewedAt: asset.reviewedAt ?? null,
      licenseEvidence: asset.licenseEvidence ?? null,
      ...(fromManifest?.integrationStatus !== undefined
        ? { integrationStatus: fromManifest.integrationStatus }
        : {}),
      ...(fromManifest?.validationStatus !== undefined
        ? { validationStatus: fromManifest.validationStatus }
        : {}),
    };
  });
  registry.assets = [...preservedWithLicense, ...newRecords];
  syncOwnerVisualReview({ manifest, registry, root });
  const actualHashes = new Map(manifest.assets.map((asset) => [asset.id, asset.sha256]));
  const rightsWarnings = syncOwnerRightsAuthorization({
    manifest,
    registry,
    actualHashes,
    metadataById: generatedMetadata,
    producerSource: readFileSync(fileURLToPath(import.meta.url), 'utf8'),
  });
  for (const warning of rightsWarnings) console.warn('ASSET RIGHTS ' + warning);
  registry.notice =
    `Los assets originales del proyecto se rigen por ${LICENSE.id}. ` +
    'La distribución comercial solo se permite integrada en el juego oficial; la ' +
    'redistribución independiente y la reutilización en otros proyectos están prohibidas. ' +
    'Los grants del titular se verifican por ruta, formato, SHA-256, proveedor y procedencia; ' +
    'no abren automáticamente el gate de distribución. Los assets de terceros conservan ' +
    'sus licencias originales.';
  await saveJson(manifestPath, manifest);
  await saveJson(registryPath, registry);
}

await main();
