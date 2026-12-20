import { FIRST_NEIGHBORHOOD } from './neighborhood.js';
import type { TerritorySceneConfig } from './scene.js';
import { verifyPlayableSceneBundle } from './scene-bundle.js';
export const PILOT_PIXELS_PER_UNIT = 0.04;

/** El registro y la geometría de colisiones deben coincidir antes de servir o dibujar. */
export function verifyPilot(value: unknown) {
  const verified = verifyPlayableSceneBundle(value);
  if (!verified.ok)
    throw new Error(
      'Paquete de escenas inválido: ' + verified.findings.map((f) => f.code).join(', '),
    );
  const scene = verified.bundle.scenes.find((x) => x.sceneId === FIRST_NEIGHBORHOOD.id);
  if (!scene) throw new Error('Falta el barrio piloto');
  return { bundle: verified.bundle, scene: assertPilotGeometry(scene) };
}
export function assertPilotGeometry(config: TerritorySceneConfig): TerritorySceneConfig {
  if (
    !config.synthetic ||
    config.sceneId !== FIRST_NEIGHBORHOOD.id ||
    config.pixelsPerUnit !== PILOT_PIXELS_PER_UNIT ||
    config.interactionPoints.length !== FIRST_NEIGHBORHOOD.places.length
  )
    throw new Error('Escena incompatible con el barrio sintético');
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
