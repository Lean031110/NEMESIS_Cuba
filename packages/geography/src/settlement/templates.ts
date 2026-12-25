/**
 * Plantillas de asentamiento.
 *
 * No hay 168 mapas escritos a mano ni una plantilla única: cada tipo de
 * asentamiento declara tamaño, densidad, red vial y programa de servicios. La
 * semilla decide la variante concreta dentro de la plantilla.
 */
import type { BuildingArchetype, EnvironmentProfile, SettlementType } from '../types.js';

export interface SettlementTemplate {
  readonly type: SettlementType;
  readonly label: string;
  readonly width: number;
  readonly height: number;
  /** Número de manzanas por eje; las calzadas son una más por eje. */
  readonly columns: number;
  readonly rows: number;
  readonly margin: number;
  readonly avenueEvery: number;
  readonly avenueWidth: number;
  readonly streetWidth: number;
  readonly residentialWidth: number;
  readonly sidewalk: number;
  readonly blockGap: number;
  readonly maxBuildingsPerEdge: number;
  readonly mandatoryArchetypes: readonly BuildingArchetype[];
  readonly optionalArchetypes: readonly BuildingArchetype[];
  readonly buildingChance: number;
  readonly parkRatio: number;
  readonly industrial: boolean;
  readonly profiles: readonly EnvironmentProfile[];
}

const MANDATORY_BASE: readonly BuildingArchetype[] = [
  'bodega',
  'consultorio',
  'escuela',
  'delegacion',
  'transporte',
];

const TEMPLATE_LIST: readonly SettlementTemplate[] = [
  {
    type: 'metropolis',
    label: 'Gran ciudad',
    width: 2_200,
    height: 1_700,
    columns: 7,
    rows: 5,
    margin: 150,
    avenueEvery: 2,
    avenueWidth: 52,
    streetWidth: 32,
    residentialWidth: 24,
    sidewalk: 8,
    blockGap: 8,
    maxBuildingsPerEdge: 2,
    mandatoryArchetypes: [
      ...MANDATORY_BASE,
      'hospital',
      'mercado',
      'banco',
      'farmacia',
      'postal',
      'restaurante',
      'cafeteria',
      'cadeca',
    ],
    optionalArchetypes: ['casa', 'taller', 'gasolinera', 'industria'],
    buildingChance: 0.92,
    parkRatio: 0.16,
    industrial: true,
    profiles: ['URBAN', 'INLAND', 'COASTAL', 'INDUSTRIAL'],
  },
  {
    type: 'provincial-capital',
    label: 'Capital provincial',
    width: 1_900,
    height: 1_500,
    columns: 6,
    rows: 5,
    margin: 140,
    avenueEvery: 2,
    avenueWidth: 46,
    streetWidth: 30,
    residentialWidth: 23,
    sidewalk: 7,
    blockGap: 8,
    maxBuildingsPerEdge: 2,
    mandatoryArchetypes: [
      ...MANDATORY_BASE,
      'hospital',
      'mercado',
      'banco',
      'farmacia',
      'restaurante',
      'postal',
    ],
    optionalArchetypes: ['casa', 'cafeteria', 'cadeca', 'taller', 'gasolinera'],
    buildingChance: 0.87,
    parkRatio: 0.15,
    industrial: true,
    profiles: ['URBAN', 'INLAND', 'COASTAL', 'MOUNTAIN'],
  },
  {
    type: 'medium-city',
    label: 'Ciudad mediana',
    width: 1_650,
    height: 1_350,
    columns: 5,
    rows: 4,
    margin: 130,
    avenueEvery: 2,
    avenueWidth: 42,
    streetWidth: 28,
    residentialWidth: 22,
    sidewalk: 7,
    blockGap: 8,
    maxBuildingsPerEdge: 2,
    mandatoryArchetypes: [...MANDATORY_BASE, 'mercado', 'banco', 'farmacia', 'restaurante'],
    optionalArchetypes: ['casa', 'cafeteria', 'cadeca', 'taller'],
    buildingChance: 0.83,
    parkRatio: 0.16,
    industrial: false,
    profiles: ['URBAN', 'INLAND', 'COASTAL'],
  },
  {
    type: 'municipal-seat',
    label: 'Cabecera municipal',
    width: 1_500,
    height: 1_200,
    columns: 4,
    rows: 4,
    margin: 120,
    avenueEvery: 2,
    avenueWidth: 38,
    streetWidth: 26,
    residentialWidth: 20,
    sidewalk: 6,
    blockGap: 8,
    maxBuildingsPerEdge: 2,
    mandatoryArchetypes: [...MANDATORY_BASE, 'mercado', 'farmacia', 'restaurante'],
    optionalArchetypes: ['casa', 'cafeteria', 'banco', 'cadeca', 'taller'],
    buildingChance: 0.8,
    parkRatio: 0.17,
    industrial: false,
    profiles: ['URBAN', 'INLAND', 'COASTAL'],
  },
  {
    type: 'town',
    label: 'Pueblo',
    width: 1_250,
    height: 1_000,
    columns: 4,
    rows: 3,
    margin: 110,
    avenueEvery: 3,
    avenueWidth: 32,
    streetWidth: 24,
    residentialWidth: 18,
    sidewalk: 5,
    blockGap: 8,
    maxBuildingsPerEdge: 2,
    mandatoryArchetypes: [...MANDATORY_BASE, 'mercado', 'farmacia'],
    optionalArchetypes: ['casa', 'cafeteria', 'restaurante', 'taller'],
    buildingChance: 0.72,
    parkRatio: 0.18,
    industrial: false,
    profiles: ['URBAN', 'RURAL', 'INLAND', 'COASTAL'],
  },
  {
    type: 'rural-community',
    label: 'Comunidad rural',
    width: 1_000,
    height: 800,
    columns: 3,
    rows: 3,
    margin: 100,
    avenueEvery: 3,
    avenueWidth: 28,
    streetWidth: 20,
    residentialWidth: 16,
    sidewalk: 4,
    blockGap: 10,
    maxBuildingsPerEdge: 2,
    mandatoryArchetypes: ['bodega', 'consultorio', 'escuela', 'delegacion'],
    optionalArchetypes: ['casa', 'parque', 'transporte'],
    buildingChance: 0.58,
    parkRatio: 0.22,
    industrial: false,
    profiles: ['RURAL', 'INLAND', 'MOUNTAIN', 'COASTAL'],
  },
  {
    type: 'coastal-resort',
    label: 'Asentamiento turístico costero',
    width: 1_350,
    height: 1_050,
    columns: 4,
    rows: 3,
    margin: 120,
    avenueEvery: 2,
    avenueWidth: 38,
    streetWidth: 26,
    residentialWidth: 20,
    sidewalk: 7,
    blockGap: 8,
    maxBuildingsPerEdge: 2,
    mandatoryArchetypes: [...MANDATORY_BASE, 'restaurante', 'cafeteria', 'banco', 'mercado'],
    optionalArchetypes: ['casa', 'taller', 'gasolinera'],
    buildingChance: 0.76,
    parkRatio: 0.2,
    industrial: false,
    profiles: ['COASTAL', 'URBAN', 'SPECIAL'],
  },
  {
    type: 'industrial-zone',
    label: 'Zona industrial',
    width: 1_700,
    height: 1_300,
    columns: 5,
    rows: 4,
    margin: 135,
    avenueEvery: 2,
    avenueWidth: 46,
    streetWidth: 30,
    residentialWidth: 24,
    sidewalk: 7,
    blockGap: 9,
    maxBuildingsPerEdge: 1,
    mandatoryArchetypes: [...MANDATORY_BASE, 'taller', 'gasolinera', 'mercado'],
    optionalArchetypes: ['industria', 'casa', 'cafeteria'],
    buildingChance: 0.8,
    parkRatio: 0.1,
    industrial: true,
    profiles: ['INDUSTRIAL', 'URBAN', 'COASTAL', 'INLAND'],
  },
];

export const SETTLEMENT_TEMPLATES: Readonly<Record<SettlementType, SettlementTemplate>> =
  Object.freeze(
    Object.fromEntries(TEMPLATE_LIST.map((template) => [template.type, template])) as Record<
      SettlementType,
      SettlementTemplate
    >,
  );

export function templateFor(type: SettlementType): SettlementTemplate {
  return SETTLEMENT_TEMPLATES[type];
}
