/**
 * Exportación de un paquete de asentamiento al formato de escena que dibuja
 * Phaser (`TerritorySceneConfig` de `@nemesis/domain`).
 *
 * El paquete geográfico es más rico que la escena: el grafo completo, los
 * interiores y los portales viven en el paquete; la escena es la proyección
 * visual validada. Los edificios usan arquetipos compartidos para no crear
 * estilos por municipio.
 */
import { contentHash, type CanonicalValue } from '../canonical.js';
import { createRng } from '../rng.js';
import { GENERATOR_VERSION, type BuildingArchetype, type SettlementPackage } from '../types.js';

export type SceneArchetype =
  | 'bodega'
  | 'cadeca'
  | 'mercado'
  | 'escuela'
  | 'consultorio'
  | 'hospital'
  | 'farmacia'
  | 'postal'
  | 'delegacion'
  | 'banco'
  | 'restaurante'
  | 'cafeteria'
  | 'casa'
  | 'parque'
  | 'transporte';

const ARCHETYPE_MAP: Readonly<Record<BuildingArchetype, SceneArchetype>> = Object.freeze({
  bodega: 'bodega',
  cadeca: 'cadeca',
  mercado: 'mercado',
  escuela: 'escuela',
  consultorio: 'consultorio',
  hospital: 'hospital',
  farmacia: 'farmacia',
  postal: 'postal',
  delegacion: 'delegacion',
  banco: 'banco',
  restaurante: 'restaurante',
  cafeteria: 'cafeteria',
  casa: 'casa',
  parque: 'parque',
  transporte: 'transporte',
  taller: 'bodega',
  gasolinera: 'transporte',
  industria: 'transporte',
});

export interface ExportedScene {
  readonly sceneId: string;
  readonly templateId: 'urban-base' | 'coastal-base';
  readonly environmentProfile: 'COASTAL' | 'INLAND';
  readonly territoryId: string;
  readonly synthetic: boolean;
  readonly status: 'published';
  readonly size: { readonly width: number; readonly height: number };
  readonly pixelsPerUnit: number;
  readonly ground: { readonly kind: 'urban-earth'; readonly dirtEdge?: boolean };
  readonly roads: readonly {
    readonly id: string;
    readonly orientation: 'horizontal' | 'vertical';
    readonly at: number;
    readonly width: number;
    readonly sidewalk: number;
  }[];
  readonly parks: readonly { readonly id: string; readonly x: number; readonly y: number }[];
  readonly buildings: readonly {
    readonly id: string;
    readonly archetype: SceneArchetype;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[];
  readonly decorations: readonly (
    | { readonly kind: 'palm'; readonly x: number; readonly y: number; readonly variant: number }
    | { readonly kind: 'lamp'; readonly x: number; readonly y: number }
    | { readonly kind: 'car'; readonly x: number; readonly y: number; readonly color: number }
  )[];
  readonly coastal: readonly (
    | {
        readonly kind: 'sea';
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
      }
    | {
        readonly kind: 'beach';
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
      }
  )[];
  readonly interactionPoints: readonly {
    readonly id: string;
    readonly locationId: string;
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly label: string;
    readonly app: 'social' | 'chat' | 'economy' | 'missions' | 'profile';
  }[];
}

export const SCENE_PIXELS_PER_UNIT = 4;

export function exportSettlementScene(pkg: SettlementPackage): ExportedScene {
  const rng = createRng(`scene-export|${pkg.manifest.municipalityCode}|${pkg.hash}`);
  const width = pkg.bounds.width;
  const height = pkg.bounds.height;
  const coastal = pkg.coast !== null;

  const coastalFeatures: ExportedScene['coastal'][number][] = [];
  if (pkg.coast !== null) {
    if (pkg.coast.side === 'south') {
      coastalFeatures.push({
        kind: 'beach',
        x: 0,
        y: height - pkg.coast.seaHeight - pkg.coast.beachHeight,
        width,
        height: pkg.coast.beachHeight,
      });
      coastalFeatures.push({
        kind: 'sea',
        x: 0,
        y: height - pkg.coast.seaHeight,
        width,
        height: pkg.coast.seaHeight,
      });
    } else {
      coastalFeatures.push({ kind: 'sea', x: 0, y: 0, width, height: pkg.coast.seaHeight });
      coastalFeatures.push({
        kind: 'beach',
        x: 0,
        y: pkg.coast.seaHeight,
        width,
        height: pkg.coast.beachHeight,
      });
    }
  }

  const buildings = pkg.buildings.map((building) => ({
    id: building.id,
    archetype: ARCHETYPE_MAP[building.archetype],
    x: building.x,
    y: building.y,
    width: building.width,
    height: building.height,
  }));

  const servicesByBuilding = new Map<string, (typeof pkg.services)[number]>();
  for (const service of pkg.services) {
    if (!servicesByBuilding.has(service.buildingId))
      servicesByBuilding.set(service.buildingId, service);
  }
  const interactionPoints = [...servicesByBuilding.values()]
    .map((service) => {
      const building = pkg.buildings.find((item) => item.id === service.buildingId);
      if (building === undefined) return null;
      return {
        id: `ip-${building.id}`,
        locationId: building.id,
        x: Math.round(building.x + building.width / 2),
        y: Math.round(building.y + building.height / 2),
        radius: 12,
        label: service.label,
        app: service.app,
      };
    })
    .filter((point): point is NonNullable<typeof point> => point !== null);

  const decorations: ExportedScene['decorations'][number][] = [];
  for (const park of pkg.parks.slice(0, 6)) {
    decorations.push({
      kind: 'palm',
      x: park.center.x + rng.int(-8, 8),
      y: park.center.y + rng.int(-5, 5),
      variant: rng.int(0, 2),
    });
  }
  for (const road of pkg.roads) {
    if (decorations.length >= 28) break;
    if (road.orientation === 'vertical' && road.roadClass === 'avenue') {
      decorations.push({
        kind: 'lamp',
        x: road.at + road.width + road.sidewalk,
        y: rng.int(Math.round(height * 0.2), Math.round(height * 0.8)),
      });
    }
    if (road.orientation === 'horizontal' && road.roadClass !== 'avenue') {
      decorations.push({
        kind: 'car',
        x: rng.int(Math.round(width * 0.15), Math.round(width * 0.85)),
        y: road.at + Math.round(road.width / 2),
        color: rng.int(0, 5),
      });
    }
  }

  return {
    sceneId: pkg.manifest.sceneId,
    templateId: coastal ? 'coastal-base' : 'urban-base',
    environmentProfile: coastal ? 'COASTAL' : 'INLAND',
    territoryId: pkg.manifest.municipalityId,
    synthetic: true,
    status: 'published',
    size: { width, height },
    pixelsPerUnit: SCENE_PIXELS_PER_UNIT,
    ground: {
      kind: 'urban-earth',
      ...(pkg.manifest.environmentTags.includes('RURAL') ? { dirtEdge: true } : {}),
    },
    roads: pkg.roads.map((road) => ({
      id: `scene-${road.id}`,
      orientation: road.orientation,
      at: road.at,
      width: road.width,
      sidewalk: road.sidewalk,
    })),
    parks: pkg.parks.map((park) => ({ id: park.id, x: park.center.x, y: park.center.y })),
    buildings,
    decorations,
    coastal: coastalFeatures,
    interactionPoints,
  };
}

export interface SettlementSceneBundle {
  readonly format: 'nemesis.settlement-scenes/1';
  readonly contentVersion: string;
  readonly generatorVersion: string;
  readonly provinceCode: string;
  readonly scenes: readonly ExportedScene[];
  readonly manifest: readonly {
    readonly sceneId: string;
    readonly municipalityId: string;
    readonly municipalityCode: string;
    readonly contentHash: string;
    readonly sceneHash: string;
  }[];
  readonly contentHash: string;
}

export function exportSceneBundle(
  provinceCode: string,
  packages: readonly SettlementPackage[],
): SettlementSceneBundle {
  const scenes = packages.map(exportSettlementScene);
  const manifest = packages.map((pkg, index) => ({
    sceneId: pkg.manifest.sceneId,
    municipalityId: pkg.manifest.municipalityId,
    municipalityCode: pkg.manifest.municipalityCode,
    contentHash: pkg.hash,
    sceneHash: contentHash(scenes[index] as unknown as CanonicalValue),
  }));
  const projection: Omit<SettlementSceneBundle, 'contentHash'> = {
    format: 'nemesis.settlement-scenes/1',
    contentVersion: packages[0]?.manifest.contentVersion ?? '',
    generatorVersion: GENERATOR_VERSION,
    provinceCode,
    scenes,
    manifest,
  };
  return {
    ...projection,
    contentHash: contentHash(projection as unknown as CanonicalValue),
  };
}

export function verifySceneBundle(value: unknown): value is SettlementSceneBundle {
  if (typeof value !== 'object' || value === null) return false;
  const bundle = value as Partial<SettlementSceneBundle>;
  if (bundle.format !== 'nemesis.settlement-scenes/1') return false;
  if (typeof bundle.contentHash !== 'string' || !Array.isArray(bundle.scenes)) return false;
  const { contentHash: hash, ...rest } = bundle;
  return contentHash(rest as unknown as CanonicalValue) === hash;
}
