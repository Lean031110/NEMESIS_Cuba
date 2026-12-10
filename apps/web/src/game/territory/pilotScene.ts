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

/** Arquetipos de los seis edificios del barrio, en el orden autoritativo. */
const BUILDING_ARCHETYPES: readonly ArchetypeId[] = [
  'bodega',
  'consultorio',
  'escuela',
  'casa',
  'mercado',
  'delegacion',
];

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
  const buildings: BuildingSpec[] = FIRST_NEIGHBORHOOD.obstacles.map((obstacle, index) => ({
    id: `edificio-${index + 1}`,
    archetype: BUILDING_ARCHETYPES[index % BUILDING_ARCHETYPES.length] ?? 'casa',
    x: obstacle.x,
    y: obstacle.y,
    width: obstacle.width,
    height: obstacle.height,
  }));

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
    buildings,
    decorations: pilotDecorations(),
    coastal: [],
    interactionPoints,
  };
}
