/**
 * Primera zona jugable (`Barrio Primer Encuentro`) cargada desde el registro
 * de contenido.
 *
 * La geometría autoritativa sigue en `@nemesis/domain` y la valida el servidor.
 * El contenido ya no se escribe a mano aquí: viene del paquete exportado
 * `data/playable-scenes.json`, generado y validado por
 * `tools/world-content/src/scene-export.mjs`.
 *
 * La asociación entre edificios y obstáculos es por id estable
 * (`obstacle.visualId`), nunca por posición, orden o dimensiones. Si el
 * contenido y el dominio se separan, la construcción falla.
 */
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import { loadPlayableScene } from './playableScenes';
import type { BuildingSpec, TerritorySceneConfig } from './sceneModel';

/** 1 unidad de mundo = 0,04 px, igual que la escala histórica de la escena. */
export const PILOT_PIXELS_PER_UNIT = 0.04;

export const PILOT_SCENE_ID = FIRST_NEIGHBORHOOD.id;

/** Edificios del piloto, derivados del contenido validado. */
export const PILOT_BUILDINGS: readonly BuildingSpec[] = Object.freeze(
  loadPlayableScene(PILOT_SCENE_ID).buildings.map((building) => Object.freeze({ ...building })),
);

/**
 * Construye el config del barrio piloto desde el contenido y comprueba la
 * paridad con la geometría del dominio por id.
 */
export function pilotNeighborhoodScene(): TerritorySceneConfig {
  const config = loadPlayableScene(PILOT_SCENE_ID);

  if (
    config.size.width !== FIRST_NEIGHBORHOOD.width ||
    config.size.height !== FIRST_NEIGHBORHOOD.height
  ) {
    throw new Error('el contenido del piloto no mide lo mismo que FIRST_NEIGHBORHOOD');
  }
  if (config.buildings.length !== FIRST_NEIGHBORHOOD.obstacles.length) {
    throw new Error('el contenido del piloto no cubre todos los obstáculos del dominio');
  }
  for (const obstacle of FIRST_NEIGHBORHOOD.obstacles) {
    const building = config.buildings.find((entry) => entry.id === obstacle.visualId);
    if (building === undefined) {
      throw new Error(`el contenido no describe el obstáculo ${obstacle.visualId ?? '(sin id)'}`);
    }
    if (
      building.x !== obstacle.x ||
      building.y !== obstacle.y ||
      building.width !== obstacle.width ||
      building.height !== obstacle.height
    ) {
      throw new Error(`el edificio ${building.id} no coincide con la geometría del dominio`);
    }
  }
  for (const place of FIRST_NEIGHBORHOOD.places) {
    const point = config.interactionPoints.find((entry) => entry.locationId === place.id);
    if (point === undefined) {
      throw new Error(`el contenido no describe el lugar ${place.id}`);
    }
    if (
      point.x !== place.x ||
      point.y !== place.y ||
      point.radius !== place.radius ||
      point.app !== place.app ||
      point.label !== place.name
    ) {
      throw new Error(`la interacción ${point.id} no coincide con el dominio`);
    }
  }
  return config;
}
