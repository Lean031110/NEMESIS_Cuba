/**
 * Carga de escenas jugables desde el paquete estático del registro de contenido.
 *
 * El JSON lo genera `tools/world-content/src/scene-export.mjs` después de
 * validar la fuente con el mismo validador de `@nemesis/domain` que usa este
 * renderizador. El navegador no importa módulos de Node ni lee el filesystem.
 *
 * `verifyPlayableSceneBundle` comprueba el sobre completo antes de dibujar:
 * formato exacto, versión de contenido compatible, SHA-256 recalculado sobre el
 * contenido recibido, ids únicos y configuración válida. Un archivo manipulado
 * se rechaza en carga y no llega al motor.
 */
import raw from '../../../../../packages/domain/data/playable-scenes.json';
import {
  verifyPlayableSceneBundle,
  type PlayableSceneBundle,
  type TerritorySceneConfig,
} from './sceneModel';

const verification = verifyPlayableSceneBundle(raw as unknown);
if (!verification.ok) {
  throw new Error(
    `paquete de escenas jugables inválido: ${verification.findings
      .map((finding) => `${finding.code}: ${finding.message}`)
      .join('; ')}`,
  );
}

const bundle: PlayableSceneBundle = verification.bundle;
const byId = new Map<string, TerritorySceneConfig>(
  bundle.scenes.map((scene) => [scene.sceneId, scene]),
);

export const PLAYABLE_SCENE_BUNDLE = Object.freeze({
  format: bundle.format,
  contentVersion: bundle.contentVersion,
  contentHash: bundle.contentHash,
});

export function listPlayableSceneIds(): readonly string[] {
  return [...byId.keys()].sort();
}

export function loadPlayableScene(sceneId: string): TerritorySceneConfig {
  const scene = byId.get(sceneId);
  if (scene === undefined) {
    throw new Error(`escena jugable desconocida: ${sceneId}`);
  }
  return scene;
}
