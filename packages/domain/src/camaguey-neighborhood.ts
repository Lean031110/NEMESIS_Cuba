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
 * Zonas autoritativas con paridad contenido↔dominio comprobada por el
 * exportador. Solo estas escenas sintéticas pueden declarar un territorio
 * real del catálogo (siguen siendo geometría ficticia, marcada
 * `synthetic: true` en la escena y en su enlace territorial).
 */
export const AUTHORITATIVE_NEIGHBORHOODS: readonly Neighborhood[] = Object.freeze([
  FIRST_NEIGHBORHOOD,
  CAMAGUEY_NEIGHBORHOOD,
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
