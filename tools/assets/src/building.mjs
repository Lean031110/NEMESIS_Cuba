/**
 * Constructor modular de edificios.
 *
 * Combina módulos gráficos aprobados por arquetipo (fachada, ventanas, puertas,
 * balcones, columnas, tejado, terraza, escaleras, chimenea y decoración) con
 * una perspectiva común 3/4 cenital de doc 24 §2. La salida es un placeholder
 * determinista: la fachada aprobada seguirá viniendo de Krea y se sustituirá
 * sin cambiar la configuración ni el ancla.
 *
 * El constructor rechaza configuraciones arquitectónicamente absurdas en lugar
 * de inventar una variante visual no aprobada por VIS-001.
 */
import { createRng, mixSeed } from './rng.mjs';
import { WORLD_PALETTE, hexToRgb } from './palette.mjs';
import { createImage, fillRect, setPixel } from './png.mjs';

export const BUILDING_TYPES = Object.freeze(['residential', 'commercial', 'institutional']);
export const BUILDING_CLASSES = Object.freeze(['ECONOMY', 'STANDARD', 'FAMILY', 'UPPER', 'LUXURY']);
export const ARCHITECTURES = Object.freeze(['cuban_colonial', 'cuban_modern', 'rural_bungalow']);
export const ROOF_TYPES = Object.freeze(['red_tiles', 'flat_terrace', 'zinc_sheet']);
export const WALL_PALETTES = Object.freeze(['warm_cuban', 'cool_colonial', 'ocres', 'verdigris']);
export const DOOR_TYPES = Object.freeze(['wood', 'iron_gate', 'double']);
export const WINDOW_TYPES = Object.freeze(['colonial_shutters', 'modern', 'none']);
export const DECORATIONS = Object.freeze(['plants', 'laundry', 'sign', 'awning']);

export const BUILDING_PARTS = Object.freeze([
  'facade',
  'wall',
  'window',
  'door',
  'balcony',
  'columns',
  'roof',
  'terrace',
  'stairs',
  'chimney',
  'decoration',
]);

const WALL_COLORS = Object.freeze({
  warm_cuban: [WORLD_PALETTE.cream[1], WORLD_PALETTE.coral[3], WORLD_PALETTE.ochre[3]],
  cool_colonial: [WORLD_PALETTE.cream[0], WORLD_PALETTE.turquoise[2], WORLD_PALETTE.indigo[2]],
  ocres: [WORLD_PALETTE.ochre[2], WORLD_PALETTE.ochre[3], WORLD_PALETTE.terracotta[3]],
  verdigris: [WORLD_PALETTE.turquoise[1], WORLD_PALETTE.turquoise[3], WORLD_PALETTE.cream[1]],
});

const COLORS = Object.freeze({
  trim: WORLD_PALETTE.white[0],
  trimDark: WORLD_PALETTE.cream[2],
  roofTile: WORLD_PALETTE.terracotta[2],
  roofTileDark: WORLD_PALETTE.terracotta[1],
  roofZinc: WORLD_PALETTE.asphalt[3],
  roofZincDark: WORLD_PALETTE.asphalt[2],
  glass: WORLD_PALETTE.turquoise[2],
  glassDark: WORLD_PALETTE.deepBlue[2],
  shutter: WORLD_PALETTE.vegetation[2],
  doorWood: WORLD_PALETTE.terracotta[1],
  doorIron: WORLD_PALETTE.shadowPetrol[2],
  shadow: WORLD_PALETTE.shadowPetrol[1],
  stairs: WORLD_PALETTE.stone[2],
  pot: WORLD_PALETTE.terracotta[2],
  awning: WORLD_PALETTE.coral[1],
  sign: WORLD_PALETTE.agedGold[2],
  laundryLine: WORLD_PALETTE.cream[0],
  laundryA: WORLD_PALETTE.turquoise[3],
  laundryB: WORLD_PALETTE.colonialPink[2],
});

function rgba(hex, alpha = 255) {
  return [...hexToRgb(hex), alpha];
}

function finding(code, severity, message) {
  return { code, severity, message };
}

/**
 * Reglas de compatibilidad. No son canon del mundo: son restricciones del
 * generador para no producir combinaciones imposibles. Un error bloquea la
 * generación; un aviso la permite con revisión.
 */
export function validateBuildingConfig(config) {
  const findings = [];
  const required = (key, allowed) => {
    if (!allowed.includes(config[key])) {
      findings.push(
        finding(
          'INVALID_BUILDING_FIELD',
          'error',
          `${key} debe ser uno de: ${allowed.join(', ')} (recibido ${String(config[key])})`,
        ),
      );
    }
  };
  required('building_type', BUILDING_TYPES);
  required('class', BUILDING_CLASSES);
  required('architecture', ARCHITECTURES);
  required('roof', ROOF_TYPES);
  required('wall_palette', WALL_PALETTES);
  if (!Object.hasOwn(config, 'door')) config.door = 'wood';
  if (!Object.hasOwn(config, 'windows')) config.windows = 'colonial_shutters';
  required('door', DOOR_TYPES);
  required('windows', WINDOW_TYPES);

  const floors = config.floors;
  if (!Number.isInteger(floors) || floors < 1 || floors > 3) {
    findings.push(finding('INVALID_FLOORS', 'error', 'floors debe ser un entero entre 1 y 3'));
  }
  if (!Array.isArray(config.decor ?? [])) {
    findings.push(finding('INVALID_DECOR', 'error', 'decor debe ser una lista'));
  } else {
    for (const entry of config.decor ?? []) {
      if (!DECORATIONS.includes(entry)) {
        findings.push(finding('UNKNOWN_DECOR', 'error', `decoración desconocida: ${entry}`));
      }
    }
  }

  if (findings.some((entry) => entry.severity === 'error')) return findings;

  const balcony = config.balcony === true;
  const columns = config.columns === true;
  const terrace = config.terrace === true;
  const stairs = config.stairs === true;
  const chimney = config.chimney === true;

  if (balcony && floors < 2) {
    findings.push(
      finding('BALCONY_WITHOUT_UPPER_FLOOR', 'error', 'un balcón exige al menos dos plantas'),
    );
  }
  if (stairs && floors < 2) {
    findings.push(
      finding('STAIRS_WITHOUT_UPPER_FLOOR', 'error', 'las escaleras exteriores exigen dos plantas'),
    );
  }
  if (terrace && config.roof !== 'flat_terrace') {
    findings.push(
      finding('TERRACE_WITHOUT_FLAT_ROOF', 'error', 'una terraza exige cubierta plana'),
    );
  }
  if (chimney && config.roof === 'flat_terrace') {
    findings.push(
      finding('CHIMNEY_ON_FLAT_ROOF', 'error', 'una chimenea no es compatible con cubierta plana'),
    );
  }
  if (columns && config.architecture === 'rural_bungalow') {
    findings.push(
      finding('COLUMNS_ON_BUNGALOW', 'error', 'el bungalow rural no usa portal columnado'),
    );
  }
  if (config.architecture === 'cuban_colonial' && config.roof === 'zinc_sheet') {
    findings.push(
      finding(
        'COLONIAL_WITH_ZINC_ROOF',
        'warning',
        'la cubierta de zinc es rural/moderna, no colonial',
      ),
    );
  }
  if (config.architecture === 'cuban_colonial' && floors >= 2 && !columns) {
    findings.push(
      finding(
        'COLONIAL_PORTAL_MISSING_COLUMNS',
        'warning',
        'portal colonial de dos plantas sin columnas',
      ),
    );
  }
  if (config.building_type === 'residential' && config.class === 'ECONOMY' && floors > 1) {
    findings.push(
      finding(
        'ECONOMY_WITH_TWO_FLOORS',
        'error',
        'una vivienda ECONOMY de VIS-001 es de una planta',
      ),
    );
  }
  if (
    config.building_type === 'residential' &&
    (config.class === 'UPPER' || config.class === 'LUXURY') &&
    floors < 2
  ) {
    findings.push(
      finding(
        'UPPER_HOUSE_WITH_ONE_FLOOR',
        'warning',
        'las categorías UPPER/LUXURY suelen tener dos plantas',
      ),
    );
  }
  if (config.building_type === 'institutional' && balcony) {
    findings.push(
      finding(
        'INSTITUTION_WITH_BALCONY',
        'error',
        'un edificio institucional no lleva balcón residencial',
      ),
    );
  }
  if (config.building_type === 'commercial' && config.windows === 'none') {
    findings.push(
      finding('SHOP_WITHOUT_WINDOWS', 'warning', 'un comercio sin escaparate es poco legible'),
    );
  }

  return findings;
}

export function isBuildable(config) {
  return !validateBuildingConfig(config).some((entry) => entry.severity === 'error');
}

function wallColorFor(config, rng) {
  const options = WALL_COLORS[config.wall_palette];
  return options[rng.int(options.length)];
}

function drawRoof(image, config, rng, width, roofHeight) {
  const x0 = 2;
  const roofWidth = width - 4;
  if (config.roof === 'red_tiles') {
    fillRect(image, x0, 0, roofWidth, roofHeight, rgba(COLORS.roofTile));
    for (let row = 1; row < roofHeight; row += 3) {
      fillRect(image, x0, row, roofWidth, 1, rgba(COLORS.roofTileDark));
    }
    for (let column = 0; column < roofWidth; column += 4) {
      fillRect(image, x0 + column, 1, 1, roofHeight - 1, rgba(COLORS.roofTileDark));
    }
    fillRect(image, x0, roofHeight - 1, roofWidth, 1, rgba(COLORS.trimDark));
  } else if (config.roof === 'zinc_sheet') {
    fillRect(image, x0, 0, roofWidth, roofHeight, rgba(COLORS.roofZinc));
    for (let column = 1; column < roofWidth; column += 3) {
      fillRect(image, x0 + column, 1, 1, roofHeight - 2, rgba(COLORS.roofZincDark));
    }
  } else {
    // Cubierta plana: pretil y suelo transitable.
    fillRect(image, x0, 0, roofWidth, roofHeight, rgba(COLORS.trimDark));
    fillRect(image, x0 + 1, 1, roofWidth - 2, roofHeight - 2, rgba(COLORS.stairs));
    if (config.terrace) {
      fillRect(image, x0 + 4, 3, roofWidth - 8, 2, rgba(COLORS.shadow, 90));
    }
  }
  if (config.chimney) {
    const chimneyX = x0 + rng.range(4, Math.max(4, roofWidth - 10));
    fillRect(image, chimneyX, 0, 4, roofHeight + 3, rgba(COLORS.roofTileDark));
    fillRect(image, chimneyX - 1, 0, 6, 2, rgba(COLORS.trim));
  }
  if (config.terrace) {
    // Plantas de azotea: silueta reconocible de cubierta cubana.
    for (let index = 0; index < 2; index += 1) {
      const potX = x0 + 3 + index * Math.floor(roofWidth / 3);
      fillRect(image, potX, roofHeight - 3, 3, 3, rgba(COLORS.pot));
      setPixel(image, potX + 1, roofHeight - 4, rgba(WORLD_PALETTE.vegetation[4]));
    }
  }
}

function drawWindow(image, x, y, config, floorIndex) {
  const width = 10;
  const height = 12;
  if (config.windows === 'none') return;
  fillRect(image, x - 1, y - 1, width + 2, height + 2, rgba(COLORS.trim));
  fillRect(image, x, y, width, height, rgba(COLORS.glassDark));
  fillRect(image, x + 1, y + 1, width - 2, height - 2, rgba(COLORS.glass));
  if (config.windows === 'colonial_shutters') {
    fillRect(image, x - 3, y, 2, height, rgba(COLORS.shutter));
    fillRect(image, x + width + 1, y, 2, height, rgba(COLORS.shutter));
  }
  fillRect(image, x + Math.floor(width / 2), y, 1, height, rgba(COLORS.trim));
  // Ventana iluminada en planta alta con probabilidad determinista.
  if (floorIndex > 0 && (x + floorIndex) % 3 === 0) {
    fillRect(image, x + 1, y + 1, width - 2, height - 2, rgba(WORLD_PALETTE.warmWindow[1]));
    fillRect(image, x + Math.floor(width / 2), y, 1, height, rgba(COLORS.glassDark));
  }
}

function drawFacade(image, config, rng, width, floorHeight, roofHeight) {
  const wall = wallColorFor(config, rng);
  const height = image.height;
  const bodyTop = roofHeight;
  const bodyHeight = height - bodyTop;
  fillRect(image, 2, bodyTop, width - 4, bodyHeight, rgba(wall));
  fillRect(image, 2, bodyTop, width - 4, 2, rgba(COLORS.trim));
  fillRect(image, 2, height - 3, width - 4, 3, rgba(COLORS.trimDark));
  // Sombra lateral: un solo tono, sin degradado.
  fillRect(image, width - 6, bodyTop, 4, bodyHeight, rgba(COLORS.shadow, 40));
  // Línea de forjado entre plantas.
  for (let floor = 1; floor < config.floors; floor += 1) {
    const y = bodyTop + floor * floorHeight;
    fillRect(image, 2, y, width - 4, 2, rgba(COLORS.trimDark));
  }

  const usable = width - 10;
  const windowsPerFloor = Math.max(1, Math.floor(usable / 18));
  for (let floor = 0; floor < config.floors; floor += 1) {
    const floorTop = bodyTop + floor * floorHeight;
    for (let index = 0; index < windowsPerFloor; index += 1) {
      const slot = usable / windowsPerFloor;
      const x = 5 + Math.floor(index * slot + (slot - 10) / 2);
      const y = floorTop + 5;
      // La planta baja reserva el centro para la puerta.
      const isGroundCenter = floor === 0 && Math.abs(x + 5 - Math.floor(width / 2)) < 10;
      if (!isGroundCenter) drawWindow(image, x, y, config, floor);
    }
    if (config.balcony && floor > 0) {
      const balconyY = floorTop + floorHeight - 2;
      fillRect(image, 4, balconyY - 1, width - 8, 2, rgba(COLORS.trim));
      for (let column = 5; column < width - 5; column += 3) {
        fillRect(image, column, balconyY - 5, 1, 4, rgba(COLORS.trimDark));
      }
      fillRect(image, 4, balconyY - 6, width - 8, 1, rgba(COLORS.trim));
    }
    if (config.columns && floor > 0) {
      // Portal columnado: dos columnas en los extremos de la planta.
      for (const columnX of [4, width - 8]) {
        fillRect(image, columnX, floorTop + 2, 3, floorHeight - 3, rgba(COLORS.trim));
        fillRect(image, columnX - 1, floorTop + 1, 5, 2, rgba(COLORS.trimDark));
      }
    }
  }

  if (config.stairs && config.floors >= 2) {
    const stairsX = width - 16;
    const stairsTop = bodyTop + floorHeight - 2;
    for (let step = 0; step < 7; step += 1) {
      fillRect(image, stairsX + step, stairsTop + step, 10 - step, 2, rgba(COLORS.stairs));
    }
  }

  drawDoor(image, config, width, height);
  drawDecor(image, config, rng, width, bodyTop, floorHeight);
}

function drawDoor(image, config, width, height) {
  const centerX = Math.floor(width / 2) - 6;
  const doorTop = height - 24;
  if (config.door === 'iron_gate') {
    fillRect(image, centerX - 2, doorTop - 2, 18, 26, rgba(COLORS.trim));
    fillRect(image, centerX, doorTop, 14, 22, rgba(COLORS.doorIron));
    for (let column = centerX + 1; column < centerX + 14; column += 3) {
      fillRect(image, column, doorTop + 1, 1, 20, rgba(COLORS.trimDark));
    }
    return;
  }
  if (config.door === 'double') {
    fillRect(image, centerX - 4, doorTop - 2, 22, 26, rgba(COLORS.trim));
    fillRect(image, centerX - 2, doorTop, 9, 22, rgba(COLORS.doorWood));
    fillRect(image, centerX + 3, doorTop, 9, 22, rgba(COLORS.doorWood));
    fillRect(image, centerX + 2, doorTop, 1, 22, rgba(COLORS.trimDark));
    setPixel(image, centerX - 3, doorTop + 11, rgba(COLORS.sign));
    setPixel(image, centerX + 8, doorTop + 11, rgba(COLORS.sign));
    return;
  }
  fillRect(image, centerX - 2, doorTop - 2, 16, 26, rgba(COLORS.trim));
  fillRect(image, centerX, doorTop, 12, 22, rgba(COLORS.doorWood));
  fillRect(image, centerX + 2, doorTop + 2, 8, 8, rgba(COLORS.doorWood));
  fillRect(image, centerX + 2, doorTop + 11, 8, 8, rgba(COLORS.doorWood));
  setPixel(image, centerX + 10, doorTop + 12, rgba(COLORS.sign));
}

function drawDecor(image, config, rng, width, bodyTop, floorHeight) {
  const decor = config.decor ?? [];
  if (decor.includes('awning') && config.building_type === 'commercial') {
    const y = bodyTop + floorHeight - 4;
    for (let x = 3; x < width - 3; x += 4) {
      fillRect(image, x, y, 4, 4, rgba((x / 4) % 2 === 0 ? COLORS.awning : COLORS.trim));
    }
  }
  if (decor.includes('sign')) {
    const y = bodyTop + 3;
    fillRect(image, 6, y, Math.min(24, width - 12), 5, rgba(COLORS.sign));
    fillRect(image, 7, y + 1, Math.min(22, width - 14), 3, rgba(COLORS.trimDark));
  }
  if (decor.includes('laundry') && config.floors >= 2) {
    const y = bodyTop + floorHeight + 3;
    fillRect(image, 6, y, width - 12, 1, rgba(COLORS.laundryLine));
    for (let index = 0; index < 3; index += 1) {
      const x = 8 + index * Math.floor((width - 18) / 3);
      fillRect(image, x, y + 1, 4, 5, rgba(index % 2 === 0 ? COLORS.laundryA : COLORS.laundryB));
    }
  }
  if (decor.includes('plants')) {
    for (let index = 0; index < 2; index += 1) {
      const x = 4 + index * (width - 12) + rng.int(2);
      fillRect(image, x, image.height - 6, 4, 4, rgba(COLORS.pot));
      setPixel(image, x + 1, image.height - 7, rgba(WORLD_PALETTE.vegetation[4]));
      setPixel(image, x + 2, image.height - 8, rgba(WORLD_PALETTE.vegetation[2]));
    }
  }
}

/**
 * Genera un edificio completo a partir de su configuración.
 *
 * @returns {{
 *   config:object,
 *   findings:Array,
 *   ok:boolean,
 *   image:object|null,
 *   anchor:[number, number]|null,
 *   tiles:{width:number,height:number},
 *   parts:string[],
 *   seed:number
 * }}
 */
export function buildBuilding(config, options = {}) {
  const normalized = {
    building_type: config.building_type,
    class: config.class,
    architecture: config.architecture,
    floors: config.floors,
    roof: config.roof,
    wall_palette: config.wall_palette,
    balcony: config.balcony === true,
    columns: config.columns === true,
    terrace: config.terrace === true,
    stairs: config.stairs === true,
    chimney: config.chimney === true,
    door: config.door ?? 'wood',
    windows: config.windows ?? 'colonial_shutters',
    decor: [...(config.decor ?? [])],
  };
  const findings = validateBuildingConfig(normalized);
  if (findings.some((entry) => entry.severity === 'error')) {
    return {
      config: normalized,
      findings,
      ok: false,
      image: null,
      anchor: null,
      tiles: null,
      parts: [],
      seed: 0,
    };
  }

  const seed = mixSeed(options.seed ?? 'nemesis-building', JSON.stringify(normalized));
  const rng = createRng(seed);
  const floorHeight = 22;
  const roofHeight = normalized.roof === 'flat_terrace' ? 8 : 12;
  const width = 56 + normalized.floors * 6 + rng.range(0, 8);
  const height = roofHeight + normalized.floors * floorHeight + 4;
  const image = createImage(width, height);

  const parts = new Set(['facade', 'wall', 'roof']);
  drawRoof(image, normalized, rng, width, roofHeight);
  drawFacade(image, normalized, rng, width, floorHeight, roofHeight);
  if (normalized.windows !== 'none') parts.add('window');
  parts.add('door');
  if (normalized.balcony) parts.add('balcony');
  if (normalized.columns) parts.add('columns');
  if (normalized.terrace) parts.add('terrace');
  if (normalized.stairs) parts.add('stairs');
  if (normalized.chimney) parts.add('chimney');
  if ((normalized.decor ?? []).length > 0) parts.add('decoration');

  return {
    config: normalized,
    findings,
    ok: true,
    image,
    anchor: [Math.floor(width / 2), height],
    tiles: {
      width: Math.ceil(width / 16),
      height: Math.ceil(height / 16),
    },
    parts: [...parts],
    seed: rng.seed,
  };
}
