/**
 * Orquestación pura de la entrada y salida del interior sobre el gestor de
 * escenas de Phaser. El barrio solo se pausa: no se reinicia ni se destruye,
 * así se conservan la posición confirmada, la cámara, los NPC y la selección
 * del lugar. El reloj global vive fuera de Phaser y no se toca aquí.
 */
import type { CharacterAppearance } from '@nemesis/domain';
import type { InteriorTemplateId } from './interiorTemplates';

export const NEIGHBORHOOD_SCENE_KEY = 'Neighborhood';
export const INTERIOR_SCENE_KEY = 'Interior';

export interface SceneManagerLike {
  pause(key: string): unknown;
  run(key: string, data?: object): unknown;
  stop(key: string): unknown;
  resume(key: string): unknown;
}

export interface OpenInteriorData {
  readonly templateId: InteriorTemplateId;
  readonly buildingId?: string;
  readonly appearance?: CharacterAppearance;
}

/** Pausa el barrio y arranca el interior. Devuelve `false` si Phaser falla. */
export function openInteriorScene(scenes: SceneManagerLike, data: OpenInteriorData): boolean {
  try {
    scenes.pause(NEIGHBORHOOD_SCENE_KEY);
    scenes.run(INTERIOR_SCENE_KEY, data);
    return true;
  } catch {
    try {
      scenes.resume(NEIGHBORHOOD_SCENE_KEY);
    } catch {
      // El gestor ya estaba apagado.
    }
    return false;
  }
}

/** Detiene el interior y reanuda el barrio en el mismo punto y contexto. */
export function closeInteriorScene(scenes: SceneManagerLike): boolean {
  let ok = true;
  try {
    scenes.stop(INTERIOR_SCENE_KEY);
  } catch {
    ok = false;
  }
  try {
    scenes.resume(NEIGHBORHOOD_SCENE_KEY);
  } catch {
    ok = false;
  }
  return ok;
}
