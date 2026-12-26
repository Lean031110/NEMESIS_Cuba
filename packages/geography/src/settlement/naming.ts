/**
 * Nombres del mundo generado.
 *
 * Son nombres de juego: no identifican calles ni barrios reales. Se derivan de
 * la semilla para que una ciudad conserve su identidad al regenerarse.
 */
import { createRng, type DeterministicRng } from '../rng.js';
import type { BuildingArchetype, BlockUse, SettlementType } from '../types.js';

const AVENUE_NAMES = [
  'Avenida Central',
  'Avenida de la Libertad',
  'Avenida de los Mártires',
  'Avenida del Puerto',
  'Avenida de la Paz',
  'Avenida de los Pinos',
  'Avenida del Río',
  'Avenida del Parque',
  'Avenida de la Playa',
  'Avenida de la Industria',
  'Avenida de la Universidad',
  'Avenida del Estadio',
] as const;

const DISTRICT_NAMES = [
  'El Vedado Nuevo',
  'La Esperanza',
  'San Rafael',
  'Santa Marta',
  'Los Pinos',
  'La Ceiba',
  'El Progreso',
  'Monte Alto',
  'Las Palmas',
  'La Gloria',
  'El Mirador',
  'La Loma',
  'Vista Alegre',
  'El Remanso',
  'La Caridad',
  'San Antonio',
  'La Marina',
  'El Canal',
] as const;

const DISTRICT_PREFIX = ['Reparto', 'Barrio', 'Zona', 'Consejo'] as const;

const BUSINESS_NAMES = [
  'La Esquina',
  'El Progreso',
  'La Esperanza',
  'La Palma',
  'El Vecino',
  'La Caridad',
  'El Sol',
  'La Fuente',
  'El Rincón',
  'La Estrella',
  'El Muelle',
  'La Cumbre',
  'El Lago',
  'La Vega',
] as const;

export function streetNames(
  seed: number,
  verticalCount: number,
  horizontalCount: number,
): { readonly vertical: readonly string[]; readonly horizontal: readonly string[] } {
  const rng = createRng(`${seed}|street-names`);
  const used = new Set<string>();
  const unique = (base: string): string => {
    if (!used.has(base)) {
      used.add(base);
      return base;
    }
    let index = 2;
    while (used.has(`${base} ${index}`)) index += 1;
    const value = `${base} ${index}`;
    used.add(value);
    return value;
  };
  const vertical: string[] = [];
  const shuffled = rng.shuffle(AVENUE_NAMES);
  for (let index = 0; index < verticalCount; index += 1) {
    if (index === 0) {
      vertical.push(unique('Avenida Primera'));
    } else if (index < shuffled.length) {
      vertical.push(unique(shuffled[index - 1]!));
    } else {
      vertical.push(unique(`Avenida ${index + 1}`));
    }
  }
  const horizontal: string[] = [];
  for (let index = 0; index < horizontalCount; index += 1) {
    horizontal.push(
      unique(index < 3 ? `Calle ${index + 1}` : `Calle ${String.fromCharCode(65 + index - 3)}`),
    );
  }
  return { vertical, horizontal };
}

export function districtName(rng: DeterministicRng, index: number): string {
  const prefix = DISTRICT_PREFIX[index % DISTRICT_PREFIX.length]!;
  const name = rng.pick(DISTRICT_NAMES);
  return `${prefix} ${name}`;
}

const ARCHETYPE_LABEL: Readonly<Record<BuildingArchetype, string>> = Object.freeze({
  bodega: 'Bodega',
  cadeca: 'CADECA',
  mercado: 'Mercado agropecuario',
  escuela: 'Escuela primaria',
  consultorio: 'Consultorio médico',
  hospital: 'Hospital municipal',
  farmacia: 'Farmacia',
  postal: 'Oficina de correos',
  delegacion: 'Delegación municipal',
  banco: 'Banco',
  restaurante: 'Restaurante',
  cafeteria: 'Cafetería',
  casa: 'Casa',
  parque: 'Parque',
  transporte: 'Terminal de transporte',
  taller: 'Taller',
  gasolinera: 'Gasolinera',
  industria: 'Fábrica',
});

export function buildingName(
  rng: DeterministicRng,
  archetype: BuildingArchetype,
  type: SettlementType,
): string {
  const base = ARCHETYPE_LABEL[archetype];
  if (archetype === 'casa') {
    return `${base} ${rng.int(1, 240)}`;
  }
  if (archetype === 'consultorio') {
    return `${base} ${rng.int(1, 48)}`;
  }
  if (archetype === 'escuela') {
    return `${base} ${rng.pick(['José Martí', 'Frank País', 'Camilo Cienfuegos', 'Rita Longa', 'Raúl Gómez'])}`;
  }
  if (archetype === 'parque') {
    return `Parque ${rng.pick(DISTRICT_NAMES)}`;
  }
  if (type === 'rural-community') {
    return `${base} del Consejo`;
  }
  return `${base} ${rng.pick(BUSINESS_NAMES)}`;
}

export function blockUseLabel(use: BlockUse): string {
  switch (use) {
    case 'residential':
      return 'Residencial';
    case 'commercial':
      return 'Comercial';
    case 'institutional':
      return 'Institucional';
    case 'industrial':
      return 'Industrial';
    case 'open-space':
      return 'Espacio abierto';
    case 'mixed':
      return 'Mixto';
  }
}
