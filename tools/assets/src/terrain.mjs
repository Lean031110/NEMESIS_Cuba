/**
 * Generador procedural de terreno.
 *
 * Sustituye provisionalmente texturas que Krea entregará como arte final. El
 * resultado es determinista, tileable y sin suavizado:
 * - Cada píxel se deriva de una semilla y de una función hash periódica, así
 *   que el borde derecho encaja con el izquierdo sin costuras.
 * - El tramado es ordenado (matriz de Bayer), nunca ruido aleatorio por frame
 *   ni gradientes interpolados.
 * - Los materiales y su paleta viven en `palette.mjs` (provisional, TEST_ONLY).
 */
import { fbm } from './rng.mjs';
import { WORLD_PALETTE, hexToRgb } from './palette.mjs';
import { createImage, setPixel } from './png.mjs';

export const TERRAIN_MATERIALS = Object.freeze([
  'grass',
  'dirt',
  'mud',
  'sand',
  'gravel',
  'asphalt',
  'pavement',
  'tiles',
]);

/** Color base y acentos por material. Todos los valores salen de la paleta. */
const MATERIAL_COLORS = Object.freeze({
  grass: {
    base: WORLD_PALETTE.vegetation[2],
    dark: WORLD_PALETTE.vegetation[1],
    light: WORLD_PALETTE.vegetation[3],
    accent: WORLD_PALETTE.vegetation[4],
  },
  dirt: {
    base: WORLD_PALETTE.soil[1],
    dark: WORLD_PALETTE.soil[0],
    light: WORLD_PALETTE.soil[2],
    accent: WORLD_PALETTE.soil[3],
  },
  mud: {
    base: WORLD_PALETTE.soil[0],
    dark: WORLD_PALETTE.shadowPetrol[0],
    light: WORLD_PALETTE.soil[1],
    accent: WORLD_PALETTE.soil[2],
  },
  sand: {
    base: WORLD_PALETTE.sand[1],
    dark: WORLD_PALETTE.sand[0],
    light: WORLD_PALETTE.sand[2],
    accent: WORLD_PALETTE.cream[1],
  },
  gravel: {
    base: WORLD_PALETTE.stone[1],
    dark: WORLD_PALETTE.stone[0],
    light: WORLD_PALETTE.stone[2],
    accent: WORLD_PALETTE.stone[3],
  },
  asphalt: {
    base: WORLD_PALETTE.asphalt[1],
    dark: WORLD_PALETTE.asphalt[0],
    light: WORLD_PALETTE.asphalt[2],
    accent: WORLD_PALETTE.asphalt[3],
  },
  pavement: {
    base: WORLD_PALETTE.stone[2],
    dark: WORLD_PALETTE.stone[1],
    light: WORLD_PALETTE.stone[3],
    accent: WORLD_PALETTE.cream[2],
  },
  tiles: {
    base: WORLD_PALETTE.cream[1],
    dark: WORLD_PALETTE.cream[2],
    light: WORLD_PALETTE.white[0],
    accent: WORLD_PALETTE.turquoise[2],
  },
});

const BAYER_4 = Object.freeze([
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]);

function bayer(x, y) {
  return (BAYER_4[y % 4][x % 4] + 0.5) / 16;
}

function rgb(hex) {
  return [...hexToRgb(hex), 255];
}

/** Hash periódico: garantiza que el tile encaje consigo mismo. */
function tileHash(x, y, period, seed) {
  const wrapped = ((x % period) + period) % period;
  const wrappedY = ((y % period) + period) % period;
  return fbm(wrapped / 4, wrappedY / 4, seed, 2);
}

/**
 * Genera un tile de terreno del material indicado.
 *
 * @param {{material:string, variant?:number, tilePx?:number, seed?:string|number}} options
 */
export function generateTerrainTile(options = {}) {
  const material = options.material ?? 'grass';
  const variant = options.variant ?? 0;
  const tilePx = options.tilePx ?? 16;
  if (!TERRAIN_MATERIALS.includes(material)) {
    throw new Error(`material de terreno desconocido: ${material}`);
  }
  if (!Number.isInteger(tilePx) || tilePx < 8 || tilePx > 128) {
    throw new Error('tilePx debe ser un entero entre 8 y 128');
  }
  const colors = MATERIAL_COLORS[material];
  const seed = `${options.seed ?? 'nemesis-terrain'}:${material}:${variant}`;
  const image = createImage(tilePx, tilePx, rgb(colors.base));
  const base = rgb(colors.base);
  const dark = rgb(colors.dark);
  const light = rgb(colors.light);
  const accent = rgb(colors.accent);

  for (let y = 0; y < tilePx; y += 1) {
    for (let x = 0; x < tilePx; x += 1) {
      const noise = tileHash(x, y, tilePx, seed);
      const threshold = bayer(x, y);
      let color = base;
      if (noise + (threshold - 0.5) * 0.18 > 0.62) color = light;
      else if (noise + (threshold - 0.5) * 0.18 < 0.38) color = dark;
      setPixel(image, x, y, color);
    }
  }

  addMaterialDetail(image, material, tilePx, seed, { dark, light, accent });
  return image;
}

function addMaterialDetail(image, material, tilePx, seed, colors) {
  const scaled = (value) => Math.max(1, Math.round((value * tilePx) / 16));
  switch (material) {
    case 'grass': {
      const blades = scaled(7);
      for (let index = 0; index < blades; index += 1) {
        const x = Math.floor(tileHash(index, 3, tilePx, `${seed}:bx`) * tilePx);
        const y = Math.floor(tileHash(index, 9, tilePx, `${seed}:by`) * tilePx);
        setPixel(image, x, y, colors.accent);
        setPixel(image, x, (y + 1) % tilePx, colors.light);
      }
      break;
    }
    case 'gravel': {
      const pebbles = scaled(8);
      for (let index = 0; index < pebbles; index += 1) {
        const x = Math.floor(tileHash(index, 21, tilePx, `${seed}:px`) * tilePx);
        const y = Math.floor(tileHash(index, 22, tilePx, `${seed}:py`) * tilePx);
        setPixel(image, x, y, colors.light);
        setPixel(image, (x + 1) % tilePx, y, colors.dark);
      }
      break;
    }
    case 'asphalt': {
      const cracks = scaled(3);
      for (let index = 0; index < cracks; index += 1) {
        let x = Math.floor(tileHash(index, 31, tilePx, `${seed}:cx`) * tilePx);
        let y = Math.floor(tileHash(index, 32, tilePx, `${seed}:cy`) * tilePx);
        for (let step = 0; step < scaled(4); step += 1) {
          setPixel(image, x, y, colors.light);
          x = (x + (step % 2 === 0 ? 1 : 0)) % tilePx;
          y = (y + 1) % tilePx;
        }
      }
      break;
    }
    case 'pavement': {
      const slab = scaled(8);
      for (let index = 0; index < tilePx; index += 1) {
        setPixel(image, index, 0, colors.dark);
        setPixel(image, 0, index, colors.dark);
        if (index % slab === 0) {
          for (let other = 0; other < tilePx; other += 1) {
            setPixel(image, other, index, colors.dark);
            setPixel(image, index, other, colors.dark);
          }
        }
      }
      setPixel(image, 1, 1, colors.light);
      break;
    }
    case 'tiles': {
      const cell = scaled(8);
      for (let y = 0; y < tilePx; y += 1) {
        for (let x = 0; x < tilePx; x += 1) {
          const check = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0;
          if (x % cell === 0 || y % cell === 0) {
            setPixel(image, x, y, colors.dark);
          } else if (!check && (x + y) % 7 === 0) {
            setPixel(image, x, y, colors.accent);
          }
        }
      }
      break;
    }
    case 'sand': {
      for (let index = 0; index < scaled(5); index += 1) {
        const x = Math.floor(tileHash(index, 41, tilePx, `${seed}:sx`) * tilePx);
        const y = Math.floor(tileHash(index, 42, tilePx, `${seed}:sy`) * tilePx);
        setPixel(image, x, y, colors.accent);
      }
      break;
    }
    case 'dirt':
    case 'mud': {
      for (let index = 0; index < scaled(4); index += 1) {
        const x = Math.floor(tileHash(index, 51, tilePx, `${seed}:dx`) * tilePx);
        const y = Math.floor(tileHash(index, 52, tilePx, `${seed}:dy`) * tilePx);
        setPixel(image, x, y, colors.dark);
      }
      break;
    }
    default:
      break;
  }
}

/** Set de variantes de un material. */
export function generateTerrainVariants({ material, variants = 4, tilePx = 16, seed } = {}) {
  return Array.from({ length: variants }, (_, variant) => ({
    material,
    variant,
    image: generateTerrainTile({ material, variant, tilePx, seed }),
  }));
}

/** Máscara de 4 bits con los vecinos que comparten material. */
export function maskFromNeighbors({ north = false, east = false, south = false, west = false }) {
  return (north ? 1 : 0) | (east ? 2 : 0) | (south ? 4 : 0) | (west ? 8 : 0);
}

export const TRANSITION_MASKS = Object.freeze(Array.from({ length: 16 }, (_, mask) => mask));

function maskSides(mask) {
  return {
    north: (mask & 1) !== 0,
    east: (mask & 2) !== 0,
    south: (mask & 4) !== 0,
    west: (mask & 8) !== 0,
  };
}

/**
 * Transición tile-a-tile con tramado ordenado.
 *
 * Se entrega como capa transparente que se dibuja encima del terreno destino.
 * El borde es irregular (no una línea recta) y el alfa es binario (0 o 255),
 * coherente con el pixel art duro del proyecto.
 */
export function generateTransition({
  from = 'grass',
  to = 'dirt',
  mask = 0,
  tilePx = 16,
  seed,
} = {}) {
  if (!TERRAIN_MATERIALS.includes(from) || !TERRAIN_MATERIALS.includes(to)) {
    throw new Error(`material de transición desconocido: ${from} -> ${to}`);
  }
  if (!Number.isInteger(mask) || mask < 0 || mask > 15) {
    throw new Error('mask debe ser un entero entre 0 y 15');
  }
  const sides = maskSides(mask);
  const colors = MATERIAL_COLORS[to];
  const band = Math.max(3, Math.round(tilePx / 4));
  const image = createImage(tilePx, tilePx);
  const seedKey = `${seed ?? 'nemesis-terrain'}:${from}:${to}:${mask}`;
  for (let y = 0; y < tilePx; y += 1) {
    for (let x = 0; x < tilePx; x += 1) {
      let depth = Number.POSITIVE_INFINITY;
      if (sides.north) depth = Math.min(depth, y);
      if (sides.south) depth = Math.min(depth, tilePx - 1 - y);
      if (sides.west) depth = Math.min(depth, x);
      if (sides.east) depth = Math.min(depth, tilePx - 1 - x);
      if (!Number.isFinite(depth)) continue;
      const wobble = (tileHash(x, y, tilePx, seedKey) - 0.5) * 2;
      const reach = depth + wobble;
      const threshold = band + (bayer(x, y) - 0.5) * 1.5;
      if (reach <= threshold) {
        const shade =
          tileHash(x + 5, y + 7, tilePx, `${seedKey}:shade`) > 0.5 ? colors.base : colors.dark;
        setPixel(image, x, y, rgb(shade));
      }
    }
  }
  return image;
}

/**
 * Conjunto completo de terreno: variantes y transiciones.
 *
 * `tileset` describe cómo reensamblar los tiles en un atlas de Phaser sin
 * ambigüedad (celda, columnas, orden).
 */
export function buildTerrainSet(options = {}) {
  const materials = options.materials ?? TERRAIN_MATERIALS;
  const variants = options.variants ?? 4;
  const tilePx = options.tilePx ?? 16;
  const seed = options.seed ?? 'nemesis-terrain';
  const tiles = materials.flatMap((material) =>
    generateTerrainVariants({ material, variants, tilePx, seed }),
  );
  const transitions = [];
  for (const from of materials) {
    for (const to of materials) {
      if (from === to) continue;
      for (const mask of TRANSITION_MASKS) {
        transitions.push({
          from,
          to,
          mask,
          image: generateTransition({ from, to, mask, tilePx, seed }),
        });
      }
    }
  }
  return {
    format: 'nemesis.terrain-set/1',
    seed: String(seed),
    tilePx,
    variants,
    materials: [...materials],
    tiles,
    transitions,
    tileset: {
      columns: variants,
      rows: materials.length,
      order: 'rows=materials, columns=variants',
      tilePx,
    },
  };
}
