/**
 * Geografía nacional estilizada.
 *
 * La forma de Cuba es una silueta de juego construida sobre una columna
 * vertebral: las provincias son bandas contiguas de esa columna, de modo que
 * comparten bordes y conservan su orden relativo real de oeste a este. No es
 * una reconstrucción cartográfica ni un límite administrativo: toda la
 * geometría de este módulo es GAME_GENERATED.
 */
import {
  ADMINISTRATIVE_CATALOG,
  firstLevelTerritories,
  municipalitiesOfProvince,
  provinceCapitalMunicipality,
} from '../administrative.js';
import {
  area,
  boundsOf,
  centroid,
  convexHull,
  distanceToPolygonEdge,
  point,
  pointAlongPolyline,
  pointInPolygon,
  polylineLength,
} from '../geometry.js';
import { createRng, seedState } from '../rng.js';
import { ATLAS_FORMAT, GEOGRAPHY_CONTENT_VERSION, GENERATOR_VERSION } from '../types.js';
import type {
  AdministrativeRecord,
  AtlasFeature,
  AtlasProvince,
  EnvironmentProfile,
  NationalAtlas,
  NationalMunicipalitySummary,
  Point,
  PolygonGeometry,
  Provenance,
  SettlementType,
} from '../types.js';

interface ProvinceShapeProfile {
  readonly code: string;
  /** Peso relativo sobre la columna vertebral (extensión oeste-este). */
  readonly weight: number;
  readonly northHalfWidth: number;
  readonly southHalfWidth: number;
  readonly relief: 'llanura' | 'montana' | 'mixta';
  readonly coastal: boolean;
}

/**
 * Pesos y anchos estilizados. Se ajustaron para que La Habana sea corta y
 * densa, Camagüey la más extensa y Guantánamo la más oriental y montañosa.
 */
const PROVINCE_SHAPES: readonly ProvinceShapeProfile[] = Object.freeze([
  {
    code: '21',
    weight: 8.5,
    northHalfWidth: 44_000,
    southHalfWidth: 34_000,
    relief: 'montana',
    coastal: true,
  },
  {
    code: '22',
    weight: 5.5,
    northHalfWidth: 32_000,
    southHalfWidth: 28_000,
    relief: 'mixta',
    coastal: true,
  },
  {
    code: '23',
    weight: 1.6,
    northHalfWidth: 19_000,
    southHalfWidth: 17_000,
    relief: 'llanura',
    coastal: true,
  },
  {
    code: '24',
    weight: 5,
    northHalfWidth: 30_000,
    southHalfWidth: 26_000,
    relief: 'llanura',
    coastal: true,
  },
  {
    code: '25',
    weight: 8.5,
    northHalfWidth: 48_000,
    southHalfWidth: 32_000,
    relief: 'llanura',
    coastal: true,
  },
  {
    code: '26',
    weight: 7.5,
    northHalfWidth: 45_000,
    southHalfWidth: 35_000,
    relief: 'mixta',
    coastal: true,
  },
  {
    code: '27',
    weight: 4.5,
    northHalfWidth: 35_000,
    southHalfWidth: 30_000,
    relief: 'mixta',
    coastal: true,
  },
  {
    code: '28',
    weight: 5,
    northHalfWidth: 40_000,
    southHalfWidth: 32_000,
    relief: 'mixta',
    coastal: true,
  },
  {
    code: '29',
    weight: 6,
    northHalfWidth: 42_000,
    southHalfWidth: 32_000,
    relief: 'llanura',
    coastal: true,
  },
  {
    code: '30',
    weight: 9,
    northHalfWidth: 52_000,
    southHalfWidth: 38_000,
    relief: 'llanura',
    coastal: true,
  },
  {
    code: '31',
    weight: 5.5,
    northHalfWidth: 42_000,
    southHalfWidth: 34_000,
    relief: 'llanura',
    coastal: true,
  },
  {
    code: '32',
    weight: 8,
    northHalfWidth: 50_000,
    southHalfWidth: 38_000,
    relief: 'mixta',
    coastal: true,
  },
  {
    code: '33',
    weight: 6.5,
    northHalfWidth: 45_000,
    southHalfWidth: 36_000,
    relief: 'montana',
    coastal: true,
  },
  {
    code: '34',
    weight: 6,
    northHalfWidth: 48_000,
    southHalfWidth: 38_000,
    relief: 'montana',
    coastal: true,
  },
  {
    code: '35',
    weight: 5.5,
    northHalfWidth: 42_000,
    southHalfWidth: 34_000,
    relief: 'montana',
    coastal: true,
  },
]);

/** Columna vertebral oeste-este, en metros de juego. */
const SPINE: readonly Point[] = Object.freeze([
  point(20_000, 95_000),
  point(70_000, 80_000),
  point(120_000, 68_000),
  point(170_000, 72_000),
  point(220_000, 86_000),
  point(270_000, 100_000),
  point(330_000, 104_000),
  point(400_000, 116_000),
  point(470_000, 112_000),
  point(540_000, 128_000),
  point(610_000, 138_000),
  point(680_000, 156_000),
  point(750_000, 174_000),
  point(820_000, 198_000),
  point(880_000, 220_000),
  point(940_000, 242_000),
  point(1_000_000, 264_000),
  point(1_050_000, 278_000),
]);

const SPINE_LENGTH = polylineLength(SPINE);
const WEIGHT_TOTAL = PROVINCE_SHAPES.reduce((sum, shape) => sum + shape.weight, 0);

function northPoint(at: Point, halfWidth: number): Point {
  return point(at.x, at.y - halfWidth);
}

function southPoint(at: Point, halfWidth: number): Point {
  return point(at.x, at.y + halfWidth);
}

/** Muestrea la columna entre dos distancias acumuladas, con sus vértices. */
function spineSlice(from: number, to: number): Point[] {
  const result: Point[] = [pointAlongPolyline(SPINE, from)];
  let travelled = 0;
  for (let index = 1; index < SPINE.length; index += 1) {
    const previous = SPINE[index - 1]!;
    const current = SPINE[index]!;
    travelled += Math.hypot(current.x - previous.x, current.y - previous.y);
    if (travelled > from && travelled < to) result.push(current);
  }
  result.push(pointAlongPolyline(SPINE, to));
  return result;
}

interface ProvinceShape {
  readonly record: AdministrativeRecord;
  readonly profile: ProvinceShapeProfile;
  readonly polygon: PolygonGeometry;
  readonly anchor: Point;
  readonly bbox: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

function buildProvinceShapes(): readonly ProvinceShape[] {
  const shapes: ProvinceShape[] = [];
  let travelled = 0;
  for (const profile of PROVINCE_SHAPES) {
    const record =
      ADMINISTRATIVE_CATALOG.provinces.find(
        (province) => province.administrativeCode === profile.code,
      ) ?? null;
    if (record === null) throw new Error(`provincia desconocida en la silueta: ${profile.code}`);
    const from = travelled;
    const to = travelled + (profile.weight / WEIGHT_TOTAL) * SPINE_LENGTH;
    travelled = to;
    const slice = spineSlice(from, to);
    const north = slice.map((at) => northPoint(at, profile.northHalfWidth));
    const south = slice.map((at) => southPoint(at, profile.southHalfWidth)).reverse();
    const polygon: PolygonGeometry = { points: [...north, ...south] };
    const bbox = boundsOf(polygon.points);
    shapes.push({
      record,
      profile,
      polygon,
      anchor: insideAnchor(centroid(polygon), polygon),
      bbox,
    });
  }
  return shapes;
}

/** Punto interior razonable: el centroide o, si cae fuera, un punto muestreado. */
function insideAnchor(candidate: Point, polygon: PolygonGeometry): Point {
  if (pointInPolygon(candidate, polygon)) {
    if (distanceToPolygonEdge(candidate, polygon) > 6_000) return candidate;
  }
  const bbox = boundsOf(polygon.points);
  const rng = createRng(`anchor|${polygon.points[0]?.x ?? 0}|${polygon.points.length}`);
  let best = candidate;
  let bestScore = -Infinity;
  for (let attempt = 0; attempt < 220; attempt += 1) {
    const probe = point(bbox.x + rng.next() * bbox.width, bbox.y + rng.next() * bbox.height);
    if (!pointInPolygon(probe, polygon)) continue;
    const score = distanceToPolygonEdge(probe, polygon);
    if (score > bestScore) {
      best = probe;
      bestScore = score;
    }
  }
  return best;
}

const PROVINCE_SHAPES_BUILT = buildProvinceShapes();

const SPECIAL_CODE = '4001';

/** Isla de la Juventud: isla propia al sur de la mitad occidental. */
function buildSpecialPolygon(): PolygonGeometry {
  const center = point(330_000, 310_000);
  const rng = createRng('isla-de-la-juventud|shape');
  const points: Point[] = [];
  const steps = 14;
  for (let index = 0; index < steps; index += 1) {
    const angle = (index / steps) * Math.PI * 2;
    const radius = 34_000 + rng.next() * 8_000;
    points.push(
      point(center.x + Math.cos(angle) * radius * 1.35, center.y + Math.sin(angle) * radius * 0.72),
    );
  }
  return { points };
}

const SPECIAL_POLYGON = buildSpecialPolygon();

function countryOutline(): PolygonGeometry {
  const north: Point[] = [];
  const south: Point[] = [];
  let travelled = 0;
  for (const profile of PROVINCE_SHAPES) {
    const from = travelled;
    const to = travelled + (profile.weight / WEIGHT_TOTAL) * SPINE_LENGTH;
    travelled = to;
    const slice = spineSlice(from, to);
    const start = north.length === 0 ? 0 : 1;
    for (let index = start; index < slice.length; index += 1) {
      north.push(northPoint(slice[index]!, profile.northHalfWidth));
      south.push(southPoint(slice[index]!, profile.southHalfWidth));
    }
  }
  return { points: [...north, ...south.reverse()] };
}

/** Silueta completa: isla principal y el municipio especial como isla aparte. */
const COUNTRY_OUTLINE = countryOutline();

// ---------------------------------------------------------------------------
// Ubicación de municipios
// ---------------------------------------------------------------------------

function settlementTypeFor(
  municipality: AdministrativeRecord,
  province: ProvinceShape | null,
  isCapital: boolean,
  environment: readonly EnvironmentProfile[],
  seed: number,
): SettlementType {
  if (isCapital) {
    if (municipality.parentId === 'cu-la-habana') return 'metropolis';
    if (municipality.type === 'special-municipality') return 'municipal-seat';
    return 'provincial-capital';
  }
  const coastal = environment.includes('COASTAL');
  const industrial = environment.includes('INDUSTRIAL');
  const mountain = environment.includes('MOUNTAIN');
  const roll = seed % 100;
  if (coastal && roll < 14) return 'coastal-resort';
  if (industrial && roll < 34) return 'industrial-zone';
  if (roll < 12) return 'medium-city';
  if (roll < 45) return 'municipal-seat';
  if (roll < 76) return 'town';
  if (mountain && roll >= 90) return 'rural-community';
  return province?.profile.relief === 'montana' && roll >= 84 ? 'rural-community' : 'town';
}

function environmentFor(
  anchor: Point,
  polygon: PolygonGeometry,
  province: ProvinceShape | null,
  seed: number,
): readonly EnvironmentProfile[] {
  const tags: EnvironmentProfile[] = ['URBAN', 'INLAND'];
  if (distanceToPolygonEdge(anchor, polygon) < 18_000) {
    tags[1] = 'COASTAL';
  }
  if (
    province?.profile.relief === 'montana' ||
    (province?.profile.relief === 'mixta' && seed % 5 === 0)
  ) {
    tags.push('MOUNTAIN');
  }
  if (seed % 11 === 0) tags.push('INDUSTRIAL');
  if (seed % 7 === 0) tags.push('RURAL');
  return Object.freeze(tags);
}

interface MunicipalityPlacement {
  readonly municipality: AdministrativeRecord;
  readonly province: ProvinceShape | null;
  readonly anchor: Point;
  readonly provinceLocal: Point;
  readonly seed: number;
  readonly type: SettlementType;
  readonly environment: readonly EnvironmentProfile[];
  readonly isCapital: boolean;
  readonly localityName: string;
}

function placeMunicipalitiesInProvince(shape: ProvinceShape): MunicipalityPlacement[] {
  const municipalities = municipalitiesOfProvince(shape.record.id);
  const capital = provinceCapitalMunicipality(shape.profile.code);
  const others = municipalities.filter((municipality) => municipality.id !== capital?.id);
  const ordered = capital === null ? [...others] : [capital, ...others];
  const rng = createRng(`municipality-layout|${shape.profile.code}|${GEOGRAPHY_CONTENT_VERSION}`);
  const bbox = shape.bbox;
  const inset = 9_000;
  const targetArea = area(shape.polygon);
  const spacing = Math.sqrt(targetArea / Math.max(1, municipalities.length)) * 0.52;
  const candidates: Point[] = [];
  const columns = Math.max(3, Math.ceil(Math.sqrt(municipalities.length * 1.4)));
  const rows = Math.max(3, Math.ceil(municipalities.length / columns) + 1);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const jitterX = (rng.next() - 0.5) * (bbox.width / columns) * 0.55;
      const jitterY = (rng.next() - 0.5) * (bbox.height / rows) * 0.55;
      const probe = point(
        bbox.x + ((column + 0.5) / columns) * bbox.width + jitterX,
        bbox.y + ((row + 0.5) / rows) * bbox.height + jitterY,
      );
      if (!pointInPolygon(probe, shape.polygon)) continue;
      if (distanceToPolygonEdge(probe, shape.polygon) < inset) continue;
      candidates.push(probe);
    }
  }
  if (candidates.length < municipalities.length) {
    for (
      let attempt = 0;
      attempt < 500 && candidates.length < municipalities.length * 2;
      attempt += 1
    ) {
      const probe = point(bbox.x + rng.next() * bbox.width, bbox.y + rng.next() * bbox.height);
      if (
        pointInPolygon(probe, shape.polygon) &&
        distanceToPolygonEdge(probe, shape.polygon) >= inset / 2
      ) {
        candidates.push(probe);
      }
    }
  }
  const shuffled = rng.shuffle(candidates);
  const chosen: Point[] = [];
  let minimum = spacing;
  for (let pass = 0; pass < 8 && chosen.length < ordered.length; pass += 1) {
    const pool = chosen.length === 0 ? [shape.anchor, ...shuffled] : shuffled;
    for (const candidate of pool) {
      if (chosen.length >= ordered.length) break;
      if (
        chosen.some(
          (existing) => Math.hypot(existing.x - candidate.x, existing.y - candidate.y) < minimum,
        )
      ) {
        continue;
      }
      chosen.push(candidate);
    }
    minimum *= 0.7;
  }
  while (chosen.length < ordered.length) {
    chosen.push(
      point(
        bbox.x + 0.1 * bbox.width + rng.next() * 0.8 * bbox.width,
        bbox.y + 0.1 * bbox.height + rng.next() * 0.8 * bbox.height,
      ),
    );
  }

  return ordered.map((municipality, index) => {
    const anchor = chosen[index]!;
    const seed = seedState(
      `settlement|${municipality.administrativeCode}|${GEOGRAPHY_CONTENT_VERSION}`,
    );
    const isCapital = municipality.id === capital?.id;
    const environment = environmentFor(anchor, shape.polygon, shape, seed);
    return {
      municipality,
      province: shape,
      anchor,
      provinceLocal: point(anchor.x - bbox.x, anchor.y - bbox.y),
      seed,
      type: settlementTypeFor(municipality, shape, isCapital, environment, seed),
      environment,
      isCapital,
      localityName: localityNameFor(municipality, shape, seed),
    };
  });
}

const LOCATION_PREFIXES = ['Reparto', 'Barrio', 'Comunidad', 'Consejo Popular', 'Zona'] as const;

function localityNameFor(
  municipality: AdministrativeRecord,
  province: ProvinceShape | null,
  seed: number,
): string {
  const rng = createRng(`locality-name|${municipality.administrativeCode}|${seed}`);
  const prefix = rng.pick(LOCATION_PREFIXES);
  const descriptor = rng.pick([
    'El Progreso',
    'La Esperanza',
    'Los Pinos',
    'San Rafael',
    'Santa Marta',
    'La Ceiba',
    'El Vedado Nuevo',
    'Las Palmas',
    'La Gloria',
    'Monte Alto',
  ]);
  return province === null
    ? `Nueva Gerona (${municipality.name})`
    : `${prefix} ${descriptor}, ${municipality.name}`;
}

function specialPlacement(): MunicipalityPlacement {
  const record = ADMINISTRATIVE_CATALOG.specialMunicipality;
  const seed = seedState(`settlement|${record.administrativeCode}|${GEOGRAPHY_CONTENT_VERSION}`);
  const anchor = insideAnchor(centroid(SPECIAL_POLYGON), SPECIAL_POLYGON);
  const bbox = boundsOf(SPECIAL_POLYGON.points);
  return {
    municipality: record,
    province: null,
    anchor,
    provinceLocal: point(anchor.x - bbox.x, anchor.y - bbox.y),
    seed,
    type: 'municipal-seat',
    environment: ['URBAN', 'COASTAL', 'SPECIAL'],
    isCapital: true,
    localityName: 'Nueva Gerona (Isla de la Juventud)',
  };
}

const PLACEMENTS: readonly MunicipalityPlacement[] = Object.freeze([
  ...PROVINCE_SHAPES_BUILT.flatMap(placeMunicipalitiesInProvince),
  specialPlacement(),
]);

const PLACEMENT_BY_ID = new Map(
  PLACEMENTS.map((placement) => [placement.municipality.id, placement]),
);

export function municipalityPlacement(municipalityId: string): MunicipalityPlacement | null {
  return PLACEMENT_BY_ID.get(municipalityId) ?? null;
}

export function localityIdFor(municipalityCode: string): string {
  return `loc-${municipalityCode}`;
}

export function sceneIdFor(municipalityCode: string): string {
  return `geo-${municipalityCode}`;
}

// ---------------------------------------------------------------------------
// Rasgos geográficos estilizados
// ---------------------------------------------------------------------------

const GAME_PROVENANCE: Provenance = Object.freeze({
  class: 'GAME_GENERATED',
  sourceId: null,
  sourceAccessDate: null,
  generator: 'national-geography',
  generatorVersion: GENERATOR_VERSION,
  seed: null,
  contentVersion: GEOGRAPHY_CONTENT_VERSION,
});

function radialPolygon(
  id: string,
  center: Point,
  radiusX: number,
  radiusY: number,
  steps = 9,
): PolygonGeometry {
  const rng = createRng(`feature|${id}`);
  const points: Point[] = [];
  for (let index = 0; index < steps; index += 1) {
    const angle = (index / steps) * Math.PI * 2;
    const factor = 0.82 + rng.next() * 0.32;
    points.push(
      point(
        center.x + Math.cos(angle) * radiusX * factor,
        center.y + Math.sin(angle) * radiusY * factor,
      ),
    );
  }
  return { points };
}

function feature(
  id: string,
  name: string,
  kind: AtlasFeature['kind'],
  geometry: PolygonGeometry | readonly Point[],
): AtlasFeature {
  return { id, name, kind, geometry, provenance: GAME_PROVENANCE };
}

const FEATURES: readonly AtlasFeature[] = Object.freeze([
  feature('isl-isla-juventud', 'Isla de la Juventud', 'island', SPECIAL_POLYGON),
  feature(
    'cay-jardines-rey',
    'Cayos de Jardines del Rey',
    'cay',
    radialPolygon('cay-jardines-rey', point(720_000, 120_000), 38_000, 8_000, 10),
  ),
  feature(
    'cay-largo',
    'Cayo Largo del Sur',
    'cay',
    radialPolygon('cay-largo', point(355_000, 352_000), 14_000, 4_500, 9),
  ),
  feature(
    'cay-saetia',
    'Cayo Saetía',
    'cay',
    radialPolygon('cay-saetia', point(950_000, 205_000), 9_000, 4_000, 8),
  ),
  feature(
    'cay-guillermo',
    'Cayo Guillermo',
    'cay',
    radialPolygon('cay-guillermo', point(690_000, 112_000), 9_000, 3_500, 8),
  ),
  feature(
    'sierra-maestra',
    'Sierra Maestra',
    'mountain-range',
    convexHull([
      point(760_000, 260_000),
      point(840_000, 255_000),
      point(920_000, 270_000),
      point(980_000, 292_000),
      point(950_000, 315_000),
      point(860_000, 305_000),
      point(780_000, 288_000),
    ]),
  ),
  feature(
    'sierra-escambray',
    'Sierra del Escambray',
    'mountain-range',
    convexHull([
      point(470_000, 172_000),
      point(530_000, 168_000),
      point(575_000, 188_000),
      point(548_000, 214_000),
      point(492_000, 208_000),
      point(458_000, 192_000),
    ]),
  ),
  feature(
    'sierra-guaniguanico',
    'Cordillera de Guaniguanico',
    'mountain-range',
    convexHull([
      point(35_000, 82_000),
      point(95_000, 58_000),
      point(152_000, 70_000),
      point(148_000, 102_000),
      point(82_000, 108_000),
      point(38_000, 100_000),
    ]),
  ),
  feature(
    'sierra-nipe',
    'Nipe-Sagua-Baracoa',
    'mountain-range',
    convexHull([
      point(872_000, 208_000),
      point(928_000, 196_000),
      point(1_004_000, 226_000),
      point(1_020_000, 258_000),
      point(952_000, 266_000),
      point(892_000, 242_000),
    ]),
  ),
  feature('rio-cauto', 'Río Cauto', 'river', [
    point(880_000, 276_000),
    point(848_000, 266_000),
    point(822_000, 252_000),
    point(808_000, 236_000),
    point(792_000, 222_000),
  ]),
  feature('rio-zaza', 'Río Zaza', 'river', [
    point(512_000, 196_000),
    point(532_000, 184_000),
    point(548_000, 170_000),
    point(556_000, 152_000),
    point(548_000, 140_000),
  ]),
  feature('rio-sagua', 'Río Sagua la Grande', 'river', [
    point(518_000, 158_000),
    point(510_000, 146_000),
    point(504_000, 130_000),
    point(500_000, 118_000),
  ]),
  feature('rio-toa', 'Río Toa', 'river', [
    point(1_006_000, 250_000),
    point(1_002_000, 236_000),
    point(1_010_000, 220_000),
    point(1_004_000, 206_000),
  ]),
  feature('rio-cuyaguateje', 'Río Cuyaguateje', 'river', [
    point(82_000, 98_000),
    point(92_000, 86_000),
    point(96_000, 76_000),
    point(88_000, 66_000),
  ]),
  feature(
    'lago-tesoro',
    'Laguna del Tesoro',
    'lake',
    radialPolygon('lago-tesoro', point(342_000, 206_000), 16_000, 7_000, 9),
  ),
  feature(
    'lago-leche',
    'Laguna de la Leche',
    'lake',
    radialPolygon('lago-leche', point(390_000, 142_000), 13_000, 5_500, 8),
  ),
  feature(
    'embalse-zaza',
    'Embalse Zaza',
    'lake',
    radialPolygon('embalse-zaza', point(536_000, 168_000), 11_000, 4_500, 8),
  ),
  feature(
    'bahia-habana',
    'Bahía de La Habana',
    'bay',
    radialPolygon('bahia-habana', point(228_000, 104_000), 9_000, 6_000, 8),
  ),
  feature(
    'bahia-matanzas',
    'Bahía de Matanzas',
    'bay',
    radialPolygon('bahia-matanzas', point(382_000, 130_000), 12_000, 7_000, 8),
  ),
  feature(
    'bahia-cienfuegos',
    'Bahía de Cienfuegos',
    'bay',
    radialPolygon('bahia-cienfuegos', point(500_000, 166_000), 13_000, 8_000, 8),
  ),
  feature(
    'bahia-nipe',
    'Bahía de Nipe',
    'bay',
    radialPolygon('bahia-nipe', point(936_000, 212_000), 15_000, 8_000, 8),
  ),
  feature(
    'bahia-santiago',
    'Bahía de Santiago de Cuba',
    'bay',
    radialPolygon('bahia-santiago', point(978_000, 270_000), 11_000, 7_000, 8),
  ),
  feature('peninsula-hicacos', 'Península de Hicacos', 'peninsula', [
    point(370_000, 104_000),
    point(402_000, 106_000),
    point(408_000, 116_000),
    point(398_000, 122_000),
    point(368_000, 112_000),
  ]),
]);

// ---------------------------------------------------------------------------
// Manifiesto y atlas
// ---------------------------------------------------------------------------

export function nationalPlacements(): readonly MunicipalityPlacement[] {
  return PLACEMENTS;
}

export function provinceShapes(): readonly {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly polygon: PolygonGeometry;
  readonly anchor: Point;
}[] {
  return PROVINCE_SHAPES_BUILT.map((shape) => ({
    id: shape.record.id,
    code: shape.profile.code,
    name: shape.record.name,
    polygon: shape.polygon,
    anchor: shape.anchor,
  }));
}

export function specialMunicipalityPolygon(): PolygonGeometry {
  return SPECIAL_POLYGON;
}

/** Resumen del municipio sin generar su paquete completo. */
export function municipalitySummary(
  placement: MunicipalityPlacement,
  contentHash: string,
  counts: NationalMunicipalitySummary['counts'],
): NationalMunicipalitySummary {
  return {
    municipalityId: placement.municipality.id,
    municipalityCode: placement.municipality.administrativeCode ?? '',
    municipalityName: placement.municipality.name,
    provinceId: placement.province?.record.id ?? placement.municipality.id,
    provinceCode: placement.province?.profile.code ?? SPECIAL_CODE,
    provinceName: placement.province?.record.name ?? 'Isla de la Juventud',
    localityId: localityIdFor(placement.municipality.administrativeCode ?? ''),
    localityName: placement.localityName,
    settlementType: placement.type,
    environmentTags: placement.environment,
    anchor: placement.anchor,
    seed: placement.seed,
    sceneId: sceneIdFor(placement.municipality.administrativeCode ?? ''),
    contentHash,
    counts,
    status: 'validated',
    provenanceClass: 'GAME_GENERATED',
  };
}

export function nationalAtlas(
  summaries: readonly NationalMunicipalitySummary[],
  routes: NationalAtlas['routes'],
): NationalAtlas {
  const provinces: AtlasProvince[] = PROVINCE_SHAPES_BUILT.map((shape) => ({
    id: shape.record.id,
    code: shape.profile.code,
    name: shape.record.name,
    polygon: shape.polygon,
    anchor: shape.anchor,
    municipalities: summaries.filter((summary) => summary.provinceId === shape.record.id),
  }));
  const special = ADMINISTRATIVE_CATALOG.specialMunicipality;
  provinces.push({
    id: special.id,
    code: SPECIAL_CODE,
    name: special.name,
    polygon: SPECIAL_POLYGON,
    anchor: insideAnchor(centroid(SPECIAL_POLYGON), SPECIAL_POLYGON),
    municipalities: summaries.filter((summary) => summary.provinceId === special.id),
  });
  return {
    format: ATLAS_FORMAT,
    contentVersion: GEOGRAPHY_CONTENT_VERSION,
    country: COUNTRY_OUTLINE,
    provinces,
    features: FEATURES,
    routes,
    notice:
      'Representación del mundo de NÉMESIS CUBA. La silueta, las costas y las distancias son ' +
      'GAME_GENERATED: no es cartografía oficial ni reproduce límites administrativos reales.',
    provenance: GAME_PROVENANCE,
  };
}

export function nationalBoundingBox(): {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
} {
  const points = [...COUNTRY_OUTLINE.points, ...SPECIAL_POLYGON.points];
  return boundsOf(points);
}

export function firstLevelCoverageCheck(): readonly string[] {
  const problems: string[] = [];
  const covered = new Set(PLACEMENTS.map((placement) => placement.municipality.id));
  for (const territory of firstLevelTerritories()) {
    if (territory.type === 'province') {
      if (!PROVINCE_SHAPES_BUILT.some((shape) => shape.record.id === territory.id)) {
        problems.push(`provincia sin forma geográfica: ${territory.id}`);
      }
    }
  }
  for (const municipality of ADMINISTRATIVE_CATALOG.allMunicipalities) {
    if (!covered.has(municipality.id)) {
      problems.push(`municipio sin ubicación de juego: ${municipality.id}`);
    }
  }
  for (const placement of PLACEMENTS) {
    if (!Number.isFinite(placement.anchor.x) || !Number.isFinite(placement.anchor.y)) {
      problems.push(`ancla no finita: ${placement.municipality.id}`);
    }
  }
  return problems;
}

export { GAME_PROVENANCE as NATIONAL_GAME_PROVENANCE, SPINE as NATIONAL_SPINE, COUNTRY_OUTLINE };
