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

export interface HousingVisualProfile {
  readonly housingVisualTier: HousingVisualTier;
  readonly visualPrefabId: string;
  readonly footprintId: string;
  readonly interiorTemplateId: string;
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
