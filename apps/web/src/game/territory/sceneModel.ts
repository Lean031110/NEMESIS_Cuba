/**
 * Modelo de escena territorial por datos.
 *
 * Una escena se describe con un `TerritorySceneConfig`: qué plantilla usa, qué
 * perfil ambiental declara, qué capas tiene y qué elementos contiene. El
 * renderizador consume el modelo; no hay reglas provinciales en Phaser.
 *
 * Unidades: todo se guarda en unidades de mundo del catálogo. `pixelsPerUnit`
 * convierte a píxeles solo al dibujar, como el contrato del registro de
 * contenido exige.
 */

export type EnvironmentProfile = 'INLAND' | 'COASTAL';

/** Plantillas justificadas: una urbana interior, una costera y una de interior de edificio. */
export type SceneTemplateId = 'urban-base' | 'coastal-base' | 'interior-base';

export type LayerId =
  | 'ground'
  | 'roads'
  | 'parks'
  | 'buildings'
  | 'street-furniture'
  | 'coastal'
  | 'interaction-points';

/** Arquetipos visuales compartidos a escala nacional (VIS-001). */
export type ArchetypeId =
  'bodega' | 'consultorio' | 'escuela' | 'casa' | 'mercado' | 'delegacion' | 'parque';

export interface SceneSize {
  readonly width: number;
  readonly height: number;
}

export interface GroundSpec {
  /** `urban-earth` es el conjunto terrestre común; no implica mar ni playa. */
  readonly kind: 'urban-earth' | 'interior-floor';
  readonly dirtEdge?: boolean;
}

export interface RoadSpec {
  readonly id: string;
  readonly orientation: 'horizontal' | 'vertical';
  /** Coordenada del borde superior/izquierdo de la calzada, en unidades de mundo. */
  readonly at: number;
  readonly width: number;
  /** Ancho de la acera a cada lado. */
  readonly sidewalk: number;
}

export interface ParkSpec {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export interface BuildingSpec {
  readonly id: string;
  readonly archetype: ArchetypeId;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type Decoration =
  | { readonly kind: 'palm'; readonly x: number; readonly y: number; readonly variant: number }
  | { readonly kind: 'lamp'; readonly x: number; readonly y: number }
  | { readonly kind: 'car'; readonly x: number; readonly y: number; readonly color: number }
  | { readonly kind: 'clothesline'; readonly x: number; readonly y: number }
  | { readonly kind: 'crates'; readonly x: number; readonly y: number }
  | { readonly kind: 'cart'; readonly x: number; readonly y: number }
  | { readonly kind: 'domino'; readonly x: number; readonly y: number };

/** Elementos del conjunto costero. Solo son válidos en un perfil COASTAL. */
export type CoastalFeature =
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
  | { readonly kind: 'jetty'; readonly x: number; readonly y: number; readonly length: number };

export type SceneApp = 'social' | 'chat' | 'economy' | 'missions' | 'profile';

export interface InteractionPointSpec {
  readonly id: string;
  /** Id estable del lugar en el catálogo o del dominio; nunca el nombre visible. */
  readonly locationId: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly label: string;
  readonly app: SceneApp;
}

export interface TerritorySceneConfig {
  readonly sceneId: string;
  readonly templateId: SceneTemplateId;
  readonly environmentProfile: EnvironmentProfile;
  /** Territorio del catálogo al que se asocia la escena, o null si no está verificado. */
  readonly territoryId: string | null;
  readonly synthetic: boolean;
  readonly size: SceneSize;
  readonly pixelsPerUnit: number;
  readonly ground: GroundSpec;
  readonly roads: readonly RoadSpec[];
  readonly parks: readonly ParkSpec[];
  readonly buildings: readonly BuildingSpec[];
  readonly decorations: readonly Decoration[];
  readonly coastal: readonly CoastalFeature[];
  readonly interactionPoints: readonly InteractionPointSpec[];
}

export interface SceneTemplate {
  readonly id: SceneTemplateId;
  readonly label: string;
  readonly environmentProfile: EnvironmentProfile | 'ANY';
  readonly layers: readonly LayerId[];
  readonly allowsCoastalFeatures: boolean;
}

/**
 * Tres plantillas, no más. Una zona comercial o residencial es una
 * configuración de `urban-base`, no una plantilla nueva: así no se multiplica
 * el código por cada tipo de barrio.
 */
export const SCENE_TEMPLATES: Readonly<Record<SceneTemplateId, SceneTemplate>> = Object.freeze({
  'urban-base': Object.freeze({
    id: 'urban-base',
    label: 'Zona urbana interior',
    environmentProfile: 'INLAND',
    layers: Object.freeze<LayerId[]>([
      'ground',
      'roads',
      'parks',
      'buildings',
      'street-furniture',
      'interaction-points',
    ]),
    allowsCoastalFeatures: false,
  }),
  'coastal-base': Object.freeze({
    id: 'coastal-base',
    label: 'Zona urbana costera',
    environmentProfile: 'COASTAL',
    layers: Object.freeze<LayerId[]>([
      'ground',
      'roads',
      'parks',
      'coastal',
      'buildings',
      'street-furniture',
      'interaction-points',
    ]),
    allowsCoastalFeatures: true,
  }),
  'interior-base': Object.freeze({
    id: 'interior-base',
    label: 'Interior de edificio',
    environmentProfile: 'ANY',
    layers: Object.freeze<LayerId[]>(['ground', 'interaction-points']),
    allowsCoastalFeatures: false,
  }),
});

export type FindingSeverity = 'error' | 'warning';

export interface SceneFinding {
  readonly code: string;
  readonly severity: FindingSeverity;
  readonly message: string;
}

/**
 * Valida un config de escena sin renderizarlo. Es independiente de Phaser, así
 * que se puede probar en Node.
 */
export function validateSceneConfig(config: TerritorySceneConfig): readonly SceneFinding[] {
  const findings: SceneFinding[] = [];
  const template = SCENE_TEMPLATES[config.templateId];

  if (config.size.width <= 0 || config.size.height <= 0) {
    findings.push({
      code: 'NON_POSITIVE_SIZE',
      severity: 'error',
      message: 'el tamaño de la escena debe ser positivo',
    });
  }
  if (config.pixelsPerUnit <= 0) {
    findings.push({
      code: 'INVALID_SCALE',
      severity: 'error',
      message: 'pixelsPerUnit debe ser positivo',
    });
  }
  if (
    template.environmentProfile !== 'ANY' &&
    template.environmentProfile !== config.environmentProfile
  ) {
    findings.push({
      code: 'TEMPLATE_PROFILE_MISMATCH',
      severity: 'error',
      message: `la plantilla ${template.id} exige perfil ${template.environmentProfile}`,
    });
  }
  if (config.environmentProfile === 'INLAND' && config.coastal.length > 0) {
    findings.push({
      code: 'COASTAL_ELEMENT_IN_INLAND',
      severity: 'error',
      message: 'un perfil INLAND no admite mar, playa ni muelle',
    });
  }
  if (!template.allowsCoastalFeatures && config.coastal.length > 0) {
    findings.push({
      code: 'TEMPLATE_WITHOUT_COAST',
      severity: 'error',
      message: `la plantilla ${template.id} no tiene capa costera`,
    });
  }
  if (
    template.layers.includes('coastal') &&
    config.environmentProfile === 'COASTAL' &&
    config.coastal.length === 0
  ) {
    findings.push({
      code: 'COASTAL_WITHOUT_FEATURES',
      severity: 'warning',
      message: 'la escena se declara costera pero no tiene ningún elemento costero',
    });
  }

  const ids = new Set<string>();
  const checkId = (id: string, code: string): void => {
    if (ids.has(id)) {
      findings.push({ code, severity: 'error', message: `id duplicado: ${id}` });
    }
    ids.add(id);
  };

  const inside = (x: number, y: number, width = 0, height = 0): boolean =>
    x >= 0 && y >= 0 && x + width <= config.size.width && y + height <= config.size.height;

  for (const road of config.roads) checkId(road.id, 'DUPLICATE_ROAD_ID');
  for (const park of config.parks) {
    checkId(park.id, 'DUPLICATE_PARK_ID');
    if (!inside(park.x, park.y)) {
      findings.push({
        code: 'PARK_OUTSIDE_SCENE',
        severity: 'error',
        message: `${park.id} fuera de la escena`,
      });
    }
  }
  for (const building of config.buildings) {
    checkId(building.id, 'DUPLICATE_BUILDING_ID');
    if (building.width <= 0 || building.height <= 0) {
      findings.push({
        code: 'NON_POSITIVE_FOOTPRINT',
        severity: 'error',
        message: `${building.id} sin huella`,
      });
    }
    if (!inside(building.x, building.y, building.width, building.height)) {
      findings.push({
        code: 'BUILDING_OUTSIDE_SCENE',
        severity: 'error',
        message: `${building.id} fuera de la escena`,
      });
    }
  }
  for (const point of config.interactionPoints) {
    checkId(point.id, 'DUPLICATE_INTERACTION_ID');
    if (!inside(point.x, point.y)) {
      findings.push({
        code: 'INTERACTION_POINT_OUTSIDE_SCENE',
        severity: 'error',
        message: `${point.id} fuera de la escena`,
      });
    }
  }

  const buildingBoxes = config.buildings.map((building) => ({
    id: building.id,
    x1: building.x,
    y1: building.y,
    x2: building.x + building.width,
    y2: building.y + building.height,
  }));
  for (const [index, box] of buildingBoxes.entries()) {
    for (const other of buildingBoxes.slice(index + 1)) {
      if (box.x1 < other.x2 && other.x1 < box.x2 && box.y1 < other.y2 && other.y1 < box.y2) {
        findings.push({
          code: 'BUILDINGS_OVERLAP',
          severity: 'warning',
          message: `${box.id} y ${other.id} se solapan`,
        });
      }
    }
  }

  for (const feature of config.coastal) {
    const width = 'width' in feature ? feature.width : feature.length;
    const height = 'height' in feature ? feature.height : 0;
    if (!inside(feature.x, feature.y, width, height)) {
      findings.push({
        code: 'COASTAL_FEATURE_OUTSIDE_SCENE',
        severity: 'error',
        message: `elemento costero ${feature.kind} fuera de la escena`,
      });
    }
  }

  if (!template.layers.includes('buildings') && config.buildings.length > 0) {
    findings.push({
      code: 'TEMPLATE_WITHOUT_BUILDINGS',
      severity: 'error',
      message: `la plantilla ${template.id} no dibuja edificios`,
    });
  }

  return findings;
}

export function blockingFindings(findings: readonly SceneFinding[]): readonly SceneFinding[] {
  return findings.filter((finding) => finding.severity === 'error');
}
