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
import { FIRST_NEIGHBORHOOD, assertPilotGeometry } from '@nemesis/domain';
import { loadPlayableScene } from './playableScenes';
import type { BuildingSpec, TerritorySceneConfig } from './sceneModel';

/** 1 unidad de mundo = 0,04 px, igual que la escala histórica de la escena. */
export { PILOT_PIXELS_PER_UNIT } from '@nemesis/domain';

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
  return assertPilotGeometry(loadPlayableScene(PILOT_SCENE_ID));
}
