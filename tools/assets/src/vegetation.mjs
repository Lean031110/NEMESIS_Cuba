/**
 * Generador procedural de vegetación.
 *
 * Produce variaciones controladas de árboles, palmeras, arbustos, flores,
 * césped, cultivos y plantas ornamentales combinando módulos geométricos y
 * paletas. No intenta sustituir el arte final de Krea: estos sprites son
 * placeholders deterministas con ancla en la base (los pies), listos para el
 * mismo pipeline de normalización que una entrega externa.
 *
 * Convención de ancla: centro inferior del lienzo. Se calcula a partir de las
 * dimensiones, no se inventa por recurso. La huella de ocupación es 1×1 celda
 * porque toda la vegetación se apoya en un único tile de suelo.
 */
import { createRng, mixSeed } from './rng.mjs';
import { WORLD_PALETTE, hexToRgb } from './palette.mjs';
import { createImage, fillRect, getPixel, setPixel } from './png.mjs';

export const VEGETATION_KINDS = Object.freeze([
  'tree',
  'palm',
  'bush',
  'flowers',
  'grass',
  'crop',
  'ornamental',
]);

/** Lienzos por tipo. Mantener el tamaño fijo evita saltos de ancla. */
const SIZES = Object.freeze({
  tree: { width: 28, height: 34 },
  palm: { width: 24, height: 36 },
  bush: { width: 18, height: 16 },
  flowers: { width: 12, height: 12 },
  grass: { width: 16, height: 11 },
  crop: { width: 16, height: 18 },
  ornamental: { width: 14, height: 21 },
});

function rgba(hex, alpha = 255) {
  return [...hexToRgb(hex), alpha];
}

function line(image, x0, y0, x1, y1, color) {
  let dx = Math.abs(x1 - x0);
  let dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    setPixel(image, x, y, color);
    if (x === x1 && y === y1) break;
    const doubled = error * 2;
    if (doubled >= dy) {
      error += dy;
      x += sx;
    }
    if (doubled <= dx) {
      error += dx;
      y += sy;
    }
  }
}

function filledEllipse(image, centerX, centerY, radiusX, radiusY, color) {
  for (let y = -radiusY; y <= radiusY; y += 1) {
    for (let x = -radiusX; x <= radiusX; x += 1) {
      if ((x * x) / (radiusX * radiusX) + (y * y) / (radiusY * radiusY) > 1) continue;
      setPixel(image, centerX + x, centerY + y, color);
    }
  }
}

function outlinedEllipse(image, centerX, centerY, radiusX, radiusY, fill, outline) {
  filledEllipse(image, centerX, centerY, radiusX + 1, radiusY + 1, outline);
  filledEllipse(image, centerX, centerY, radiusX, radiusY, fill);
  for (let y = -radiusY; y <= radiusY; y += 1) {
    for (let x = -radiusX; x <= radiusX; x += 1) {
      if ((x * x) / (radiusX * radiusX) + (y * y) / (radiusY * radiusY) > 1) continue;
      // Sombra inferior derecha sin degradado: un solo tono oscuro.
      if (x + y > radiusX * 0.55) setPixel(image, centerX + x, centerY + y, outline);
    }
  }
  void fill;
}

function trunk(image, baseX, baseY, height, width, dark, mid) {
  for (let step = 0; step < height; step += 1) {
    const offset = Math.round(Math.sin(step / 9) * 1.2);
    fillRect(image, baseX + offset, baseY - step, width, 1, step % 4 === 0 ? dark : mid);
  }
}

const PALETTE = Object.freeze({
  leafDark: WORLD_PALETTE.vegetation[0],
  leafMid: WORLD_PALETTE.vegetation[2],
  leafLight: WORLD_PALETTE.vegetation[4],
  leafLime: WORLD_PALETTE.vegetation[5],
  trunkDark: WORLD_PALETTE.soil[0],
  trunkMid: WORLD_PALETTE.soil[2],
  petalCoral: WORLD_PALETTE.coral[3],
  petalGold: WORLD_PALETTE.agedGold[2],
  petalPink: WORLD_PALETTE.colonialPink[1],
  petalWhite: WORLD_PALETTE.white[1],
  pot: WORLD_PALETTE.terracotta[2],
  potDark: WORLD_PALETTE.terracotta[1],
  crop: WORLD_PALETTE.vegetation[3],
  outline: WORLD_PALETTE.shadowPetrol[1],
});

function drawTree(image, rng) {
  const { width, height } = image;
  const baseX = Math.floor(width / 2);
  trunk(
    image,
    baseX,
    height - 1,
    Math.floor(height * 0.45),
    2,
    rgba(PALETTE.trunkDark),
    rgba(PALETTE.trunkMid),
  );
  const canopyY = height - Math.floor(height * 0.55);
  const radiusX = rng.range(6, 9);
  const radiusY = rng.range(5, 7);
  outlinedEllipse(
    image,
    baseX,
    canopyY,
    radiusX,
    radiusY,
    rgba(PALETTE.leafMid),
    rgba(PALETTE.leafDark),
  );
  // Manchas de luz deterministas, sin suavizado.
  const dots = rng.range(4, 8);
  for (let index = 0; index < dots; index += 1) {
    const x = baseX + rng.range(-radiusX + 1, radiusX - 1);
    const y = canopyY + rng.range(-radiusY + 1, radiusY - 1);
    setPixel(image, x, y, rgba(index % 3 === 0 ? PALETTE.leafLime : PALETTE.leafLight));
  }
}

function drawPalm(image, rng) {
  const { width, height } = image;
  const baseX = Math.floor(width / 2);
  const trunkHeight = Math.floor(height * 0.68);
  for (let step = 0; step < trunkHeight; step += 1) {
    const offset = Math.round(Math.sin((step / trunkHeight) * Math.PI * 0.9) * 2);
    setPixel(image, baseX + offset, height - 1 - step, rgba(PALETTE.trunkMid));
    if (step % 5 === 0)
      setPixel(image, baseX + offset - 1, height - 1 - step, rgba(PALETTE.trunkDark));
  }
  const crownX = baseX + Math.round(Math.sin(Math.PI * 0.9) * 2);
  const crownY = height - 1 - trunkHeight;
  const fronds = rng.range(5, 7);
  for (let index = 0; index < fronds; index += 1) {
    const angle = (Math.PI * 2 * index) / fronds + rng.range(-8, 8) / 100;
    const length = rng.range(5, 8);
    const tipX = crownX + Math.round(Math.cos(angle) * length);
    const tipY = crownY + Math.round(Math.sin(angle) * length * 0.7);
    line(image, crownX, crownY, tipX, tipY, rgba(PALETTE.leafMid));
    line(image, crownX, crownY + 1, tipX, tipY + 1, rgba(PALETTE.leafDark));
    setPixel(image, tipX, tipY, rgba(PALETTE.leafLight));
  }
  setPixel(image, crownX, crownY, rgba(PALETTE.leafLime));
  setPixel(image, crownX - 1, crownY + 1, rgba(PALETTE.trunkDark));
  setPixel(image, crownX + 1, crownY + 1, rgba(PALETTE.trunkDark));
}

function drawBush(image, rng) {
  const { width, height } = image;
  const baseX = Math.floor(width / 2);
  outlinedEllipse(
    image,
    baseX,
    height - 5,
    rng.range(5, 7),
    rng.range(3, 5),
    rgba(PALETTE.leafMid),
    rgba(PALETTE.leafDark),
  );
  outlinedEllipse(
    image,
    baseX - 4,
    height - 4,
    rng.range(3, 4),
    rng.range(2, 3),
    rgba(PALETTE.leafLight),
    rgba(PALETTE.leafDark),
  );
  for (let index = 0; index < 3; index += 1) {
    setPixel(
      image,
      baseX + rng.range(-4, 4),
      height - 5 + rng.range(-2, 2),
      rgba(index === 0 ? PALETTE.petalCoral : PALETTE.leafLime),
    );
  }
}

function drawFlowers(image, rng) {
  const { width, height } = image;
  const stems = rng.range(2, 3);
  for (let index = 0; index < stems; index += 1) {
    const x = 2 + Math.floor((index + 0.5) * ((width - 4) / stems));
    const stemTop = rng.range(3, 5);
    line(image, x, height - 2, x, stemTop, rgba(PALETTE.leafDark));
    setPixel(image, x - 1, height - 4, rgba(PALETTE.leafMid));
    const petal = [PALETTE.petalCoral, PALETTE.petalGold, PALETTE.petalPink, PALETTE.petalWhite][
      (index + rng.int(4)) % 4
    ];
    setPixel(image, x, stemTop - 1, rgba(petal));
    setPixel(image, x - 1, stemTop, rgba(petal));
    setPixel(image, x + 1, stemTop, rgba(petal));
    setPixel(image, x, stemTop + 1, rgba(PALETTE.petalGold));
  }
  fillRect(image, 1, height - 2, width - 2, 2, rgba(PALETTE.leafDark));
}

function drawGrass(image, rng) {
  const { width, height } = image;
  fillRect(image, 0, height - 2, width, 2, rgba(PALETTE.leafDark, 200));
  const blades = rng.range(5, 8);
  for (let index = 0; index < blades; index += 1) {
    const x = rng.range(1, width - 2);
    const tip = rng.range(2, height - 3);
    line(
      image,
      x,
      height - 2,
      x + (index % 2 === 0 ? 1 : -1),
      tip,
      rgba(index % 3 === 0 ? PALETTE.leafLight : PALETTE.leafMid),
    );
  }
}

function drawCrop(image, rng) {
  const { width, height } = image;
  fillRect(image, 0, height - 3, width, 3, rgba(PALETTE.trunkMid));
  const rows = 3;
  for (let row = 0; row < rows; row += 1) {
    const x = 2 + row * Math.floor((width - 4) / rows);
    const top = rng.range(3, 6);
    line(image, x, height - 3, x, top, rgba(PALETTE.crop));
    for (let leaf = top + 1; leaf < height - 3; leaf += 3) {
      setPixel(image, x - 1, leaf, rgba(PALETTE.leafLight));
      setPixel(image, x + 1, leaf, rgba(PALETTE.leafDark));
    }
    setPixel(image, x, top - 1, rgba(PALETTE.petalGold));
  }
}

function drawOrnamental(image, rng) {
  const { width, height } = image;
  const potTop = height - 7;
  fillRect(image, 2, potTop, width - 4, 7, rgba(PALETTE.pot));
  fillRect(image, 2, potTop, width - 4, 1, rgba(PALETTE.potDark));
  fillRect(image, 3, height - 1, width - 6, 1, rgba(PALETTE.potDark));
  const baseX = Math.floor(width / 2);
  outlinedEllipse(
    image,
    baseX,
    potTop - 4,
    rng.range(3, 4),
    rng.range(3, 4),
    rgba(PALETTE.leafMid),
    rgba(PALETTE.leafDark),
  );
  for (let index = 0; index < 3; index += 1) {
    setPixel(
      image,
      baseX + rng.range(-3, 3),
      potTop - 5 + rng.range(-2, 2),
      rgba(PALETTE.leafLime),
    );
  }
}

const DRAWERS = Object.freeze({
  tree: drawTree,
  palm: drawPalm,
  bush: drawBush,
  flowers: drawFlowers,
  grass: drawGrass,
  crop: drawCrop,
  ornamental: drawOrnamental,
});

/**
 * Genera un sprite de vegetación.
 *
 * @returns {{
 *   kind:string,
 *   variant:number,
 *   image:{width:number,height:number,data:Uint8ClampedArray},
 *   anchor:[number, number],
 *   footprint:[number, number],
 *   seed:number
 * }}
 */
export function generateVegetation({
  kind = 'tree',
  variant = 0,
  seed = 'nemesis-vegetation',
} = {}) {
  if (!VEGETATION_KINDS.includes(kind)) {
    throw new Error(`tipo de vegetación desconocido: ${kind}`);
  }
  const size = SIZES[kind];
  const rng = createRng(mixSeed(seed, kind, variant));
  const image = createImage(size.width, size.height);
  DRAWERS[kind](image, rng);
  return {
    kind,
    variant,
    image,
    anchor: [Math.floor(size.width / 2), size.height],
    footprint: [1, 1],
    seed: rng.seed,
  };
}

/** Varias variantes del mismo tipo, todas con el mismo lienzo y ancla. */
export function generateVegetationVariants({ kind = 'tree', variants = 3, seed } = {}) {
  return Array.from({ length: variants }, (_, variant) =>
    generateVegetation({ kind, variant, seed }),
  );
}

/** Verifica que el sprite tiene contenido y que el ancla cae en la base. */
export function inspectionFor(sprite) {
  const { image } = sprite;
  let visible = 0;
  let lowest = -1;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      if (getPixel(image, x, y)[3] === 0) continue;
      visible += 1;
      if (y > lowest) lowest = y;
    }
  }
  return {
    visiblePixels: visible,
    lowestVisibleRow: lowest,
    anchorAtBase: sprite.anchor[1] === image.height,
    anchorCentered: sprite.anchor[0] === Math.floor(image.width / 2),
  };
}
