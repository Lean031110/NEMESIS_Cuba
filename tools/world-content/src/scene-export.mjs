// Client-safe playable scene export (tercera pasada, C).
//
// La fuente de autoría vive en `tools/world-content/content/playable-scenes`.
// Este script NO reimplementa las reglas geométricas: importa el validador
// compartido de `@nemesis/domain` (el mismo que usa el renderizador de Phaser).
// Además comprueba referencias, paridad con la geometría autoritativa del
// barrio piloto, que las escenas sintéticas no se asignen a municipios reales y
// genera un hash estable. El navegador solo importa el JSON resultante.
//
// Uso:
//   node tools/world-content/src/scene-export.mjs [--out <file>] [--check]

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blockingAssetFindings, validateAssetRegistry } from './assets.mjs';

export const CLIENT_SCENE_FORMAT = 'nemesis.playable-scenes/1';
export const SOURCE_FORMAT = 'nemesis.playable-scenes-source/1';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..');

export const SOURCE_PATH = path.join(PACKAGE_ROOT, 'content/playable-scenes/scenes.json');
export const DEFAULT_OUT = path.join(
  REPO_ROOT,
  'apps/web/src/game/territory/data/playable-scenes.json',
);
export const CLIENT_TERRITORY_PATH = path.join(
  REPO_ROOT,
  'apps/web/src/territory/data/cuba-territories.json',
);
export const ASSET_REGISTRY_PATH = path.join(PACKAGE_ROOT, 'content/assets/registry.json');

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

/**
 * Valida la fuente y devuelve el paquete que consume el navegador.
 * Las dependencias se inyectan para poder probar sin tocar el disco.
 */
export async function buildClientSceneBundle(source, deps) {
  const {
    parseSceneConfig,
    validateSceneConfig,
    blockingFindings,
    FIRST_NEIGHBORHOOD,
    AUTHORITATIVE_NEIGHBORHOODS,
    authoritativeNeighborhoodById,
    territoryCatalog,
    computeSceneContentHash,
    PREFAB_BY_ARCHETYPE,
    ARCHETYPE_PREFAB_IDS,
    HOUSING_VISUAL_PROFILES,
    HOUSING_PREFAB_IDS,
    validateHousingVisualProfiles,
    blockingHousingFindings,
    assetRegistry,
  } = deps;

  // Zonas autoritativas del dominio con paridad contenido↔dominio. Si el
  // llamador no inyecta el registro (pruebas antiguas), se deriva del
  // piloto histórico para no aceptar excepciones nuevas sin registro.
  const authoritativeZones =
    Array.isArray(AUTHORITATIVE_NEIGHBORHOODS) && AUTHORITATIVE_NEIGHBORHOODS.length > 0
      ? AUTHORITATIVE_NEIGHBORHOODS
      : [FIRST_NEIGHBORHOOD];
  const zoneById =
    typeof authoritativeNeighborhoodById === 'function'
      ? (sceneId) => authoritativeNeighborhoodById(sceneId)
      : (sceneId) => authoritativeZones.find((zone) => zone.id === sceneId);

  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    throw new Error('la fuente de escenas debe ser un objeto');
  }
  if (source.format !== SOURCE_FORMAT) {
    throw new Error(`formato de fuente no soportado: ${String(source.format)}`);
  }
  if (typeof source.contentVersion !== 'string' || source.contentVersion.length === 0) {
    throw new Error('la fuente necesita contentVersion');
  }
  if (!Array.isArray(source.scenes)) {
    throw new Error('la fuente necesita una lista scenes');
  }

  const errors = [];
  const scenes = [];
  const seen = new Set();
  const territoryById = new Map(territoryCatalog.territories.map((entry) => [entry.id, entry]));

  for (const [index, raw] of source.scenes.entries()) {
    const parsed = parseSceneConfig(raw);
    if (!parsed.ok) {
      errors.push(
        `scenes[${index}]: ${parsed.findings.map((finding) => finding.message).join('; ')}`,
      );
      continue;
    }
    const config = parsed.config;
    const blocking = blockingFindings(validateSceneConfig(config));
    if (blocking.length > 0) {
      errors.push(
        `escena ${config.sceneId}: ${blocking.map((finding) => finding.code).join(', ')}`,
      );
      continue;
    }
    if (seen.has(config.sceneId)) {
      errors.push(`sceneId duplicado: ${config.sceneId}`);
      continue;
    }
    seen.add(config.sceneId);

    if (config.territoryId !== null) {
      // El contenido puede referenciar cualquier nivel administrativo real.
      // Lo que nunca se amplía es la lista cerrada de ORIGEN del personaje.
      const territory = territoryById.get(config.territoryId);
      if (!territory) {
        errors.push(`${config.sceneId}: territorio desconocido ${config.territoryId}`);
      }
    }
    // Solo una escena con geometría autoritativa registrada en el dominio
    // (y con paridad comprobada abajo) puede declarar un territorio real
    // siendo sintética, y sigue marcada `synthetic: true`. Las demás
    // escenas sintéticas no se asignan a un lugar real.
    if (config.synthetic && config.territoryId !== null && !zoneById(config.sceneId)) {
      errors.push(
        `${config.sceneId}: una escena sintética no puede declararse de un territorio real`,
      );
    }
    scenes.push(config);
  }

  // Paridad contenido↔dominio por id estable para cada zona autoritativa
  // registrada. El piloto histórico la exige igual que Camagüey: ninguna
  // zona autoritativa puede faltar en la fuente ni desviarse en silencio.
  for (const zone of authoritativeZones) {
    const scene = scenes.find((entry) => entry.sceneId === zone.id);
    if (!scene) {
      errors.push(`falta la escena autoritativa ${zone.id} en la fuente de contenido`);
      continue;
    }
    if (scene.size.width !== zone.width || scene.size.height !== zone.height) {
      errors.push(`${zone.id}: la escena no mide lo mismo que su zona del dominio`);
    }
    const obstacles = zone.obstacles;
    if (scene.buildings.length !== obstacles.length) {
      errors.push(`${zone.id}: la escena y el dominio no tienen el mismo número de edificios`);
    }
    for (const building of scene.buildings) {
      const obstacle = obstacles.find((entry) => entry.visualId === building.id);
      if (!obstacle) {
        errors.push(`el dominio no tiene un obstáculo con visualId ${building.id}`);
        continue;
      }
      if (
        obstacle.x !== building.x ||
        obstacle.y !== building.y ||
        obstacle.width !== building.width ||
        obstacle.height !== building.height
      ) {
        errors.push(`${building.id}: la geometría del contenido no coincide con el dominio`);
      }
    }
    for (const obstacle of obstacles) {
      if (!obstacle.visualId) {
        errors.push('el dominio tiene un obstáculo sin visualId');
      } else if (!scene.buildings.some((building) => building.id === obstacle.visualId)) {
        errors.push(`el obstáculo ${obstacle.visualId} no tiene descripción de escena`);
      }
    }
    const places = zone.places;
    if (scene.interactionPoints.length !== places.length) {
      errors.push(`${zone.id}: la escena y el dominio no tienen el mismo número de lugares`);
    }
    for (const point of scene.interactionPoints) {
      const place = places.find((entry) => entry.id === point.locationId);
      if (!place) {
        errors.push(`el dominio no tiene un lugar con id ${point.locationId}`);
        continue;
      }
      if (
        place.x !== point.x ||
        place.y !== point.y ||
        place.radius !== point.radius ||
        place.app !== point.app ||
        place.name !== point.label
      ) {
        errors.push(`${point.id}: la interacción no coincide con el dominio`);
      }
    }
  }

  const usedTemplates = new Set(scenes.map((scene) => scene.templateId));
  for (const templateId of ['urban-base', 'coastal-base', 'interior-base']) {
    if (!usedTemplates.has(templateId)) {
      errors.push(`ninguna escena usa la plantilla ${templateId}`);
    }
  }

  // Portales entre escenas (B3): el validador de una sola escena no puede
  // saber si el destino existe. Aquí, con el paquete completo, se exige que
  // todo portal apunte a una escena presente y que esa escena tenga un
  // portal de vuelta a la de origen. Una puerta sin vuelta no se publica.
  const sceneById = new Map(scenes.map((scene) => [scene.sceneId, scene]));
  for (const scene of scenes) {
    for (const portal of scene.portals ?? []) {
      const target = sceneById.get(portal.targetSceneId);
      if (!target) {
        errors.push(
          `${scene.sceneId}/${portal.id}: el portal apunta a la escena desconocida ${portal.targetSceneId}`,
        );
        continue;
      }
      const hasReturn = (target.portals ?? []).some(
        (entry) => entry.targetSceneId === scene.sceneId,
      );
      if (!hasReturn) {
        errors.push(
          `${scene.sceneId}/${portal.id}: la escena ${portal.targetSceneId} no tiene portal de vuelta`,
        );
      }
    }
  }

  // Publicación de contenido: Escena → Arquetipo → Prefab → Asset registrado →
  // Licencia → Estado. Un prefab inexistente, un asset duplicado o un recurso
  // aprobado sin archivo/hash bloquea el paquete. Los placeholders `draft` sí
  // pueden usarse como arte provisional.
  if (!assetRegistry) {
    errors.push('falta el registro de activos: el paquete no puede publicarse sin licencias');
  } else {
    const assetFindings = blockingAssetFindings(validateAssetRegistry(assetRegistry));
    for (const finding of assetFindings) errors.push(`activos: ${finding.message}`);
    const assets = new Map((assetRegistry.assets ?? []).map((asset) => [asset.assetId, asset]));
    for (const prefabId of ARCHETYPE_PREFAB_IDS) {
      if (!assets.has(prefabId)) {
        errors.push(`el prefab ${prefabId} no está registrado`);
      }
    }
    for (const scene of scenes) {
      for (const building of scene.buildings) {
        const prefabId = PREFAB_BY_ARCHETYPE[building.archetype];
        if (!prefabId) {
          errors.push(`${scene.sceneId}/${building.id}: arquetipo sin prefab`);
          continue;
        }
        const asset = assets.get(prefabId);
        if (!asset) {
          errors.push(`${scene.sceneId}/${building.id}: prefab no registrado ${prefabId}`);
        } else if (asset.status === 'rejected') {
          errors.push(`${scene.sceneId}/${building.id}: asset rechazado ${prefabId}`);
        }
      }
    }
    for (const prefabId of HOUSING_PREFAB_IDS) {
      if (!assets.has(prefabId)) {
        errors.push(`el prefab de vivienda ${prefabId} no está registrado`);
      }
    }
    for (const tier of Object.keys(HOUSING_VISUAL_PROFILES)) {
      const profile = HOUSING_VISUAL_PROFILES[tier];
      const asset = assets.get(profile.visualPrefabId);
      if (!asset) {
        errors.push(`${tier}: el prefab ${profile.visualPrefabId} no está registrado`);
      } else if (asset.kind === 'code-drawn-placeholder' && asset.status !== 'draft') {
        errors.push(`${tier}: un placeholder no puede presentarse como ${asset.status}`);
      }
    }
    for (const finding of blockingHousingFindings(validateHousingVisualProfiles())) {
      errors.push(`vivienda: ${finding.message}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`contenido de escenas inválido:\n- ${errors.join('\n- ')}`);
  }

  const sorted = [...scenes].sort((a, b) => (a.sceneId < b.sceneId ? -1 : 1));
  const contentHash = computeSceneContentHash(source.contentVersion, sorted);

  return {
    format: CLIENT_SCENE_FORMAT,
    contentVersion: source.contentVersion,
    contentHash,
    notice:
      'Contenido jugable validado. Las escenas sintéticas no representan cartografía oficial. Estar registrado en el catálogo administrativo no implica tener escena.',
    templateIds: [...usedTemplates].sort(),
    scenes: sorted,
  };
}

export function renderSceneJson(bundle) {
  return `${JSON.stringify(bundle, null, 2)}\n`;
}

async function loadDomain() {
  const domain = await import('../../../packages/domain/dist/index.js');
  return domain;
}

function parseArgs(argv) {
  const flags = { check: false, out: DEFAULT_OUT };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--check') flags.check = true;
    else if (arg === '--out') {
      const value = argv[index + 1];
      if (!value) throw new Error('--out needs a path');
      flags.out = path.resolve(value);
      index += 1;
    } else if (arg === '--help' || arg === '-h') flags.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return flags;
}

async function main(argv, io) {
  let flags;
  try {
    flags = parseArgs(argv);
  } catch (error) {
    io.err(`error: ${error.message}\n`);
    return 2;
  }
  if (flags.help) {
    io.out('Usage: node tools/world-content/src/scene-export.mjs [--out <file>] [--check]\n');
    return 0;
  }

  let text;
  let bundle;
  try {
    const [source, territoryCatalog, assetRegistry, domain] = await Promise.all([
      readJson(SOURCE_PATH),
      readJson(CLIENT_TERRITORY_PATH),
      readJson(ASSET_REGISTRY_PATH),
      loadDomain(),
    ]);
    bundle = await buildClientSceneBundle(source, { ...domain, territoryCatalog, assetRegistry });
    text = renderSceneJson(bundle);
  } catch (error) {
    io.err(`error: ${error.message}\n`);
    return 1;
  }

  if (flags.check) {
    let current = null;
    try {
      current = await readFile(flags.out, 'utf8');
    } catch {
      current = null;
    }
    if (current === text) {
      io.out(`playable scenes are up to date (${bundle.scenes.length} scenes)\n`);
      return 0;
    }
    io.err(
      `error: ${path.relative(REPO_ROOT, flags.out)} is stale or missing. Run: node tools/world-content/src/scene-export.mjs\n`,
    );
    return 1;
  }

  await mkdir(path.dirname(flags.out), { recursive: true });
  await writeFile(flags.out, text, 'utf8');
  io.out(
    `wrote ${path.relative(REPO_ROOT, flags.out)}: ${bundle.scenes.length} scenes, templates ${bundle.templateIds.join(', ')}\n`,
  );
  io.out(`content sha256: ${bundle.contentHash}\n`);
  return 0;
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  main(process.argv.slice(2), {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  }).then((code) => {
    process.exitCode = code;
  });
}
