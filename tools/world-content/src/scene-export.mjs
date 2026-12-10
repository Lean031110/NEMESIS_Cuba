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
import { canonicalize, sha256Hex } from './canonical.mjs';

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
    territoryCatalog,
  } = deps;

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
      const territory = territoryById.get(config.territoryId);
      if (!territory) {
        errors.push(`${config.sceneId}: territorio desconocido ${config.territoryId}`);
      } else if (territory.type !== 'province' && territory.type !== 'special-municipality') {
        errors.push(
          `${config.sceneId}: el contenido jugable no puede apuntar a un municipio subordinado`,
        );
      }
    }
    // Solo el barrio piloto declara territorio con geometría sintética, y está
    // documentado. Las demás escenas sintéticas no se asignan a un lugar real.
    if (
      config.synthetic &&
      config.territoryId !== null &&
      config.sceneId !== FIRST_NEIGHBORHOOD.id
    ) {
      errors.push(
        `${config.sceneId}: una escena sintética no puede declararse de un territorio real`,
      );
    }
    scenes.push(config);
  }

  const pilot = scenes.find((scene) => scene.sceneId === FIRST_NEIGHBORHOOD.id);
  if (!pilot) {
    errors.push('falta la escena del barrio piloto en la fuente de contenido');
  } else {
    if (
      pilot.size.width !== FIRST_NEIGHBORHOOD.width ||
      pilot.size.height !== FIRST_NEIGHBORHOOD.height
    ) {
      errors.push('la escena piloto no mide lo mismo que FIRST_NEIGHBORHOOD');
    }
    const obstacles = FIRST_NEIGHBORHOOD.obstacles;
    if (pilot.buildings.length !== obstacles.length) {
      errors.push('la escena piloto y el dominio no tienen el mismo número de edificios');
    }
    for (const building of pilot.buildings) {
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
      } else if (!pilot.buildings.some((building) => building.id === obstacle.visualId)) {
        errors.push(`el obstáculo ${obstacle.visualId} no tiene descripción de escena`);
      }
    }
    const places = FIRST_NEIGHBORHOOD.places;
    if (pilot.interactionPoints.length !== places.length) {
      errors.push('la escena piloto y el dominio no tienen el mismo número de lugares');
    }
    for (const point of pilot.interactionPoints) {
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

  if (errors.length > 0) {
    throw new Error(`contenido de escenas inválido:\n- ${errors.join('\n- ')}`);
  }

  const sorted = [...scenes].sort((a, b) => (a.sceneId < b.sceneId ? -1 : 1));
  const contentHash = sha256Hex(
    canonicalize({ contentVersion: source.contentVersion, scenes: sorted }),
  );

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
    const [source, territoryCatalog, domain] = await Promise.all([
      readJson(SOURCE_PATH),
      readJson(CLIENT_TERRITORY_PATH),
      loadDomain(),
    ]);
    bundle = await buildClientSceneBundle(source, { ...domain, territoryCatalog });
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
