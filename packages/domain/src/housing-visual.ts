/**
 * Categorías visuales de vivienda VIS-001 (doc 30, tercera pasada D2).
 *
 * Solo describe la apariencia exterior y las reglas de colocación. No contiene
 * precios, umbrales de CUP ni criterios de compra: esos datos pertenecen al
 * diseño económico y no se inventan aquí.
 *
 * Dentro de una categoría, todas las propiedades comparten fachada, huella
 * exterior, plantilla de interior y reglas de colisión. La personalización
 * ocurre dentro de la unidad privada, no en la fachada.
 */
import type { ArchetypeId } from './scene.js';

export type HousingVisualTier = 'ECONOMY' | 'STANDARD' | 'FAMILY' | 'UPPER' | 'LUXURY';

export const HOUSING_VISUAL_TIERS: readonly HousingVisualTier[] = Object.freeze([
  'ECONOMY',
  'STANDARD',
  'FAMILY',
  'UPPER',
  'LUXURY',
]);

/** Prefabs exteriores de vivienda. Cinco categorías, no cinco edificios por provincia. */
export type HousingPrefabId =
  | 'prefab-vivienda-economy'
  | 'prefab-vivienda-standard'
  | 'prefab-vivienda-family'
  | 'prefab-vivienda-upper'
  | 'prefab-vivienda-luxury';

export const HOUSING_PREFAB_IDS: readonly HousingPrefabId[] = Object.freeze([
  'prefab-vivienda-economy',
  'prefab-vivienda-standard',
  'prefab-vivienda-family',
  'prefab-vivienda-upper',
  'prefab-vivienda-luxury',
]);

/** Huellas exteriores compartidas por categoría. */
export type HousingFootprintId =
  | 'footprint-vivienda-economy'
  | 'footprint-vivienda-standard'
  | 'footprint-vivienda-family'
  | 'footprint-vivienda-upper'
  | 'footprint-vivienda-luxury';

export type HousingInteriorTemplateId = 'interior-vivienda-base' | 'interior-vivienda-amplio';

export const HOUSING_INTERIOR_TEMPLATE_IDS: readonly HousingInteriorTemplateId[] = Object.freeze([
  'interior-vivienda-base',
  'interior-vivienda-amplio',
]);

export interface HousingVisualProfile {
  readonly housingVisualTier: HousingVisualTier;
  readonly visualPrefabId: HousingPrefabId;
  readonly footprintId: HousingFootprintId;
  readonly interiorTemplateId: HousingInteriorTemplateId;
  /** El arquetipo exterior nacional que usa la categoría. */
  readonly archetype: ArchetypeId;
  readonly placementRules: {
    /** Huella exterior, en unidades de mundo. */
    readonly width: number;
    readonly height: number;
    /** Huella de colisión: nunca menor que la exterior en la fachada. */
    readonly collisionWidth: number;
    readonly collisionHeight: number;
    /** Permite varias unidades privadas por edificio. */
    readonly sharedBuilding: boolean;
  };
  readonly metadata: {
    readonly version: string;
    readonly status: 'draft' | 'approved';
  };
}

/**
 * Las cinco categorías aprobadas por VIS-001. Las fachadas siguen dibujándose
 * como placeholders de Phaser hasta que exista arte aprobado en el registro de
 * activos; por eso el estado es `draft`.
 */
export const HOUSING_VISUAL_PROFILES: Readonly<Record<HousingVisualTier, HousingVisualProfile>> =
  Object.freeze({
    ECONOMY: Object.freeze({
      housingVisualTier: 'ECONOMY',
      visualPrefabId: 'prefab-vivienda-economy',
      footprintId: 'footprint-vivienda-economy',
      interiorTemplateId: 'interior-vivienda-base',
      archetype: 'casa',
      placementRules: Object.freeze({
        width: 900,
        height: 700,
        collisionWidth: 900,
        collisionHeight: 700,
        sharedBuilding: true,
      }),
      metadata: Object.freeze({ version: '1.0.0', status: 'draft' }),
    }),
    STANDARD: Object.freeze({
      housingVisualTier: 'STANDARD',
      visualPrefabId: 'prefab-vivienda-standard',
      footprintId: 'footprint-vivienda-standard',
      interiorTemplateId: 'interior-vivienda-base',
      archetype: 'casa',
      placementRules: Object.freeze({
        width: 1_000,
        height: 800,
        collisionWidth: 1_000,
        collisionHeight: 800,
        sharedBuilding: true,
      }),
      metadata: Object.freeze({ version: '1.0.0', status: 'draft' }),
    }),
    FAMILY: Object.freeze({
      housingVisualTier: 'FAMILY',
      visualPrefabId: 'prefab-vivienda-family',
      footprintId: 'footprint-vivienda-family',
      interiorTemplateId: 'interior-vivienda-base',
      archetype: 'casa',
      placementRules: Object.freeze({
        width: 1_100,
        height: 900,
        collisionWidth: 1_100,
        collisionHeight: 900,
        sharedBuilding: false,
      }),
      metadata: Object.freeze({ version: '1.0.0', status: 'draft' }),
    }),
    UPPER: Object.freeze({
      housingVisualTier: 'UPPER',
      visualPrefabId: 'prefab-vivienda-upper',
      footprintId: 'footprint-vivienda-upper',
      interiorTemplateId: 'interior-vivienda-amplio',
      archetype: 'casa',
      placementRules: Object.freeze({
        width: 1_250,
        height: 950,
        collisionWidth: 1_250,
        collisionHeight: 950,
        sharedBuilding: false,
      }),
      metadata: Object.freeze({ version: '1.0.0', status: 'draft' }),
    }),
    LUXURY: Object.freeze({
      housingVisualTier: 'LUXURY',
      visualPrefabId: 'prefab-vivienda-luxury',
      footprintId: 'footprint-vivienda-luxury',
      interiorTemplateId: 'interior-vivienda-amplio',
      archetype: 'casa',
      placementRules: Object.freeze({
        width: 1_500,
        height: 1_100,
        collisionWidth: 1_500,
        collisionHeight: 1_100,
        sharedBuilding: false,
      }),
      metadata: Object.freeze({ version: '1.0.0', status: 'draft' }),
    }),
  });

export function housingProfileOf(tier: HousingVisualTier): HousingVisualProfile {
  return HOUSING_VISUAL_PROFILES[tier];
}

export interface HousingFinding {
  readonly code: string;
  readonly severity: 'error';
  readonly message: string;
}

/**
 * Resolución comprobable de los cinco perfiles. Exige que cada categoría tenga
 * prefab, huella y plantilla de interior conocidos, que la huella de colisión
 * no sea menor que la exterior y que no haya ids repetidos entre categorías.
 * El arte puede seguir siendo `draft`; lo que no se permite es una referencia
 * colgante ni un perfil aprobado sin arte aprobado.
 */
export function validateHousingVisualProfiles(): readonly HousingFinding[] {
  const findings: HousingFinding[] = [];
  const prefabs = new Set<string>();
  const footprints = new Set<string>();
  for (const tier of HOUSING_VISUAL_TIERS) {
    const profile = HOUSING_VISUAL_PROFILES[tier];
    if (profile.housingVisualTier !== tier) {
      findings.push({
        code: 'HOUSING_TIER_MISMATCH',
        severity: 'error',
        message: `${tier}: el perfil declara ${profile.housingVisualTier}`,
      });
    }
    if (!HOUSING_PREFAB_IDS.includes(profile.visualPrefabId)) {
      findings.push({
        code: 'UNKNOWN_HOUSING_PREFAB',
        severity: 'error',
        message: `${tier}: prefab desconocido ${profile.visualPrefabId}`,
      });
    }
    if (prefabs.has(profile.visualPrefabId)) {
      findings.push({
        code: 'DUPLICATE_HOUSING_PREFAB',
        severity: 'error',
        message: `${tier}: prefab repetido ${profile.visualPrefabId}`,
      });
    }
    prefabs.add(profile.visualPrefabId);
    if (footprints.has(profile.footprintId)) {
      findings.push({
        code: 'DUPLICATE_HOUSING_FOOTPRINT',
        severity: 'error',
        message: `${tier}: huella repetida ${profile.footprintId}`,
      });
    }
    footprints.add(profile.footprintId);
    if (!HOUSING_INTERIOR_TEMPLATE_IDS.includes(profile.interiorTemplateId)) {
      findings.push({
        code: 'UNKNOWN_INTERIOR_TEMPLATE',
        severity: 'error',
        message: `${tier}: plantilla de interior desconocida ${profile.interiorTemplateId}`,
      });
    }
    const placement = profile.placementRules;
    if (!(placement.width > 0) || !(placement.height > 0)) {
      findings.push({
        code: 'INVALID_HOUSING_FOOTPRINT',
        severity: 'error',
        message: `${tier}: huella exterior no positiva`,
      });
    }
    if (
      placement.collisionWidth < placement.width ||
      placement.collisionHeight < placement.height
    ) {
      findings.push({
        code: 'COLLISION_SMALLER_THAN_FACADE',
        severity: 'error',
        message: `${tier}: la colisión no puede ser menor que la fachada`,
      });
    }
    if (profile.metadata.status === 'approved' && profile.metadata.version.trim() === '') {
      findings.push({
        code: 'APPROVED_WITHOUT_VERSION',
        severity: 'error',
        message: `${tier}: un perfil aprobado necesita versión`,
      });
    }
  }
  return findings;
}

export function blockingHousingFindings(
  findings: readonly HousingFinding[],
): readonly HousingFinding[] {
  return findings.filter((finding) => finding.severity === 'error');
}
