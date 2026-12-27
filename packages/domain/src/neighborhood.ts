import { pathIsClear, type PlayerPosition, type MovementZone } from './movement.js';

export type NeighborhoodPlaceKind =
  'bodega' | 'consultorio' | 'escuela' | 'parque' | 'mercado' | 'casa' | 'delegacion';

export type NeighborhoodApp = 'social' | 'chat' | 'economy' | 'missions' | 'profile';

export interface NeighborhoodPlace {
  readonly id: string;
  readonly name: string;
  readonly kind: NeighborhoodPlaceKind;
  readonly description: string;
  /** Punto de interacción, en miliunidades. */
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly app: NeighborhoodApp;
  readonly actionLabel: string;
}

export interface Neighborhood extends MovementZone {
  readonly name: string;
  readonly municipality: string;
  readonly places: readonly NeighborhoodPlace[];
}

/**
 * Primer barrio jugable. Es un barrio ficticio de La Habana, no un mapa real
 * ni una reconstrucción geográfica. El servidor usa esta misma geometría para
 * validar colisiones; el cliente solo la dibuja.
 */
export const FIRST_NEIGHBORHOOD: Neighborhood = Object.freeze({
  id: 'barrio-primer-encuentro',
  name: 'Barrio Primer Encuentro',
  municipality: 'La Habana',
  testOnly: true,
  width: 24_000,
  height: 16_000,
  spawn: Object.freeze({ x: 2_000, y: 2_000 }),
  obstacles: Object.freeze([
    Object.freeze({
      visualId: 'edificio-bodega-la-esquina',
      x: 4_000,
      y: 3_000,
      width: 3_000,
      height: 2_200,
    }),
    Object.freeze({
      visualId: 'edificio-consultorio-28',
      x: 9_000,
      y: 3_000,
      width: 3_200,
      height: 2_400,
    }),
    Object.freeze({
      visualId: 'edificio-escuela-republica',
      x: 15_000,
      y: 3_000,
      width: 3_600,
      height: 2_600,
    }),
    Object.freeze({
      visualId: 'edificio-mercado-agropecuario',
      x: 5_000,
      y: 10_000,
      width: 3_800,
      height: 2_600,
    }),
    Object.freeze({
      visualId: 'edificio-casa-de-barrio',
      x: 13_000,
      y: 10_000,
      width: 3_000,
      height: 2_400,
    }),
    Object.freeze({
      visualId: 'edificio-delegacion-municipal',
      x: 18_000,
      y: 7_000,
      width: 3_000,
      height: 2_600,
    }),
  ]),
  speedPerSecond: 3_000,
  maxStepMs: 1_000,
  places: Object.freeze([
    Object.freeze({
      id: 'bodega-la-esquina',
      name: 'Bodega La Esquina',
      kind: 'bodega',
      description: 'Productos de la canasta y compras del barrio.',
      x: 5_500,
      y: 5_700,
      radius: 700,
      app: 'economy',
      actionLabel: 'Abrir la bodega',
    }),
    Object.freeze({
      id: 'consultorio-28',
      name: 'Consultorio 28',
      kind: 'consultorio',
      description: 'Descanso y recuperación de energía.',
      x: 10_600,
      y: 5_900,
      radius: 700,
      app: 'profile',
      actionLabel: 'Ver mi estado',
    }),
    Object.freeze({
      id: 'escuela-republica',
      name: 'Escuela República',
      kind: 'escuela',
      description: 'Misiones y tareas de la comunidad.',
      x: 16_800,
      y: 6_100,
      radius: 700,
      app: 'missions',
      actionLabel: 'Ver misiones',
    }),
    Object.freeze({
      id: 'parque-central',
      name: 'Parque Central',
      kind: 'parque',
      description: 'Punto de encuentro y vida social.',
      x: 11_500,
      y: 8_000,
      radius: 900,
      app: 'social',
      actionLabel: 'Buscar vecinos',
    }),
    Object.freeze({
      id: 'mercado-agro',
      name: 'Mercado Agropecuario',
      kind: 'mercado',
      description: 'Ofertas y productos del mercado estatal.',
      x: 6_900,
      y: 13_100,
      radius: 800,
      app: 'economy',
      actionLabel: 'Ir al mercado',
    }),
    Object.freeze({
      id: 'casa-de-barrio',
      name: 'Casa de Barrio',
      kind: 'casa',
      description: 'Un espacio para conversar con otros jugadores.',
      x: 14_500,
      y: 13_000,
      radius: 700,
      app: 'chat',
      actionLabel: 'Abrir conversaciones',
    }),
    Object.freeze({
      id: 'delegacion-municipal',
      name: 'Delegación Municipal',
      kind: 'delegacion',
      description: 'Avisos oficiales y trámites del territorio.',
      x: 19_500,
      y: 10_100,
      radius: 800,
      app: 'profile',
      actionLabel: 'Ver mi perfil',
    }),
  ]),
});

// Interior original del barrio TEST_ONLY, en las mismas miliunidades que P2.
export const BODEGA_INTERIOR: Neighborhood = Object.freeze({
  ...FIRST_NEIGHBORHOOD,
  id: 'interior-bodega-la-esquina',
  name: 'Bodega La Esquina · salón',
  spawn: { x: 12000, y: 14500 },
  places: [],
  obstacles: [
    { visualId: 'mostrador', x: 5000, y: 3800, width: 14000, height: 1600 },
    { visualId: 'estante-oeste', x: 2000, y: 7000, width: 2000, height: 5200 },
    { visualId: 'estante-este', x: 20000, y: 7000, width: 2000, height: 5200 },
  ],
});

export const CLINIC_INTERIOR: Neighborhood = Object.freeze({
  ...FIRST_NEIGHBORHOOD,
  id: 'interior-consultorio-28',
  name: 'Consultorio 28 · sala de espera',
  spawn: { x: 12000, y: 14500 },
  places: [],
  obstacles: [
    { visualId: 'recepcion', x: 3000, y: 3800, width: 8500, height: 1400 },
    { visualId: 'banco-uno', x: 15000, y: 5200, width: 6000, height: 900 },
    { visualId: 'banco-dos', x: 15000, y: 8300, width: 6000, height: 900 },
  ],
});

export const VENUES = Object.freeze([
  {
    placeId: 'bodega-la-esquina',
    room: BODEGA_INTERIOR,
    label: 'Entrar a la bodega',
    floor: 0xe7cb9e,
    furniture: 0xad6b3c,
  },
  {
    placeId: 'consultorio-28',
    room: CLINIC_INTERIOR,
    label: 'Entrar al consultorio',
    floor: 0xc1dfdb,
    furniture: 0x31766e,
  },
]);
export const AUTHORITATIVE_NEIGHBORHOODS = Object.freeze([
  FIRST_NEIGHBORHOOD,
  ...VENUES.map((v) => v.room),
]);

export const DOORS = Object.freeze(
  VENUES.flatMap(({ placeId, room, label }) => {
    const place = FIRST_NEIGHBORHOOD.places.find((p) => p.id === placeId);
    if (!place) throw new Error('Lugar sin registrar: ' + placeId);
    const outside = { x: place.x, y: place.y };
    return [
      {
        id: `${room.id}:enter`,
        permission: 'authenticated',
        status: 'open',
        from: FIRST_NEIGHBORHOOD.id,
        to: room.id,
        position: outside,
        radius: place.radius,
        arrival: room.spawn,
        label,
      },
      {
        id: `${room.id}:exit`,
        permission: 'authenticated',
        status: 'open',
        from: room.id,
        to: FIRST_NEIGHBORHOOD.id,
        position: room.spawn,
        radius: 700,
        arrival: outside,
        label: 'Salir al barrio',
      },
    ];
  }),
);
export function inDoorRange(
  door: (typeof DOORS)[number],
  position: { readonly x: number; readonly y: number },
) {
  return Math.hypot(position.x - door.position.x, position.y - door.position.y) <= door.radius;
}

/** También valida la geometría efectiva del almacén, que puede cambiar por versión. */
export function clearDoorAccess(
  door: (typeof DOORS)[number],
  from: Neighborhood,
  to: Neighborhood,
  player: PlayerPosition,
) {
  return (
    from.id === door.from &&
    to.id === door.to &&
    inDoorRange(door, player) &&
    validZonePoint(from, player) &&
    validZonePoint(from, door.position) &&
    pathIsClear(from, player, door.position) &&
    validZonePoint(to, door.arrival)
  );
}

function validZonePoint(zone: Neighborhood, point: PlayerPosition) {
  return (
    Number.isSafeInteger(point.x) &&
    Number.isSafeInteger(point.y) &&
    point.x >= 0 &&
    point.y >= 0 &&
    point.x <= zone.width &&
    point.y <= zone.height &&
    pathIsClear(zone, point, point)
  );
}

export function indexZones(zones: readonly Neighborhood[], doors: typeof DOORS) {
  const indexed = new Map(zones.map((zone) => [zone.id, zone]));
  if (indexed.size !== zones.length || zones.some((z) => !z.id || !validZonePoint(z, z.spawn)))
    throw new Error('Zona duplicada o aparición inválida');
  const ids = new Set<string>();
  const routes = new Set<string>();
  for (const door of doors) {
    const from = indexed.get(door.from),
      to = indexed.get(door.to);
    const key = JSON.stringify([door.from, door.to]);
    if (
      !from ||
      !to ||
      from === to ||
      !door.id ||
      ids.has(door.id) ||
      routes.has(key) ||
      !Number.isSafeInteger(door.radius) ||
      door.radius <= 0 ||
      !clearDoorAccess(door, from, to, door.position)
    )
      throw new Error('Acceso inválido: ' + door.id);
    ids.add(door.id);
    routes.add(key);
  }
  const entries = zones.map((zone) => ({
    zone,
    doors: doors.filter((d) => d.from === zone.id),
    venue: VENUES.find((v) => v.room.id === zone.id),
  }));
  const registry = new Map(entries.map((entry) => [entry.zone.id, entry]));
  return (id: string) => registry.get(id);
}

export const lookupZone = indexZones(AUTHORITATIVE_NEIGHBORHOODS, DOORS);
