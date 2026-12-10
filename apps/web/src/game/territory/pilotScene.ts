/**
 * Configuración de la primera zona jugable (`Barrio Primer Encuentro`).
 *
 * La geometría autoritativa vive en `@nemesis/domain` y la valida el servidor.
 * Aquí solo se describe cómo dibujarla con la plantilla urbana y el catálogo de
 * prefabs compartidos. No es cartografía real: el barrio es ficticio y de
 * pruebas.
 *
 * El territorio declarado es la provincia `cu-la-habana` (el dominio llama
 * "La Habana" a su municipio, que en el catálogo es una provincia). No se
 * inventa un municipio: la zona no tiene municipio verificado.
 *
 * Identidad visual: cada edificio tiene un id estable y un arquetipo explícito
 * en `PILOT_BUILDINGS`. El orden de los obstáculos del dominio no decide nada;
 * si el orden cambia, la configuración es la misma. Si la geometría del dominio
 * cambia, la construcción falla en vez de asignar un prefab al azar.
 */
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import type {
  ArchetypeId,
  BuildingSpec,
  Decoration,
  InteractionPointSpec,
  TerritorySceneConfig,
} from './sceneModel';

/** 1 unidad de mundo = 0,04 px, igual que la escala histórica de la escena. */
export const PILOT_PIXELS_PER_UNIT = 0.04;

interface PilotBuildingSeed {
  readonly id: string;
  readonly archetype: ArchetypeId;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Tabla explícita de edificios del barrio piloto. La geometría se contrasta con
 * `FIRST_NEIGHBORHOOD.obstacles` antes de construir el config.
 */
export const PILOT_BUILDINGS: readonly PilotBuildingSeed[] = Object.freeze([
  Object.freeze({
    id: 'edificio-bodega-la-esquina',
    archetype: 'bodega',
    x: 4_000,
    y: 3_000,
    width: 3_000,
    height: 2_200,
  }),
  Object.freeze({
    id: 'edificio-consultorio-28',
    archetype: 'consultorio',
    x: 9_000,
    y: 3_000,
    width: 3_200,
    height: 2_400,
  }),
  Object.freeze({
    id: 'edificio-escuela-republica',
    archetype: 'escuela',
    x: 15_000,
    y: 3_000,
    width: 3_600,
    height: 2_600,
  }),
  Object.freeze({
    id: 'edificio-mercado-agropecuario',
    archetype: 'mercado',
    x: 5_000,
    y: 10_000,
    width: 3_800,
    height: 2_600,
  }),
  Object.freeze({
    id: 'edificio-casa-de-barrio',
    archetype: 'casa',
    x: 13_000,
    y: 10_000,
    width: 3_000,
    height: 2_400,
  }),
  Object.freeze({
    id: 'edificio-delegacion-municipal',
    archetype: 'delegacion',
    x: 18_000,
    y: 7_000,
    width: 3_000,
    height: 2_600,
  }),
]);

function sameGeometry(
  left: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  right: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  },
): boolean {
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}

/**
 * Empareja cada semilla con un obstáculo del dominio por geometría, no por
 * índice. Falla si falta una semilla o si sobra un obstáculo.
 */
export function pilotBuildings(): readonly BuildingSpec[] {
  const obstacles = FIRST_NEIGHBORHOOD.obstacles;
  const used = new Set<number>();
  const buildings = PILOT_BUILDINGS.map((seed) => {
    const index = obstacles.findIndex(
      (obstacle, candidate) => !used.has(candidate) && sameGeometry(seed, obstacle),
    );
    if (index < 0) {
      throw new Error(`el dominio no contiene el edificio ${seed.id} con su geometría`);
    }
    used.add(index);
    return {
      id: seed.id,
      archetype: seed.archetype,
      x: seed.x,
      y: seed.y,
      width: seed.width,
      height: seed.height,
    } satisfies BuildingSpec;
  });
  if (used.size !== obstacles.length) {
    throw new Error('el dominio tiene obstáculos sin identificador visual asignado');
  }
  return Object.freeze(buildings);
}

/** Decoraciones medidas en píxeles de la escena original y convertidas a unidades. */
function at(px: number, py: number): { x: number; y: number } {
  return { x: px / PILOT_PIXELS_PER_UNIT, y: py / PILOT_PIXELS_PER_UNIT };
}

function pilotDecorations(): readonly Decoration[] {
  const palms = [
    [110, 300],
    [280, 210],
    [430, 300],
    [610, 220],
    [780, 305],
    [905, 240],
    [145, 500],
    [360, 520],
    [645, 500],
    [850, 525],
  ] as const;
  const lamps = [
    [100, 248],
    [330, 248],
    [560, 248],
    [790, 248],
    [220, 548],
    [690, 548],
  ] as const;
  const decorations: Decoration[] = palms.map(([x, y], index) => ({
    kind: 'palm',
    ...at(x, y),
    variant: index,
  }));
  for (const [x, y] of lamps) decorations.push({ kind: 'lamp', ...at(x, y) });
  decorations.push({ kind: 'car', ...at(190, 288), color: 0x3f7d8c });
  decorations.push({ kind: 'car', ...at(500, 318), color: 0xb4473f });
  decorations.push({ kind: 'car', ...at(820, 296), color: 0xd9b44a });
  decorations.push({ kind: 'clothesline', ...at(620, 212) });
  decorations.push({ kind: 'crates', ...at(70, 444) });
  decorations.push({ kind: 'cart', ...at(300, 292) });
  decorations.push({ kind: 'domino', ...at(445, 326) });
  return decorations;
}

/** Construye el config del barrio piloto a partir de la geometría del dominio. */
export function pilotNeighborhoodScene(): TerritorySceneConfig {
  const interactionPoints: InteractionPointSpec[] = FIRST_NEIGHBORHOOD.places.map((place) => ({
    id: place.id,
    locationId: place.id,
    x: place.x,
    y: place.y,
    radius: place.radius,
    label: place.name,
    app: place.app,
  }));

  return {
    sceneId: FIRST_NEIGHBORHOOD.id,
    templateId: 'urban-base',
    environmentProfile: 'INLAND',
    territoryId: 'cu-la-habana',
    synthetic: true,
    size: { width: FIRST_NEIGHBORHOOD.width, height: FIRST_NEIGHBORHOOD.height },
    pixelsPerUnit: PILOT_PIXELS_PER_UNIT,
    ground: { kind: 'urban-earth', dirtEdge: true },
    roads: [
      { id: 'avenida-central', orientation: 'horizontal', at: 7_150, width: 880, sidewalk: 150 },
      { id: 'calle-este', orientation: 'vertical', at: 11_150, width: 720, sidewalk: 150 },
    ],
    parks: FIRST_NEIGHBORHOOD.places
      .filter((place) => place.kind === 'parque')
      .map((place) => ({ id: `${place.id}-parque`, x: place.x, y: place.y })),
    buildings: [...pilotBuildings()],
    decorations: [...pilotDecorations()],
    coastal: [],
    interactionPoints,
  };
}
