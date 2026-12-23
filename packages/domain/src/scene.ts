/**
 * Modelo de escena territorial por datos, compartido por el cliente y las
 * herramientas de contenido.
 *
 * Vive en `@nemesis/domain` para que exista una sola implementación del
 * validador: el renderizador de Phaser y el exportador del registro de
 * contenido importan este mismo módulo. No hay reglas provinciales duplicadas.
 *
 * Unidades: la geometría se guarda en unidades de mundo del catálogo.
 * `pixelsPerUnit` convierte a píxeles solo al dibujar.
 *
 * Regla compartida: el validador y el renderizador usan las mismas constantes
 * de huella. Incluyen lo que Phaser dibuja de verdad: cuerpo, techo, sombra,
 * acera, etiqueta, marcas viales, mar, playa y muelle. Si una configuración
 * pasa la validación, no puede dibujar fuera de la escena.
 */
import { isContentTerritoryId, type ContentTerritoryId } from './territory-content.js';

export type EnvironmentProfile = 'INLAND' | 'COASTAL';

/**
 * Estado de publicación de una escena. No es lo mismo que "verificada":
 * `verified` exige una prueba reproducible de navegación acordada.
 * `synthetic` es una dimensión independiente del perfil de la escena.
 */
export type SceneContentStatus = 'draft' | 'review' | 'published' | 'verified' | 'retired';

export const SCENE_CONTENT_STATUSES: readonly SceneContentStatus[] = Object.freeze([
  'draft',
  'review',
  'published',
  'verified',
  'retired',
]);

/** Plantillas justificadas: una urbana interior, una costera y una de interior. */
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

export const ARCHETYPE_IDS: readonly ArchetypeId[] = Object.freeze([
  'bodega',
  'cadeca',
  'mercado',
  'escuela',
  'consultorio',
  'hospital',
  'farmacia',
  'postal',
  'delegacion',
  'banco',
  'restaurante',
  'cafeteria',
  'casa',
  'parque',
  'transporte',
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
  | { readonly kind: 'tree'; readonly x: number; readonly y: number; readonly variant: number }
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
  /** Radio lógico de la interacción. No es el tamaño del marcador. */
  readonly radius: number;
  readonly label: string;
  readonly app: SceneApp;
}

/**
 * Portal entre escenas (B3): una puerta dibujada en esta escena cuyo destino
 * es otra escena del paquete jugable. El validador de una sola escena
 * comprueba geometría y plantilla; que el destino exista y tenga portal de
 * vuelta lo comprueba el exportador del paquete, que ve todas las escenas.
 * Ausente equivale a "sin portales" (compatibilidad con escenas previas).
 */
export interface PortalSpec {
  readonly id: string;
  /** sceneId de la escena destino; nunca la propia escena. */
  readonly targetSceneId: string;
  readonly x: number;
  readonly y: number;
  /** Radio lógico de activación de la puerta, en unidades de mundo. */
  readonly radius: number;
  /** Texto visible de la puerta (p. ej. el lugar al que entra). */
  readonly label: string;
}

export interface TerritorySceneConfig {
  readonly sceneId: string;
  readonly templateId: SceneTemplateId;
  readonly environmentProfile: EnvironmentProfile;
  /**
   * Territorio del catálogo administrativo asociado al contenido, o null si la
   * escena es sintética y no representa un lugar real. Puede ser una provincia,
   * el municipio especial o un municipio; NO es el origen del personaje.
   */
  readonly territoryId: ContentTerritoryId | null;
  readonly synthetic: boolean;
  /** Estado de publicación; ausente equivale a `draft`. */
  readonly status?: SceneContentStatus;
  readonly size: SceneSize;
  readonly pixelsPerUnit: number;
  readonly ground: GroundSpec;
  readonly roads: readonly RoadSpec[];
  readonly parks: readonly ParkSpec[];
  readonly buildings: readonly BuildingSpec[];
  readonly decorations: readonly Decoration[];
  readonly coastal: readonly CoastalFeature[];
  readonly interactionPoints: readonly InteractionPointSpec[];
  /** Puertas a otras escenas del paquete; ausente equivale a ninguna. */
  readonly portals?: readonly PortalSpec[];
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
 * configuración de `urban-base`, no una plantilla nueva.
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
 * Margen que `drawPrefab` y la acera de `drawGround` añaden alrededor de la
 * huella del edificio: tejado (-4/+8), tanque y antena (-6), sombra (±5/+7) y
 * acera (±7). Se aplica en validación y en renderizado.
 */
export const BUILDING_VISUAL_PAD_PX = Object.freeze({
  left: 7,
  right: 7,
  top: 8,
  bottom: 8,
});

/** Caja de la etiqueta `1 · ARQUETIPO` que se dibuja bajo cada edificio. */
export const BUILDING_LABEL_PX = Object.freeze({ offsetY: 4, height: 18, charWidth: 9 });

/** Huella del parque que dibuja `drawParkPrefab`, centrada en el ancla. */
export const PARK_FOOTPRINT_PX: PixelFootprint = Object.freeze({
  width: 68,
  height: 48,
  offsetX: -34,
  offsetY: -24,
});

/** Huellas de las decoraciones, en píxeles relativas al ancla. */
export const DECORATION_FOOTPRINTS_PX: Readonly<Record<Decoration['kind'], PixelFootprint>> =
  Object.freeze({
    palm: Object.freeze({ width: 22, height: 30, offsetX: -10, offsetY: -26 }),
    tree: Object.freeze({ width: 24, height: 24, offsetX: -12, offsetY: -22 }),
    lamp: Object.freeze({ width: 24, height: 28, offsetX: -11, offsetY: -12 }),
    car: Object.freeze({ width: 24, height: 12, offsetX: -1, offsetY: -1 }),
    clothesline: Object.freeze({ width: 100, height: 14, offsetX: 0, offsetY: -2 }),
    crates: Object.freeze({ width: 92, height: 10, offsetX: 0, offsetY: -5 }),
    cart: Object.freeze({ width: 20, height: 15, offsetX: 0, offsetY: -4 }),
    domino: Object.freeze({ width: 18, height: 10, offsetX: 0, offsetY: 0 }),
  });

/** El muelle dibuja 6 px de tablón más 2 px de borde. */
export const JETTY_HEIGHT_PX = 8;

/**
 * Marcador visual de interacción. El radio lógico del punto es independiente:
 * el marcador se dibuja con `radius` px y una etiqueta a la derecha. La
 * etiqueta se desplaza a la izquierda (recorte explícito) cuando no cabe.
 */
export const INTERACTION_MARKER_PX = Object.freeze({
  radius: 7,
  stroke: 1,
  labelOffsetX: 7,
  labelOffsetY: -8,
  labelHeight: 22,
  charWidth: 9,
  paddingX: 6,
  marginX: 4,
});

export interface PixelBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function buildingVisualBox(building: BuildingSpec, scale: number): PixelBox {
  const x = building.x * scale;
  const y = building.y * scale;
  const width = building.width * scale;
  const height = building.height * scale;
  return {
    x: x - BUILDING_VISUAL_PAD_PX.left,
    y: y - BUILDING_VISUAL_PAD_PX.top,
    width: width + BUILDING_VISUAL_PAD_PX.left + BUILDING_VISUAL_PAD_PX.right,
    height: height + BUILDING_VISUAL_PAD_PX.top + BUILDING_VISUAL_PAD_PX.bottom,
  };
}

export function buildingLabelText(building: BuildingSpec, index: number): string {
  return `${index + 1} · ${building.archetype.toUpperCase()}`;
}

export function buildingLabelBox(building: BuildingSpec, index: number, scale: number): PixelBox {
  const text = buildingLabelText(building, index);
  const width = text.length * BUILDING_LABEL_PX.charWidth;
  const center = building.x * scale + (building.width * scale) / 2;
  return {
    x: center - width / 2,
    y: building.y * scale + building.height * scale + BUILDING_LABEL_PX.offsetY,
    width,
    height: BUILDING_LABEL_PX.height,
  };
}

/**
 * Caja real de la etiqueta de interacción. Es la misma para el validador y el
 * renderizador, de modo que el recorte no depende de Phaser.
 */
export function interactionLabelBox(
  point: Pick<InteractionPointSpec, 'x' | 'y' | 'label'>,
  scale: number,
  sceneWidthPx: number,
): PixelBox {
  const width =
    point.label.length * INTERACTION_MARKER_PX.charWidth + INTERACTION_MARKER_PX.paddingX;
  const maxX = sceneWidthPx - width - INTERACTION_MARKER_PX.marginX;
  const x = Math.max(
    INTERACTION_MARKER_PX.marginX,
    Math.min(point.x * scale + INTERACTION_MARKER_PX.labelOffsetX, maxX),
  );
  return {
    x,
    y: point.y * scale + INTERACTION_MARKER_PX.labelOffsetY,
    width,
    height: INTERACTION_MARKER_PX.labelHeight,
  };
}

export type FindingSeverity = 'error' | 'warning';

export interface SceneFinding {
  readonly code: string;
  readonly severity: FindingSeverity;
  readonly message: string;
}

const DECORATION_KINDS: ReadonlySet<string> = new Set(Object.keys(DECORATION_FOOTPRINTS_PX));
const COASTAL_KINDS: ReadonlySet<string> = new Set(['sea', 'beach', 'jetty']);
const ARCHETYPE_SET: ReadonlySet<string> = new Set(ARCHETYPE_IDS);
const SCENE_APPS: ReadonlySet<string> = new Set([
  'social',
  'chat',
  'economy',
  'missions',
  'profile',
]);

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function malformed(message: string): SceneFinding {
  return { code: 'MALFORMED_SCENE_CONFIG', severity: 'error', message };
}

/**
 * Frontera de parsing para datos externos (JSON, registro de contenido, API).
 * Detecta configuraciones incompletas o malformadas antes del validador
 * semántico. Devuelve el config ya tipado o la lista de errores estructurales.
 */
export function parseSceneConfig(
  value: unknown,
):
  | { readonly ok: true; readonly config: TerritorySceneConfig }
  | { readonly ok: false; readonly findings: readonly SceneFinding[] } {
  const findings: SceneFinding[] = [];
  if (!record(value)) {
    return { ok: false, findings: [malformed('la configuración debe ser un objeto')] };
  }
  const config = value;

  const requireString = (key: string, target: Record<string, unknown> = config): void => {
    if (typeof target[key] !== 'string') findings.push(malformed(`falta ${key} o no es texto`));
  };
  const requireNumber = (key: string, target: Record<string, unknown>): void => {
    if (!finite(target[key])) findings.push(malformed(`${key} debe ser un número finito`));
  };
  const requireArray = (key: string): readonly unknown[] => {
    const entry = config[key];
    if (!Array.isArray(entry)) {
      findings.push(malformed(`${key} debe ser una lista`));
      return [];
    }
    return entry;
  };

  requireString('sceneId');
  requireString('templateId');
  requireString('environmentProfile');
  if (config['territoryId'] !== null && typeof config['territoryId'] !== 'string') {
    findings.push(malformed('territoryId debe ser null o texto'));
  }
  if (
    config['status'] !== undefined &&
    (typeof config['status'] !== 'string' ||
      !(SCENE_CONTENT_STATUSES as readonly string[]).includes(config['status']))
  ) {
    findings.push(malformed('status debe ser un estado de contenido conocido'));
  }
  if (typeof config['synthetic'] !== 'boolean')
    findings.push(malformed('synthetic debe ser booleano'));
  requireNumber('pixelsPerUnit', config);

  if (!record(config['size'])) {
    findings.push(malformed('size debe ser un objeto'));
  } else {
    requireNumber('width', config['size']);
    requireNumber('height', config['size']);
  }
  if (!record(config['ground'])) {
    findings.push(malformed('ground debe ser un objeto'));
  } else {
    requireString('kind', config['ground']);
  }

  for (const [index, road] of requireArray('roads').entries()) {
    if (!record(road)) {
      findings.push(malformed(`roads[${index}] debe ser un objeto`));
      continue;
    }
    requireString('id', road);
    requireString('orientation', road);
    requireNumber('at', road);
    requireNumber('width', road);
    requireNumber('sidewalk', road);
  }
  for (const [index, park] of requireArray('parks').entries()) {
    if (!record(park)) {
      findings.push(malformed(`parks[${index}] debe ser un objeto`));
      continue;
    }
    requireString('id', park);
    requireNumber('x', park);
    requireNumber('y', park);
  }
  for (const [index, building] of requireArray('buildings').entries()) {
    if (!record(building)) {
      findings.push(malformed(`buildings[${index}] debe ser un objeto`));
      continue;
    }
    requireString('id', building);
    requireString('archetype', building);
    for (const key of ['x', 'y', 'width', 'height']) requireNumber(key, building);
  }
  for (const [index, decoration] of requireArray('decorations').entries()) {
    if (!record(decoration)) {
      findings.push(malformed(`decorations[${index}] debe ser un objeto`));
      continue;
    }
    requireString('kind', decoration);
    requireNumber('x', decoration);
    requireNumber('y', decoration);
    if (decoration['kind'] === 'palm' && !finite(decoration['variant'])) {
      findings.push(malformed(`decorations[${index}].variant debe ser un número`));
    }
    if (decoration['kind'] === 'tree' && !finite(decoration['variant'])) {
      findings.push(malformed(`decorations[${index}].variant debe ser un número`));
    }
    if (decoration['kind'] === 'car' && !finite(decoration['color'])) {
      findings.push(malformed(`decorations[${index}].color debe ser un número`));
    }
  }
  for (const [index, feature] of requireArray('coastal').entries()) {
    if (!record(feature)) {
      findings.push(malformed(`coastal[${index}] debe ser un objeto`));
      continue;
    }
    requireString('kind', feature);
    requireNumber('x', feature);
    requireNumber('y', feature);
    if (feature['kind'] === 'jetty') requireNumber('length', feature);
    else {
      requireNumber('width', feature);
      requireNumber('height', feature);
    }
  }
  for (const [index, point] of requireArray('interactionPoints').entries()) {
    if (!record(point)) {
      findings.push(malformed(`interactionPoints[${index}] debe ser un objeto`));
      continue;
    }
    for (const key of ['id', 'locationId', 'label', 'app']) requireString(key, point);
    for (const key of ['x', 'y', 'radius']) requireNumber(key, point);
  }
  if (config['portals'] !== undefined) {
    if (!Array.isArray(config['portals'])) {
      findings.push(malformed('portals debe ser una lista'));
    } else {
      for (const [index, portal] of config['portals'].entries()) {
        if (!record(portal)) {
          findings.push(malformed(`portals[${index}] debe ser un objeto`));
          continue;
        }
        for (const key of ['id', 'targetSceneId', 'label']) requireString(key, portal);
        for (const key of ['x', 'y', 'radius']) requireNumber(key, portal);
      }
    }
  }

  if (findings.length > 0) return { ok: false, findings };
  return { ok: true, config: config as unknown as TerritorySceneConfig };
}

/**
 * Valida un config de escena sin renderizarlo. Es independiente de Phaser, así
 * que se prueba en Node y sirve para configuraciones generadas por otras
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
  if (config.territoryId !== null && !isContentTerritoryId(config.territoryId)) {
    findings.push({
      code: 'INVALID_TERRITORY_ID',
      severity: 'error',
      message: 'territoryId debe ser null o un territorio existente del catálogo administrativo',
    });
  }
  if (
    config.status !== undefined &&
    !(SCENE_CONTENT_STATUSES as readonly string[]).includes(config.status)
  ) {
    findings.push({
      code: 'UNKNOWN_SCENE_STATUS',
      severity: 'error',
      message: `estado de escena desconocido: ${String(config.status)}`,
    });
  }
  if (config.synthetic && config.territoryId !== null) {
    findings.push({
      code: 'SYNTHETIC_SCENE_WITH_TERRITORY',
      severity: 'warning',
      message:
        'una escena sintética declara territorio: confirma que no se presenta como cartografía',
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
  const insidePx = (box: PixelBox): boolean | null => {
    if (sceneWidthPx === null || sceneHeightPx === null) return null;
    return (
      box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= sceneWidthPx &&
      box.y + box.height <= sceneHeightPx
    );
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
      const inside = insidePx({
        x: park.x * scale + PARK_FOOTPRINT_PX.offsetX,
        y: park.y * scale + PARK_FOOTPRINT_PX.offsetY,
        width: PARK_FOOTPRINT_PX.width,
        height: PARK_FOOTPRINT_PX.height,
      });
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
  for (const [index, building] of config.buildings.entries()) {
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
    if (scale !== null) {
      if (insidePx(buildingVisualBox(building, scale)) === false) {
        findings.push({
          code: 'BUILDING_VISUAL_OUTSIDE_SCENE',
          severity: 'error',
          message: `${building.id} dibuja techo, sombra o acera fuera de la escena`,
        });
      }
      if (insidePx(buildingLabelBox(building, index, scale)) === false) {
        findings.push({
          code: 'BUILDING_LABEL_OUTSIDE_SCENE',
          severity: 'error',
          message: `la etiqueta de ${building.id} sale de la escena`,
        });
      }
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
    if (decoration.kind === 'tree' && !finite(decoration.variant)) {
      findings.push({
        code: 'NON_FINITE_DECORATION_VARIANT',
        severity: 'error',
        message: 'árbol con variante no finita',
      });
    }
    if (scale !== null) {
      const footprint = DECORATION_FOOTPRINTS_PX[decoration.kind];
      const inside = insidePx({
        x: decoration.x * scale + footprint.offsetX,
        y: decoration.y * scale + footprint.offsetY,
        width: footprint.width,
        height: footprint.height,
      });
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
    if (scale !== null && feature.kind === 'jetty') {
      const drawnHeight = JETTY_HEIGHT_PX;
      const inside = insidePx({
        x: feature.x * scale,
        y: feature.y * scale,
        width: feature.length * scale,
        height: drawnHeight,
      });
      if (inside === false) {
        findings.push({
          code: 'JETTY_OUTSIDE_SCENE',
          severity: 'error',
          message: 'el muelle dibuja su altura fuera de la escena',
        });
      }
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
    if (!SCENE_APPS.has(point.app)) {
      findings.push({
        code: 'UNKNOWN_SCENE_APP',
        severity: 'error',
        message: `${point.id} usa una aplicación desconocida: ${String(point.app)}`,
      });
    }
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
    // El radio lógico se valida en unidades de mundo.
    const radius = finite(point.radius) && point.radius > 0 ? point.radius : 0;
    if (!insideUnits(point.x - radius, point.y - radius, radius * 2, radius * 2)) {
      findings.push({
        code: 'INTERACTION_POINT_OUTSIDE_SCENE',
        severity: 'error',
        message: `${point.id} con su radio lógico sale de la escena`,
      });
    }
    // La representación visual (círculo + etiqueta) se valida aparte.
    if (scale !== null && sceneWidthPx !== null && sceneHeightPx !== null) {
      const marker = INTERACTION_MARKER_PX.radius + INTERACTION_MARKER_PX.stroke;
      const markerBox: PixelBox = {
        x: point.x * scale - marker,
        y: point.y * scale - marker,
        width: marker * 2,
        height: marker * 2,
      };
      if (insidePx(markerBox) === false) {
        findings.push({
          code: 'INTERACTION_MARKER_OUTSIDE_SCENE',
          severity: 'error',
          message: `el marcador de ${point.id} sale de la escena`,
        });
      }
      const labelBox = interactionLabelBox(point, scale, sceneWidthPx);
      if (labelBox.width + INTERACTION_MARKER_PX.marginX * 2 > sceneWidthPx) {
        findings.push({
          code: 'INTERACTION_LABEL_TOO_WIDE',
          severity: 'error',
          message: `la etiqueta de ${point.id} no cabe en la escena`,
        });
      } else if (insidePx(labelBox) === false) {
        findings.push({
          code: 'INTERACTION_LABEL_OUTSIDE_SCENE',
          severity: 'error',
          message: `la etiqueta de ${point.id} sale de la escena`,
        });
      }
    }
  }

  const portals = config.portals ?? [];
  if (portals.length > 0 && !template.layers.includes('interaction-points')) {
    findings.push({
      code: 'TEMPLATE_WITHOUT_PORTALS',
      severity: 'error',
      message: `la plantilla ${template.id} no dibuja puertas entre escenas`,
    });
  }
  for (const portal of portals) {
    checkId(portal.id, 'DUPLICATE_PORTAL_ID');
    if (portal.targetSceneId.trim().length === 0 || portal.targetSceneId === config.sceneId) {
      findings.push({
        code: 'INVALID_PORTAL_TARGET',
        severity: 'error',
        message: `${portal.id} apunta a sí misma o a un destino vacío`,
      });
    }
    if (!finite(portal.radius) || portal.radius <= 0) {
      findings.push({
        code: 'NON_POSITIVE_PORTAL_RADIUS',
        severity: 'error',
        message: `${portal.id} debe tener radio finito y positivo`,
      });
    }
    if (!finite(portal.x) || !finite(portal.y)) {
      findings.push({
        code: 'NON_FINITE_PORTAL_POSITION',
        severity: 'error',
        message: `${portal.id} tiene posición no finita`,
      });
      continue;
    }
    // El radio lógico se valida en unidades de mundo, como los puntos.
    const portalRadius = finite(portal.radius) && portal.radius > 0 ? portal.radius : 0;
    if (!insideUnits(portal.x - portalRadius, portal.y - portalRadius, portalRadius * 2, portalRadius * 2)) {
      findings.push({
        code: 'PORTAL_OUTSIDE_SCENE',
        severity: 'error',
        message: `${portal.id} con su radio lógico sale de la escena`,
      });
    }
    // La representación visual reutiliza el marcador de interacción: la
    // puerta se dibuja con el mismo círculo y la misma caja de etiqueta.
    if (scale !== null && sceneWidthPx !== null && sceneHeightPx !== null) {
      const marker = INTERACTION_MARKER_PX.radius + INTERACTION_MARKER_PX.stroke;
      const markerBox: PixelBox = {
        x: portal.x * scale - marker,
        y: portal.y * scale - marker,
        width: marker * 2,
        height: marker * 2,
      };
      if (insidePx(markerBox) === false) {
        findings.push({
          code: 'PORTAL_MARKER_OUTSIDE_SCENE',
          severity: 'error',
          message: `el marcador de la puerta ${portal.id} sale de la escena`,
        });
      }
      const labelBox = interactionLabelBox(
        { x: portal.x, y: portal.y, label: portal.label },
        scale,
        sceneWidthPx,
      );
      if (labelBox.width + INTERACTION_MARKER_PX.marginX * 2 > sceneWidthPx) {
        findings.push({
          code: 'PORTAL_LABEL_TOO_WIDE',
          severity: 'error',
          message: `la etiqueta de la puerta ${portal.id} no cabe en la escena`,
        });
      } else if (insidePx(labelBox) === false) {
        findings.push({
          code: 'PORTAL_LABEL_OUTSIDE_SCENE',
          severity: 'error',
          message: `la etiqueta de la puerta ${portal.id} sale de la escena`,
        });
      }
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
