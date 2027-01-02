/**
 * Composición de prueba con recursos de varias categorías.
 *
 * Sirve para detectar incoherencias que un validador no ve: escala, sombra,
 * paleta y ancla entre terreno, edificios y vegetación. Todo es placeholder
 * determinista; la composición no aprueba arte.
 */
import { createImage, blitImage } from './png.mjs';
import { createRng, mixSeed } from './rng.mjs';
import { generateTerrainTile } from './terrain.mjs';
import { generateVegetation } from './vegetation.mjs';
import { buildBuilding } from './building.mjs';

export const SHOWCASE_FORMAT = 'nemesis.showcase/1';
export const TILE_PX = 16;
export const SHOWCASE_SIZE = Object.freeze({ width: 384, height: 256 });

const BUILDINGS = Object.freeze([
  {
    building_type: 'residential',
    class: 'FAMILY',
    architecture: 'cuban_colonial',
    floors: 2,
    roof: 'red_tiles',
    wall_palette: 'warm_cuban',
    balcony: true,
    door: 'wood',
    windows: 'colonial_shutters',
    decor: ['plants'],
  },
  {
    building_type: 'commercial',
    class: 'STANDARD',
    architecture: 'cuban_modern',
    floors: 3,
    roof: 'flat_terrace',
    wall_palette: 'cool_colonial',
    balcony: false,
    door: 'double',
    windows: 'modern',
    decor: ['awning', 'sign'],
  },
  {
    building_type: 'residential',
    class: 'ECONOMY',
    architecture: 'rural_bungalow',
    floors: 1,
    roof: 'zinc_sheet',
    wall_palette: 'ocres',
    balcony: false,
    door: 'wood',
    windows: 'colonial_shutters',
    decor: ['plants'],
  },
]);

/**
 * Compone el tinte ambiental como lo hace Phaser: rectángulo de color con alfa
 * sobre el mundo. No multiplica canales, así que la muestra nocturna coincide
 * con la capa real de `NeighborhoodScene`.
 */
export function compositeAmbient(image, { color, alpha } = {}) {
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
    throw new Error(`color ambiental inválido: ${String(color)}`);
  }
  if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1) {
    throw new Error('alpha ambiental fuera de rango');
  }
  const source = [1, 3, 5].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16));
  const output = createImage(image.width, image.height);
  for (let index = 0; index < image.data.length; index += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      output.data[index + channel] = Math.round(
        image.data[index + channel] * (1 - alpha) + source[channel] * alpha,
      );
    }
    output.data[index + 3] = image.data[index + 3];
  }
  return output;
}

function groundTile(material, variant, seed) {
  return generateTerrainTile({ material, variant, tilePx: TILE_PX, seed });
}

function paintGround(image, seed) {
  const rng = createRng(mixSeed(seed, 'ground'));
  const columns = image.width / TILE_PX;
  const rows = image.height / TILE_PX;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      let material = 'grass';
      if (row === 8 || row === 9) material = 'asphalt';
      if (row === 7 || row === 10) material = 'pavement';
      if (row >= 4 && row <= 6 && column >= 18) material = 'tiles';
      const tile = groundTile(material, Math.floor(rng.next() * 4), seed);
      blitImage(image, tile, column * TILE_PX, row * TILE_PX);
    }
  }
}

export function buildShowcase({ seed = 'nemesis-showcase', ambient = null } = {}) {
  const image = createImage(SHOWCASE_SIZE.width, SHOWCASE_SIZE.height);
  paintGround(image, seed);
  const placements = [];

  const place = (id, sprite, anchor, x, y, category) => {
    const left = Math.round(x - anchor[0]);
    const top = Math.round(y - anchor[1]);
    blitImage(image, sprite, left, top);
    placements.push({
      id,
      category,
      depth: y,
      x: left,
      y: top,
      width: sprite.width,
      height: sprite.height,
    });
  };

  BUILDINGS.forEach((config, index) => {
    const building = buildBuilding(config, { seed: mixSeed(seed, `building-${index}`) });
    if (!building.ok) throw new Error(`edificio de muestra inválido: ${index}`);
    const x = 56 + index * 112;
    place(
      `building_${index}_${config.class.toLowerCase()}`,
      building.image,
      building.anchor,
      x,
      128,
      'building',
    );
  });

  const vegetation = [
    { kind: 'palm', x: 28, y: 208 },
    { kind: 'tree', x: 96, y: 214 },
    { kind: 'bush', x: 150, y: 200 },
    { kind: 'flowers', x: 182, y: 206 },
    { kind: 'ornamental', x: 214, y: 212 },
    { kind: 'crop', x: 268, y: 204 },
    { kind: 'grass', x: 302, y: 222 },
    { kind: 'tree', x: 344, y: 216 },
  ];
  vegetation.forEach((entry, index) => {
    const sprite = generateVegetation({
      kind: entry.kind,
      variant: index % 3,
      seed: mixSeed(seed, `veg-${index}`),
    });
    place(
      `vegetation_${entry.kind}_${index}`,
      sprite.image,
      [Math.floor(sprite.image.width / 2), sprite.image.height],
      entry.x,
      entry.y,
      'vegetation',
    );
  });

  placements.sort((left, right) => left.depth - right.depth || left.id.localeCompare(right.id));
  return {
    format: SHOWCASE_FORMAT,
    seed,
    size: { ...SHOWCASE_SIZE },
    tilePx: TILE_PX,
    placements,
    image,
    nightImage: ambient === null ? null : compositeAmbient(image, ambient),
  };
}
