import type { Neighborhood } from './neighborhood.js';
import { FIRST_NEIGHBORHOOD } from './neighborhood.js';

/**
 * Segundo barrio con geometría autoritativa: piloto sintético de Camagüey
 * (municipio `cu-camaguey-camaguey`, 3008).
 *
 * Es la contraparte en el dominio de la escena de contenido
 * `barrio-camaguey-sintetico`: mismas dimensiones, obstáculos por
 * `visualId` estable y lugares por id. El exportador de contenido comprueba
 * la paridad exacta entre ambos (como hace con `FIRST_NEIGHBORHOOD`), y el
 * servidor podrá validar colisiones con esta zona sin tocar al cliente.
 *
 * La geometría es **ficticia**: no reproduce ninguna calle ni límite real
 * de la ciudad de Camagüey. `testOnly: true` deja claro que aún no es una
 * zona productiva; habilitarla en el servidor es un paso posterior (D/E1
 * dejó la autoridad lista, sin abrir rutas nuevas).
 *
 * Unidades: miliunidades enteras del contrato de movimiento, en la escala
 * pequeña de las escenas sintéticas del paquete (480 x 360). La velocidad
 * sigue el contrato P2 ya usado por el piloto (`3000` miliunidades/s con
 * `maxStepMs` 1000): es un parámetro del contrato, no una medición real.
 */
export const CAMAGUEY_NEIGHBORHOOD: Neighborhood = Object.freeze({
  id: 'barrio-camaguey-sintetico',
  name: 'Barrio Camaguey',
  municipality: 'Camagüey',
  testOnly: true,
  width: 480,
  height: 360,
  spawn: Object.freeze({ x: 24, y: 24 }),
  obstacles: Object.freeze([
    Object.freeze({
      visualId: 'edificio-bodega-camaguey',
      x: 60,
      y: 50,
      width: 90,
      height: 60,
    }),
    Object.freeze({
      visualId: 'edificio-consultorio-camaguey',
      x: 180,
      y: 50,
      width: 80,
      height: 55,
    }),
    Object.freeze({
      visualId: 'edificio-escuela-camaguey',
      x: 340,
      y: 50,
      width: 90,
      height: 65,
    }),
    Object.freeze({
      visualId: 'edificio-mercado-camaguey',
      x: 60,
      y: 140,
      width: 100,
      height: 60,
    }),
    Object.freeze({
      visualId: 'edificio-casa-camaguey',
      x: 200,
      y: 140,
      width: 70,
      height: 50,
    }),
    Object.freeze({
      visualId: 'edificio-delegacion-camaguey',
      x: 340,
      y: 150,
      width: 95,
      height: 60,
    }),
  ]),
  speedPerSecond: 3_000,
  maxStepMs: 1_000,
  places: Object.freeze([
    Object.freeze({
      id: 'bodega-camaguey',
      name: 'Bodega Camaguey',
      kind: 'bodega',
      description: 'Productos de la canasta y compras del barrio.',
      x: 105,
      y: 130,
      radius: 28,
      app: 'economy',
      actionLabel: 'Abrir la bodega',
    }),
    Object.freeze({
      id: 'consultorio-camaguey',
      name: 'Consultorio Camaguey',
      kind: 'consultorio',
      description: 'Descanso y recuperación de energía.',
      x: 220,
      y: 125,
      radius: 28,
      app: 'profile',
      actionLabel: 'Ver mi estado',
    }),
    Object.freeze({
      id: 'escuela-camaguey',
      name: 'Escuela Camaguey',
      kind: 'escuela',
      description: 'Misiones y tareas de la comunidad.',
      x: 385,
      y: 135,
      radius: 28,
      app: 'missions',
      actionLabel: 'Ver misiones',
    }),
    Object.freeze({
      id: 'plaza-camaguey',
      name: 'Plaza Camaguey',
      kind: 'parque',
      description: 'Punto de encuentro y vida social.',
      // (300, 90): sobre la calle vertical. El ancla inicial (250, 90) caía
      // dentro del edificio del consultorio (180–260 × 50–105); se corrigió
      // en D/E1 al comprobar alcanzabilidad con `findPath`.
      x: 300,
      y: 90,
      radius: 34,
      app: 'social',
      actionLabel: 'Buscar vecinos',
    }),
    Object.freeze({
      id: 'mercado-camaguey',
      name: 'Mercado Camaguey',
      kind: 'mercado',
      description: 'Ofertas y productos del mercado estatal.',
      x: 110,
      y: 220,
      radius: 30,
      app: 'economy',
      actionLabel: 'Ir al mercado',
    }),
    Object.freeze({
      id: 'casa-camaguey',
      name: 'Casa Camaguey',
      kind: 'casa',
      description: 'Un espacio para conversar con otros jugadores.',
      x: 235,
      y: 210,
      radius: 28,
      app: 'chat',
      actionLabel: 'Abrir conversaciones',
    }),
    Object.freeze({
      id: 'delegacion-camaguey',
      name: 'Delegacion Camaguey',
      kind: 'delegacion',
      description: 'Avisos oficiales y trámites del territorio.',
      x: 387,
      y: 230,
      radius: 30,
      app: 'profile',
      actionLabel: 'Ver mi perfil',
    }),
  ]),
});

/**
 * Interiores de Camagüey (B3): zonas autoritativas sin obstáculos (v1: se
 * camina libre por el suelo interior) conectadas con el barrio por portales
 * de escena. Sus lugares coinciden exactamente con los `interactionPoints`
 * de `interior-bodega-camaguey` e `interior-consultorio-camaguey` del
 * contenido, así que la paridad del exportador y de `setZone` se mantiene.
 * Escala pequeña del paquete (20 x 14, `pixelsPerUnit: 30` en la escena).
 * El spawn queda junto a la puerta de salida, como manda el portal.
 */
export const INTERIOR_BODEGA_CAMAGUEY: Neighborhood = Object.freeze({
  id: 'interior-bodega-camaguey',
  name: 'Interior Bodega Camaguey',
  municipality: 'Camagüey',
  testOnly: true,
  width: 20,
  height: 14,
  spawn: Object.freeze({ x: 10, y: 11 }),
  obstacles: Object.freeze([]),
  speedPerSecond: 3_000,
  maxStepMs: 1_000,
  places: Object.freeze([
    Object.freeze({
      id: 'mostrador-bodega-camaguey',
      name: 'Mostrador',
      kind: 'bodega',
      description: 'Mostrador de la bodega del barrio.',
      x: 4,
      y: 7,
      radius: 1.2,
      app: 'economy',
      actionLabel: 'Comprar en la bodega',
    }),
    Object.freeze({
      id: 'anaqueles-bodega-camaguey',
      name: 'Anaqueles',
      kind: 'bodega',
      description: 'Anaqueles con productos de la canasta.',
      x: 15,
      y: 5,
      radius: 1.2,
      app: 'economy',
      actionLabel: 'Ver los anaqueles',
    }),
  ]),
});

export const INTERIOR_CONSULTORIO_CAMAGUEY: Neighborhood = Object.freeze({
  id: 'interior-consultorio-camaguey',
  name: 'Interior Consultorio Camaguey',
  municipality: 'Camagüey',
  testOnly: true,
  width: 20,
  height: 14,
  spawn: Object.freeze({ x: 10, y: 11 }),
  obstacles: Object.freeze([]),
  speedPerSecond: 3_000,
  maxStepMs: 1_000,
  places: Object.freeze([
    Object.freeze({
      id: 'recepcion-consultorio-camaguey',
      name: 'Recepcion',
      kind: 'consultorio',
      description: 'Recepción y espera del consultorio.',
      x: 5,
      y: 7,
      radius: 1.2,
      app: 'profile',
      actionLabel: 'Anotarme en recepcion',
    }),
    Object.freeze({
      id: 'consulta-consultorio-camaguey',
      name: 'Consulta',
      kind: 'consultorio',
      description: 'Consulta médica del barrio.',
      x: 15,
      y: 7,
      radius: 1.2,
      app: 'profile',
      actionLabel: 'Pasar a consulta',
    }),
  ]),
});

/**
 * Tercera zona abierta de la provincia (EXP-1): barrio costero sintético de
 * Nuevitas (municipio `cu-camaguey-nuevitas`, 3005), el primer perfil
 * COASTAL con geometría jugable. Misma escala y contrato que el piloto de
 * Camagüey (480 x 360): la franja de mar/playa/muelle vive en la escena de
 * contenido (`coastal-base`); aquí solo van obstáculos y lugares. La
 * geometría es **ficticia**: no reproduce el malecón ni la bahía reales.
 * El spawn (24, 120) queda bajo la playa, fuera de todo edificio.
 */
export const NUEVITAS_NEIGHBORHOOD: Neighborhood = Object.freeze({
  id: 'barrio-nuevitas-sintetico',
  name: 'Barrio Nuevitas',
  municipality: 'Nuevitas',
  testOnly: true,
  width: 480,
  height: 360,
  spawn: Object.freeze({ x: 24, y: 120 }),
  obstacles: Object.freeze([
    Object.freeze({
      visualId: 'edificio-bodega-nuevitas',
      x: 60,
      y: 110,
      width: 90,
      height: 60,
    }),
    Object.freeze({
      visualId: 'edificio-consultorio-nuevitas',
      x: 180,
      y: 110,
      width: 80,
      height: 55,
    }),
    Object.freeze({
      visualId: 'edificio-escuela-nuevitas',
      x: 340,
      y: 110,
      width: 90,
      height: 65,
    }),
    Object.freeze({
      visualId: 'edificio-mercado-nuevitas',
      x: 60,
      y: 200,
      width: 100,
      height: 60,
    }),
    Object.freeze({
      visualId: 'edificio-casa-nuevitas',
      x: 200,
      y: 200,
      width: 70,
      height: 50,
    }),
    Object.freeze({
      visualId: 'edificio-delegacion-nuevitas',
      x: 340,
      y: 205,
      width: 95,
      height: 60,
    }),
  ]),
  speedPerSecond: 3_000,
  maxStepMs: 1_000,
  places: Object.freeze([
    Object.freeze({
      id: 'bodega-nuevitas',
      name: 'Bodega Nuevitas',
      kind: 'bodega',
      description: 'Productos de la canasta y compras del barrio costero.',
      x: 105,
      y: 190,
      radius: 28,
      app: 'economy',
      actionLabel: 'Abrir la bodega',
    }),
    Object.freeze({
      id: 'consultorio-nuevitas',
      name: 'Consultorio Nuevitas',
      kind: 'consultorio',
      description: 'Descanso y recuperación de energía.',
      x: 220,
      y: 185,
      radius: 28,
      app: 'profile',
      actionLabel: 'Ver mi estado',
    }),
    Object.freeze({
      id: 'escuela-nuevitas',
      name: 'Escuela Nuevitas',
      kind: 'escuela',
      description: 'Misiones y tareas de la comunidad.',
      x: 385,
      y: 195,
      radius: 28,
      app: 'missions',
      actionLabel: 'Ver misiones',
    }),
    Object.freeze({
      id: 'malecon-nuevitas',
      name: 'Malecon Nuevitas',
      kind: 'parque',
      description: 'Paseo junto al mar y punto de encuentro.',
      x: 300,
      y: 150,
      radius: 34,
      app: 'social',
      actionLabel: 'Pasear por el malecon',
    }),
    Object.freeze({
      id: 'mercado-nuevitas',
      name: 'Mercado Nuevitas',
      kind: 'mercado',
      description: 'Ofertas y productos del mercado estatal.',
      x: 110,
      y: 280,
      radius: 30,
      app: 'economy',
      actionLabel: 'Ir al mercado',
    }),
    Object.freeze({
      id: 'casa-nuevitas',
      name: 'Casa Nuevitas',
      kind: 'casa',
      description: 'Un espacio para conversar con otros jugadores.',
      x: 235,
      y: 270,
      radius: 28,
      app: 'chat',
      actionLabel: 'Abrir conversaciones',
    }),
    Object.freeze({
      id: 'delegacion-nuevitas',
      name: 'Delegacion Nuevitas',
      kind: 'delegacion',
      description: 'Avisos oficiales y trámites del territorio.',
      x: 387,
      y: 285,
      radius: 30,
      app: 'profile',
      actionLabel: 'Ver mi perfil',
    }),
  ]),
});

/**
 * EXP-2: poblado interior sintético para Carlos Manuel de Céspedes (3001).
 * La identidad rural/agrícola es temática, inspirada por referencias
 * secundarias sobre la localidad; no representa cartografía ni sitúa campos,
 * ferrocarril o edificios reales. Usa los arquetipos y el movimiento comunes.
 */
export const CESPEDES_NEIGHBORHOOD: Neighborhood = Object.freeze({
  id: 'barrio-cespedes-sintetico',
  name: 'Poblado Céspedes',
  municipality: 'Carlos Manuel de Céspedes',
  testOnly: true,
  width: 480,
  height: 360,
  spawn: Object.freeze({ x: 25, y: 165 }),
  obstacles: Object.freeze([
    Object.freeze({ visualId: 'edificio-bodega-cespedes', x: 48, y: 55, width: 85, height: 55 }),
    Object.freeze({
      visualId: 'edificio-consultorio-cespedes',
      x: 165,
      y: 55,
      width: 80,
      height: 55,
    }),
    Object.freeze({ visualId: 'edificio-escuela-cespedes', x: 345, y: 55, width: 90, height: 60 }),
    Object.freeze({ visualId: 'edificio-mercado-cespedes', x: 50, y: 215, width: 95, height: 55 }),
    Object.freeze({ visualId: 'edificio-casa-cespedes', x: 165, y: 220, width: 72, height: 50 }),
    Object.freeze({
      visualId: 'edificio-delegacion-cespedes',
      x: 345,
      y: 215,
      width: 90,
      height: 58,
    }),
  ]),
  speedPerSecond: 3_000,
  maxStepMs: 1_000,
  places: Object.freeze([
    Object.freeze({
      id: 'bodega-cespedes',
      name: 'Bodega del Poblado',
      kind: 'bodega',
      description: 'Productos de la canasta y compras del poblado.',
      x: 90,
      y: 120,
      radius: 28,
      app: 'economy',
      actionLabel: 'Abrir la bodega',
    }),
    Object.freeze({
      id: 'consultorio-cespedes',
      name: 'Consultorio del Poblado',
      kind: 'consultorio',
      description: 'Descanso y recuperación de energía.',
      x: 205,
      y: 120,
      radius: 28,
      app: 'profile',
      actionLabel: 'Ver mi estado',
    }),
    Object.freeze({
      id: 'escuela-cespedes',
      name: 'Escuela del Poblado',
      kind: 'escuela',
      description: 'Misiones y tareas de la comunidad.',
      x: 390,
      y: 125,
      radius: 28,
      app: 'missions',
      actionLabel: 'Ver misiones',
    }),
    Object.freeze({
      id: 'plaza-cespedes',
      name: 'Plaza del Poblado',
      kind: 'parque',
      description: 'Punto de encuentro y vida social.',
      x: 250,
      y: 135,
      radius: 34,
      app: 'social',
      actionLabel: 'Buscar vecinos',
    }),
    Object.freeze({
      id: 'mercado-cespedes',
      name: 'Mercado Agropecuario',
      kind: 'mercado',
      description: 'Productos agrícolas y ofertas del poblado.',
      x: 98,
      y: 288,
      radius: 30,
      app: 'economy',
      actionLabel: 'Ir al mercado',
    }),
    Object.freeze({
      id: 'casa-cespedes',
      name: 'Casa del Poblado',
      kind: 'casa',
      description: 'Un espacio para conversar con otros jugadores.',
      x: 205,
      y: 288,
      radius: 28,
      app: 'chat',
      actionLabel: 'Abrir conversaciones',
    }),
    Object.freeze({
      id: 'delegacion-cespedes',
      name: 'Delegación Municipal',
      kind: 'delegacion',
      description: 'Avisos oficiales y trámites del territorio.',
      x: 390,
      y: 290,
      radius: 30,
      app: 'profile',
      actionLabel: 'Ver mi perfil',
    }),
  ]),
});

/**
 * Zonas autoritativas con paridad contenido↔dominio comprobada por el
 * exportador. Solo estas escenas sintéticas pueden declarar un territorio
 * real del catálogo (siguen siendo geometría ficticia, marcada
 * `synthetic: true` en la escena y en su enlace territorial).
 */
export const AUTHORITATIVE_NEIGHBORHOODS: readonly Neighborhood[] = Object.freeze([
  FIRST_NEIGHBORHOOD,
  CAMAGUEY_NEIGHBORHOOD,
  INTERIOR_BODEGA_CAMAGUEY,
  INTERIOR_CONSULTORIO_CAMAGUEY,
  NUEVITAS_NEIGHBORHOOD,
  CESPEDES_NEIGHBORHOOD,
]);

const AUTHORITATIVE_IDS: ReadonlySet<string> = new Set(
  AUTHORITATIVE_NEIGHBORHOODS.map((zone) => zone.id),
);

/** ¿La escena tiene geometría autoritativa en el dominio con paridad? */
export function isAuthoritativeSceneId(sceneId: string): boolean {
  return AUTHORITATIVE_IDS.has(sceneId);
}

export function authoritativeNeighborhoodById(sceneId: string): Neighborhood | undefined {
  return AUTHORITATIVE_NEIGHBORHOODS.find((zone) => zone.id === sceneId);
}
