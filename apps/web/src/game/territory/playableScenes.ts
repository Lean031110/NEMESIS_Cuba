/**
 * Carga de escenas jugables desde el paquete estático del registro de contenido.
 *
 * El JSON lo genera `tools/world-content/src/scene-export.mjs` después de
 * validar la fuente con el mismo validador de `@nemesis/domain` que usa este
 * renderizador. El navegador no importa módulos de Node ni lee el filesystem.
 *
 * Aquí se vuelve a parsear y validar cada escena: un archivo manipulado a mano
 * se rechaza en carga, no llega al motor.
 */
import raw from './data/playable-scenes.json';
import {
  blockingFindings,
  parseSceneConfig,
  validateSceneConfig,
  type TerritorySceneConfig,
} from './sceneModel';

interface PlayableSceneBundle {
  readonly format: string;
  readonly contentVersion: string;
  readonly contentHash: string;
  readonly scenes: readonly unknown[];
}

const bundle = raw as unknown as PlayableSceneBundle;

const byId = new Map<string, TerritorySceneConfig>();

for (const entry of bundle.scenes) {
  const parsed = parseSceneConfig(entry);
  if (!parsed.ok) {
    throw new Error(
      `escena jugable malformada: ${parsed.findings.map((finding) => finding.code).join(', ')}`,
    );
  }
  const blocking = blockingFindings(validateSceneConfig(parsed.config));
  if (blocking.length > 0) {
    throw new Error(
      `escena jugable inválida ${parsed.config.sceneId}: ${blocking
        .map((finding) => finding.code)
        .join(', ')}`,
    );
  }
  if (byId.has(parsed.config.sceneId)) {
    throw new Error(`escena jugable duplicada: ${parsed.config.sceneId}`);
  }
  byId.set(parsed.config.sceneId, parsed.config);
}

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
