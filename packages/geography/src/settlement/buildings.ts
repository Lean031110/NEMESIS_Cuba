/**
 * Catálogo modular de edificios y servicios.
 *
 * Añadir un arquetipo no obliga a tocar el generador de cada ciudad: basta con
 * declarar su huella, su categoría, sus servicios y su plano interior.
 */
import type {
  BuildingArchetype,
  BuildingCategory,
  EnvironmentProfile,
  InteriorDoor,
  InteriorPlan,
  InteriorRoom,
  RoomKind,
  ServiceRecord,
} from '../types.js';

export interface ArchetypeSpec {
  readonly archetype: BuildingArchetype;
  readonly category: BuildingCategory;
  readonly width: number;
  readonly height: number;
  readonly interactive: boolean;
  readonly interior: 'home' | 'commerce' | 'school' | 'health' | 'office' | null;
  readonly services: readonly string[];
  readonly app: ServiceRecord['app'] | null;
  readonly capacity: number;
  readonly hours: string | null;
  readonly profiles: readonly EnvironmentProfile[];
}

const ALL_PROFILES: readonly EnvironmentProfile[] = [
  'URBAN',
  'RURAL',
  'INLAND',
  'COASTAL',
  'MOUNTAIN',
  'INDUSTRIAL',
  'SPECIAL',
];

export const ARCHETYPE_SPECS: Readonly<Record<BuildingArchetype, ArchetypeSpec>> = Object.freeze({
  casa: Object.freeze({
    archetype: 'casa',
    category: 'residential',
    width: 26,
    height: 20,
    interactive: false,
    interior: 'home',
    services: [],
    app: null,
    capacity: 4,
    hours: null,
    profiles: ALL_PROFILES,
  }),
  bodega: Object.freeze({
    archetype: 'bodega',
    category: 'commercial',
    width: 30,
    height: 22,
    interactive: true,
    interior: 'commerce',
    services: ['commerce', 'ration-book'],
    app: 'economy',
    capacity: 12,
    hours: '08:00-18:00',
    profiles: ALL_PROFILES,
  }),
  cadeca: Object.freeze({
    archetype: 'cadeca',
    category: 'commercial',
    width: 24,
    height: 20,
    interactive: true,
    interior: 'commerce',
    services: ['currency-exchange'],
    app: 'economy',
    capacity: 8,
    hours: '09:00-17:00',
    profiles: ['URBAN', 'COASTAL', 'SPECIAL'] as const,
  }),
  mercado: Object.freeze({
    archetype: 'mercado',
    category: 'commercial',
    width: 44,
    height: 32,
    interactive: true,
    interior: 'commerce',
    services: ['market', 'food'],
    app: 'economy',
    capacity: 60,
    hours: '06:00-16:00',
    profiles: ALL_PROFILES,
  }),
  escuela: Object.freeze({
    archetype: 'escuela',
    category: 'institutional',
    width: 56,
    height: 38,
    interactive: true,
    interior: 'school',
    services: ['education'],
    app: 'social',
    capacity: 240,
    hours: '07:30-16:30',
    profiles: ALL_PROFILES,
  }),
  consultorio: Object.freeze({
    archetype: 'consultorio',
    category: 'institutional',
    width: 36,
    height: 28,
    interactive: true,
    interior: 'health',
    services: ['primary-health'],
    app: 'missions',
    capacity: 16,
    hours: '08:00-17:00',
    profiles: ALL_PROFILES,
  }),
  hospital: Object.freeze({
    archetype: 'hospital',
    category: 'institutional',
    width: 66,
    height: 44,
    interactive: true,
    interior: 'health',
    services: ['emergency', 'hospitalization'],
    app: 'missions',
    capacity: 180,
    hours: '24h',
    profiles: ['URBAN', 'COASTAL', 'SPECIAL'] as const,
  }),
  farmacia: Object.freeze({
    archetype: 'farmacia',
    category: 'commercial',
    width: 28,
    height: 22,
    interactive: true,
    interior: 'commerce',
    services: ['pharmacy'],
    app: 'economy',
    capacity: 10,
    hours: '08:00-20:00',
    profiles: ALL_PROFILES,
  }),
  postal: Object.freeze({
    archetype: 'postal',
    category: 'institutional',
    width: 30,
    height: 24,
    interactive: true,
    interior: 'office',
    services: ['postal'],
    app: 'social',
    capacity: 12,
    hours: '08:30-17:30',
    profiles: ['URBAN', 'COASTAL', 'SPECIAL'] as const,
  }),
  delegacion: Object.freeze({
    archetype: 'delegacion',
    category: 'institutional',
    width: 44,
    height: 34,
    interactive: true,
    interior: 'office',
    services: ['government', 'procedures'],
    app: 'profile',
    capacity: 40,
    hours: '08:30-16:30',
    profiles: ALL_PROFILES,
  }),
  banco: Object.freeze({
    archetype: 'banco',
    category: 'commercial',
    width: 38,
    height: 28,
    interactive: true,
    interior: 'office',
    services: ['banking'],
    app: 'economy',
    capacity: 24,
    hours: '08:30-16:00',
    profiles: ['URBAN', 'COASTAL', 'SPECIAL'] as const,
  }),
  restaurante: Object.freeze({
    archetype: 'restaurante',
    category: 'commercial',
    width: 34,
    height: 26,
    interactive: true,
    interior: 'commerce',
    services: ['food', 'social'],
    app: 'economy',
    capacity: 48,
    hours: '11:00-23:00',
    profiles: ALL_PROFILES,
  }),
  cafeteria: Object.freeze({
    archetype: 'cafeteria',
    category: 'commercial',
    width: 28,
    height: 22,
    interactive: true,
    interior: 'commerce',
    services: ['food'],
    app: 'economy',
    capacity: 24,
    hours: '07:00-22:00',
    profiles: ALL_PROFILES,
  }),
  parque: Object.freeze({
    archetype: 'parque',
    category: 'public-space',
    width: 0,
    height: 0,
    interactive: true,
    interior: null,
    services: ['recreation', 'social'],
    app: 'social',
    capacity: 120,
    hours: null,
    profiles: ALL_PROFILES,
  }),
  transporte: Object.freeze({
    archetype: 'transporte',
    category: 'transport',
    width: 36,
    height: 26,
    interactive: true,
    interior: 'office',
    services: ['transport'],
    app: 'missions',
    capacity: 120,
    hours: '05:00-23:00',
    profiles: ALL_PROFILES,
  }),
  taller: Object.freeze({
    archetype: 'taller',
    category: 'industrial',
    width: 38,
    height: 28,
    interactive: true,
    interior: 'commerce',
    services: ['repair'],
    app: 'economy',
    capacity: 12,
    hours: '08:00-18:00',
    profiles: ALL_PROFILES,
  }),
  gasolinera: Object.freeze({
    archetype: 'gasolinera',
    category: 'industrial',
    width: 40,
    height: 26,
    interactive: true,
    interior: 'commerce',
    services: ['fuel'],
    app: 'economy',
    capacity: 8,
    hours: '24h',
    profiles: ALL_PROFILES,
  }),
  industria: Object.freeze({
    archetype: 'industria',
    category: 'industrial',
    width: 70,
    height: 48,
    interactive: false,
    interior: null,
    services: ['production'],
    app: null,
    capacity: 300,
    hours: '06:00-18:00',
    profiles: ['URBAN', 'INDUSTRIAL', 'COASTAL', 'INLAND'] as const,
  }),
});

export function archetypeSpec(archetype: BuildingArchetype): ArchetypeSpec {
  return ARCHETYPE_SPECS[archetype];
}

/** Servicios esenciales que deben existir en cualquier asentamiento. */
export const ESSENTIAL_SERVICES: readonly string[] = Object.freeze([
  'commerce',
  'primary-health',
  'education',
  'government',
]);

interface RoomTemplate {
  readonly kind: RoomKind;
  readonly name: string;
  readonly weight: number;
}

const INTERIOR_TEMPLATES: Readonly<
  Record<NonNullable<ArchetypeSpec['interior']>, readonly RoomTemplate[]>
> = Object.freeze({
  home: [
    { kind: 'living', name: 'Sala', weight: 1.5 },
    { kind: 'kitchen', name: 'Cocina', weight: 1 },
    { kind: 'bedroom', name: 'Dormitorio', weight: 1.2 },
    { kind: 'bathroom', name: 'Baño', weight: 0.7 },
  ],
  commerce: [
    { kind: 'counter', name: 'Mostrador', weight: 1.6 },
    { kind: 'storage', name: 'Almacén', weight: 1 },
    { kind: 'bathroom', name: 'Baño', weight: 0.5 },
  ],
  school: [
    { kind: 'classroom', name: 'Aula 1', weight: 1.4 },
    { kind: 'classroom', name: 'Aula 2', weight: 1.2 },
    { kind: 'office', name: 'Dirección', weight: 0.8 },
    { kind: 'bathroom', name: 'Baño', weight: 0.5 },
  ],
  health: [
    { kind: 'ward', name: 'Sala de espera', weight: 1.4 },
    { kind: 'office', name: 'Consulta', weight: 1.2 },
    { kind: 'storage', name: 'Depósito', weight: 0.6 },
    { kind: 'bathroom', name: 'Baño', weight: 0.4 },
  ],
  office: [
    { kind: 'office', name: 'Oficina', weight: 1.5 },
    { kind: 'counter', name: 'Ventanilla', weight: 1 },
    { kind: 'storage', name: 'Archivo', weight: 0.6 },
  ],
});

/**
 * Plano interior determinista. El pasillo ocupa la banda del acceso y todas las
 * habitaciones abren a él: no hay habitaciones inalcanzables.
 */
export function generateInterior(
  buildingId: string,
  interiorId: string,
  width: number,
  height: number,
  entrance: {
    readonly x: number;
    readonly y: number;
    readonly side: 'north' | 'south' | 'east' | 'west';
  },
  origin: { readonly x: number; readonly y: number },
  template: NonNullable<ArchetypeSpec['interior']>,
): InteriorPlan {
  const horizontalEntrance = entrance.side === 'north' || entrance.side === 'south';
  const hallDepth = Math.max(10, Math.round((horizontalEntrance ? height : width) * 0.28));
  const hall: InteriorRoom = {
    id: `${interiorId}-hall`,
    name: 'Pasillo de acceso',
    kind: 'hall',
    x: entrance.side === 'east' ? width - hallDepth : 0,
    y: entrance.side === 'south' ? height - hallDepth : 0,
    width: horizontalEntrance ? width : hallDepth,
    height: horizontalEntrance ? hallDepth : height,
  };

  const rooms: InteriorRoom[] = [hall];
  const hallBeforeRooms = entrance.side === 'north' || entrance.side === 'west';
  const availableWidth = horizontalEntrance ? width : width - hallDepth;
  const availableHeight = horizontalEntrance ? height - hallDepth : height;
  const roomsOriginX = horizontalEntrance ? 0 : hallBeforeRooms ? hallDepth : 0;
  const roomsOriginY = horizontalEntrance ? (hallBeforeRooms ? hallDepth : 0) : 0;
  const specs = INTERIOR_TEMPLATES[template];
  const usable = Math.max(1, Math.floor(horizontalEntrance ? availableWidth : availableHeight));
  const count = Math.max(1, Math.min(specs.length, Math.floor(usable / 8)));
  const selected = specs.slice(0, count);
  const slice = usable / count;
  const roomOrigin = (horizontalEntrance ? roomsOriginX : roomsOriginY) as number;
  selected.forEach((spec, index) => {
    const start = roomOrigin + Math.floor(index * slice);
    const end =
      roomOrigin +
      Math.min(usable, Math.floor((index + 1) * slice) - (index === count - 1 ? 0 : 1));
    const size = Math.max(1, end - start);
    const room: InteriorRoom = {
      id: `${interiorId}-room-${index + 1}`,
      name: spec.name,
      kind: spec.kind,
      x: horizontalEntrance ? start : roomsOriginX,
      y: horizontalEntrance ? roomsOriginY : start,
      width: horizontalEntrance ? size : availableWidth,
      height: horizontalEntrance ? availableHeight : size,
    };
    rooms.push(room);
  });

  const localEntrance = {
    x: Math.max(2, Math.min(width - 2, entrance.x - origin.x)),
    y: Math.max(2, Math.min(height - 2, entrance.y - origin.y)),
  };
  const hallCenter = {
    x: Math.round(hall.x + hall.width / 2),
    y: Math.round(hall.y + hall.height / 2),
  };

  const doors: InteriorDoor[] = rooms.slice(1).map((room, index) => {
    const doorX = horizontalEntrance
      ? Math.round(room.x + room.width / 2)
      : Math.round(room.y + room.height / 2);
    const doorY = horizontalEntrance
      ? Math.round(hall.y + hall.height / 2)
      : Math.round(hall.x + hall.width / 2);
    return {
      id: `${interiorId}-door-${index + 1}`,
      roomId: hall.id,
      x: horizontalEntrance ? doorX : doorY,
      y: horizontalEntrance ? doorY : doorX,
      connectsTo: room.id,
      bidirectional: true,
    };
  });

  doors.push({
    id: `${interiorId}-door-exterior`,
    roomId: hall.id,
    x: localEntrance.x,
    y: localEntrance.y,
    connectsTo: 'exterior',
    bidirectional: true,
  });

  return {
    id: interiorId,
    buildingId,
    bounds: { x: origin.x, y: origin.y, width, height },
    rooms: rooms.map((room) => ({ ...room, x: room.x + origin.x, y: room.y + origin.y })),
    doors: doors.map((door) => ({ ...door, x: door.x + origin.x, y: door.y + origin.y })),
    spawn: { x: origin.x + hallCenter.x, y: origin.y + hallCenter.y },
    exit: { x: origin.x + localEntrance.x, y: origin.y + localEntrance.y },
    profile: ['URBAN'],
  };
}
