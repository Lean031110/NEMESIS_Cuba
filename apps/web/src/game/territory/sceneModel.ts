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
 *
 * Regla compartida: el validador y el renderizador usan las mismas constantes
 * de huella (`PARK_FOOTPRINT_PX`, `DECORATION_FOOTPRINTS_PX`). Si una
 * configuración pasa la validación, no puede dibujar fuera de la escena.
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
  'bodega' | 'consultorio' | 'escuela' | 'casa' | 'mercado' | 'delegacion' | 'banco' | 'parque';

export const ARCHETYPE_IDS: readonly ArchetypeId[] = Object.freeze([
  'bodega',
  'consultorio',
  'escuela',
  'casa',
  'mercado',
  'delegacion',
  'banco',
  'parque',
]);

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

export interface PixelFootprint {
  readonly width: number;
  readonly height: number;
  /** Desplazamiento en píxeles desde el ancla hasta la esquina superior izquierda. */
  readonly offsetX: number;
  readonly offsetY: number;
}

/**
 * Huella del parque que dibuja `drawParkPrefab`, en píxeles y centrada en el
 * ancla. El validador y el renderizador importan esta misma constante.
 */
export const PARK_FOOTPRINT_PX: PixelFootprint = Object.freeze({
  width: 68,
  height: 48,
  offsetX: -34,
  offsetY: -24,
});

/**
 * Huellas de las decoraciones, en píxeles relativas al ancla. Los valores
 * negativos de `offsetY` representan piezas que se dibujan hacia arriba.
 */
export const DECORATION_FOOTPRINTS_PX: Readonly<Record<Decoration['kind'], PixelFootprint>> =
  Object.freeze({
    palm: Object.freeze({ width: 22, height: 30, offsetX: -10, offsetY: -26 }),
    lamp: Object.freeze({ width: 24, height: 28, offsetX: -11, offsetY: -12 }),
    car: Object.freeze({ width: 24, height: 12, offsetX: -1, offsetY: -1 }),
    clothesline: Object.freeze({ width: 100, height: 14, offsetX: 0, offsetY: -2 }),
    crates: Object.freeze({ width: 92, height: 10, offsetX: 0, offsetY: -5 }),
    cart: Object.freeze({ width: 20, height: 15, offsetX: 0, offsetY: -4 }),
    domino: Object.freeze({ width: 18, height: 10, offsetX: 0, offsetY: 0 }),
  });

export type FindingSeverity = 'error' | 'warning';

export interface SceneFinding {
  readonly code: string;
  readonly severity: FindingSeverity;
  readonly message: string;
}

const DECORATION_KINDS: ReadonlySet<string> = new Set(Object.keys(DECORATION_FOOTPRINTS_PX));
const COASTAL_KINDS: ReadonlySet<string> = new Set(['sea', 'beach', 'jetty']);
const ARCHETYPE_SET: ReadonlySet<string> = new Set(ARCHETYPE_IDS);

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Valida un config de escena sin renderizarlo. Es independiente de Phaser, así
 * que se puede probar en Node y sirve para configuraciones generadas por otras
 * herramientas o agentes.
 */
export function validateSceneConfig(config: TerritorySceneConfig): readonly SceneFinding[] {
  const findings: SceneFinding[] = [];
  const template = (SCENE_TEMPLATES as Record<string, SceneTemplate | undefined>)[
    config.templateId
  ];
  if (template === undefined) {
    findings.push({
      code: 'UNKNOWN_SCENE_TEMPLATE',
      severity: 'error',
      message: `la plantilla ${String(config.templateId)} no existe`,
    });
    return findings;
  }

  if (config.sceneId.trim().length === 0) {
    findings.push({
      code: 'INVALID_SCENE_ID',
      severity: 'error',
      message: 'sceneId no puede estar vacío',
    });
  }
  if (config.territoryId !== null && config.territoryId.trim().length === 0) {
    findings.push({
      code: 'INVALID_TERRITORY_ID',
      severity: 'error',
      message: 'territoryId debe ser null o un id no vacío',
    });
  }

  const sizeValid =
    finite(config.size.width) &&
    finite(config.size.height) &&
    config.size.width > 0 &&
    config.size.height > 0;
  if (!sizeValid) {
    findings.push({
      code:
        finite(config.size.width) && finite(config.size.height)
          ? 'NON_POSITIVE_SIZE'
          : 'NON_FINITE_SIZE',
      severity: 'error',
      message: 'el tamaño de la escena debe ser finito y positivo',
    });
  }

  const scaleValid = finite(config.pixelsPerUnit) && config.pixelsPerUnit > 0;
  if (!scaleValid) {
    findings.push({
      code: finite(config.pixelsPerUnit) ? 'INVALID_SCALE' : 'NON_FINITE_SCALE',
      severity: 'error',
      message: 'pixelsPerUnit debe ser finito y positivo',
    });
  }

  if (config.environmentProfile !== 'INLAND' && config.environmentProfile !== 'COASTAL') {
    findings.push({
      code: 'INVALID_ENVIRONMENT_PROFILE',
      severity: 'error',
      message: 'el perfil ambiental debe ser INLAND o COASTAL',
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

  // Un único espacio de identificadores: dos elementos de categorías distintas
  // tampoco pueden repetir id.
  const ids = new Set<string>();
  const checkId = (id: string, code: string): void => {
    if (typeof id !== 'string' || id.trim().length === 0) {
      findings.push({
        code: 'INVALID_ID',
        severity: 'error',
        message: `id vacío o no textual en ${code}`,
      });
      return;
    }
    if (ids.has(id)) {
      findings.push({ code, severity: 'error', message: `id duplicado: ${id}` });
    }
    ids.add(id);
  };

  const scale = scaleValid ? config.pixelsPerUnit : null;
  const sceneWidthPx = sizeValid && scale !== null ? config.size.width * scale : null;
  const sceneHeightPx = sizeValid && scale !== null ? config.size.height * scale : null;
  const insidePx = (x: number, y: number, width: number, height: number): boolean | null => {
    if (sceneWidthPx === null || sceneHeightPx === null) return null;
    return x >= 0 && y >= 0 && x + width <= sceneWidthPx && y + height <= sceneHeightPx;
  };
  const insideUnits = (x: number, y: number, width = 0, height = 0): boolean => {
    if (!sizeValid) return true;
    return x >= 0 && y >= 0 && x + width <= config.size.width && y + height <= config.size.height;
  };

  if (config.roads.length > 0 && !template.layers.includes('roads')) {
    findings.push({
      code: 'TEMPLATE_WITHOUT_ROADS',
      severity: 'error',
      message: `la plantilla ${template.id} no dibuja carreteras`,
    });
  }
  for (const road of config.roads) {
    checkId(road.id, 'DUPLICATE_ROAD_ID');
    if (road.orientation !== 'horizontal' && road.orientation !== 'vertical') {
      findings.push({
        code: 'INVALID_ROAD_ORIENTATION',
        severity: 'error',
        message: `${road.id} tiene orientación desconocida`,
      });
    }
    if (!finite(road.width) || road.width <= 0) {
      findings.push({
        code: 'NON_POSITIVE_ROAD_WIDTH',
        severity: 'error',
        message: `${road.id} debe tener ancho finito y positivo`,
      });
    }
    if (!finite(road.sidewalk) || road.sidewalk < 0) {
      findings.push({
        code: 'INVALID_ROAD_SIDEWALK',
        severity: 'error',
        message: `${road.id} debe tener acera finita y no negativa`,
      });
    }
    if (
      finite(road.at) &&
      finite(road.width) &&
      finite(road.sidewalk) &&
      (road.orientation === 'horizontal' || road.orientation === 'vertical')
    ) {
      const crosses = road.orientation === 'horizontal' ? config.size.height : config.size.width;
      if (road.at - road.sidewalk < 0 || road.at + road.width + road.sidewalk > crosses) {
        findings.push({
          code: 'ROAD_OUTSIDE_SCENE',
          severity: 'error',
          message: `${road.id} sale de la escena con sus aceras`,
        });
      }
    }
    if (!finite(road.at)) {
      findings.push({
        code: 'NON_FINITE_ROAD_POSITION',
        severity: 'error',
        message: `${road.id} tiene posición no finita`,
      });
    }
  }

  if (config.parks.length > 0 && !template.layers.includes('parks')) {
    findings.push({
      code: 'TEMPLATE_WITHOUT_PARKS',
      severity: 'error',
      message: `la plantilla ${template.id} no dibuja parques`,
    });
  }
  for (const park of config.parks) {
    checkId(park.id, 'DUPLICATE_PARK_ID');
    if (!finite(park.x) || !finite(park.y)) {
      findings.push({
        code: 'NON_FINITE_PARK_POSITION',
        severity: 'error',
        message: `${park.id} tiene posición no finita`,
      });
      continue;
    }
    if (scale !== null) {
      const inside = insidePx(
        park.x * scale + PARK_FOOTPRINT_PX.offsetX,
        park.y * scale + PARK_FOOTPRINT_PX.offsetY,
        PARK_FOOTPRINT_PX.width,
        PARK_FOOTPRINT_PX.height,
      );
      if (inside === false) {
        findings.push({
          code: 'PARK_OUTSIDE_SCENE',
          severity: 'error',
          message: `${park.id} dibuja su huella fuera de la escena`,
        });
      }
    } else if (!insideUnits(park.x, park.y)) {
      findings.push({
        code: 'PARK_OUTSIDE_SCENE',
        severity: 'error',
        message: `${park.id} fuera de la escena`,
      });
    }
  }

  if (config.buildings.length > 0 && !template.layers.includes('buildings')) {
    findings.push({
      code: 'TEMPLATE_WITHOUT_BUILDINGS',
      severity: 'error',
      message: `la plantilla ${template.id} no dibuja edificios`,
    });
  }
  for (const building of config.buildings) {
    checkId(building.id, 'DUPLICATE_BUILDING_ID');
    if (!ARCHETYPE_SET.has(building.archetype)) {
      findings.push({
        code: 'UNKNOWN_ARCHETYPE',
        severity: 'error',
        message: `${building.id} usa un arquetipo desconocido: ${String(building.archetype)}`,
      });
    }
    if (
      !finite(building.x) ||
      !finite(building.y) ||
      !finite(building.width) ||
      !finite(building.height)
    ) {
      findings.push({
        code: 'NON_FINITE_BUILDING',
        severity: 'error',
        message: `${building.id} tiene medidas no finitas`,
      });
      continue;
    }
    if (building.width <= 0 || building.height <= 0) {
      findings.push({
        code: 'NON_POSITIVE_FOOTPRINT',
        severity: 'error',
        message: `${building.id} sin huella positiva`,
      });
    }
    if (!insideUnits(building.x, building.y, building.width, building.height)) {
      findings.push({
        code: 'BUILDING_OUTSIDE_SCENE',
        severity: 'error',
        message: `${building.id} fuera de la escena`,
      });
    }
  }

  if (config.decorations.length > 0 && !template.layers.includes('street-furniture')) {
    findings.push({
      code: 'TEMPLATE_WITHOUT_DECORATIONS',
      severity: 'error',
      message: `la plantilla ${template.id} no dibuja mobiliario`,
    });
  }
  for (const decoration of config.decorations) {
    if (!DECORATION_KINDS.has(decoration.kind)) {
      findings.push({
        code: 'UNKNOWN_DECORATION_KIND',
        severity: 'error',
        message: `decoración desconocida: ${String(decoration.kind)}`,
      });
      continue;
    }
    if (!finite(decoration.x) || !finite(decoration.y)) {
      findings.push({
        code: 'NON_FINITE_DECORATION_POSITION',
        severity: 'error',
        message: `decoración ${decoration.kind} con posición no finita`,
      });
      continue;
    }
    if (decoration.kind === 'palm' && !finite(decoration.variant)) {
      findings.push({
        code: 'NON_FINITE_DECORATION_VARIANT',
        severity: 'error',
        message: 'palmera con variante no finita',
      });
    }
    if (scale !== null) {
      const footprint = DECORATION_FOOTPRINTS_PX[decoration.kind];
      const inside = insidePx(
        decoration.x * scale + footprint.offsetX,
        decoration.y * scale + footprint.offsetY,
        footprint.width,
        footprint.height,
      );
      if (inside === false) {
        findings.push({
          code: 'DECORATION_OUTSIDE_SCENE',
          severity: 'error',
          message: `decoración ${decoration.kind} dibuja fuera de la escena`,
        });
      }
    } else if (!insideUnits(decoration.x, decoration.y)) {
      findings.push({
        code: 'DECORATION_OUTSIDE_SCENE',
        severity: 'error',
        message: `decoración ${decoration.kind} fuera de la escena`,
      });
    }
  }

  for (const feature of config.coastal) {
    if (!COASTAL_KINDS.has(feature.kind)) {
      findings.push({
        code: 'UNKNOWN_COASTAL_KIND',
        severity: 'error',
        message: `elemento costero desconocido: ${String(feature.kind)}`,
      });
      continue;
    }
    const width = 'width' in feature ? feature.width : feature.length;
    const height = 'height' in feature ? feature.height : 0;
    if (!finite(feature.x) || !finite(feature.y) || !finite(width) || !finite(height)) {
      findings.push({
        code: 'NON_FINITE_COASTAL_FEATURE',
        severity: 'error',
        message: `elemento costero ${feature.kind} con medidas no finitas`,
      });
      continue;
    }
    if (width <= 0 || height < 0) {
      findings.push({
        code: 'NON_POSITIVE_COASTAL_DIMENSION',
        severity: 'error',
        message: `elemento costero ${feature.kind} sin dimensiones positivas`,
      });
    }
    if (!insideUnits(feature.x, feature.y, width, height)) {
      findings.push({
        code: 'COASTAL_FEATURE_OUTSIDE_SCENE',
        severity: 'error',
        message: `elemento costero ${feature.kind} fuera de la escena`,
      });
    }
  }

  if (config.interactionPoints.length > 0 && !template.layers.includes('interaction-points')) {
    findings.push({
      code: 'TEMPLATE_WITHOUT_INTERACTION_POINTS',
      severity: 'error',
      message: `la plantilla ${template.id} no tiene puntos de interacción`,
    });
  }
  for (const point of config.interactionPoints) {
    checkId(point.id, 'DUPLICATE_INTERACTION_ID');
    if (!finite(point.radius) || point.radius <= 0) {
      findings.push({
        code: 'NON_POSITIVE_INTERACTION_RADIUS',
        severity: 'error',
        message: `${point.id} debe tener radio finito y positivo`,
      });
    }
    if (!finite(point.x) || !finite(point.y)) {
      findings.push({
        code: 'NON_FINITE_INTERACTION_POSITION',
        severity: 'error',
        message: `${point.id} tiene posición no finita`,
      });
      continue;
    }
    const radius = finite(point.radius) && point.radius > 0 ? point.radius : 0;
    if (!insideUnits(point.x - radius, point.y - radius, radius * 2, radius * 2)) {
      findings.push({
        code: 'INTERACTION_POINT_OUTSIDE_SCENE',
        severity: 'error',
        message: `${point.id} con su radio sale de la escena`,
      });
    }
  }

  const buildingBoxes = config.buildings
    .filter(
      (building) =>
        finite(building.x) &&
        finite(building.y) &&
        finite(building.width) &&
        finite(building.height) &&
        building.width > 0 &&
        building.height > 0,
    )
    .map((building) => ({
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

  return findings;
}

export function blockingFindings(findings: readonly SceneFinding[]): readonly SceneFinding[] {
  return findings.filter((finding) => finding.severity === 'error');
}
