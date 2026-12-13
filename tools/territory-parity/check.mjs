import { isDeepStrictEqual } from 'node:util';
// Paridad territorial completa entre la fuente canónica (`tools/world-content`)
// y sus consumidores (`packages/territory` y `apps/web`).
//
// La fuente única es el catálogo administrativo validado por
// `tools/world-content` exportado a
// `apps/web/src/territory/data/cuba-territories.json`. Este script:
//   1. Regenera `packages/territory/src/data/catalogData.ts` desde la fuente y
//      compara byte a byte (paridad de nombres, tipos, códigos, jerarquía,
//      versiones y estados).
//   2. Valida que `sceneLinks.ts` no se desvíe del paquete de escenas canónico.
//   3. Trata la ausencia del catálogo consumidor como error en CI.
//
// Uso:
//   node tools/territory-parity/check.mjs [--json]

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildText as buildConsumerText } from '../world-content/src/territory-consumer-gen.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');
export const CANONICAL_PATH = path.join(
  REPO_ROOT,
  'apps/web/src/territory/data/cuba-territories.json',
);
export const CONSUMER_PATH = path.join(REPO_ROOT, 'packages/territory/src/data/catalogData.ts');
export const SCENES_PATH = path.join(
  REPO_ROOT,
  'tools/world-content/content/playable-scenes/scenes.json',
);
export const SCENE_LINK_FILES = [
  path.join(REPO_ROOT, 'packages/territory/src/sceneLinks.ts'),
  path.join(REPO_ROOT, 'apps/web/src/territory/sceneLinks.ts'),
];

export function compareCatalogs(canonical, otherText) {
  const canonicalIds = canonical.territories.map((territory) => territory.id).sort();
  const otherIds = [...otherText.matchAll(/\bid:\s*'([^']+)'/g)]
    .map((match) => match[1])
    .filter((id) => id !== 'src-onei-dpa')
    .sort();
  const otherHash = /contentHash:\s*'([^']+)'/.exec(otherText)?.[1] ?? null;
  const canonicalSet = new Set(canonicalIds);
  const otherSet = new Set(otherIds);
  const missing = canonicalIds.filter((id) => !otherSet.has(id));
  const extra = otherIds.filter((id) => !canonicalSet.has(id));
  return {
    canonicalIds: canonicalIds.length,
    otherIds: otherIds.length,
    duplicateOtherIds: otherIds.length - otherSet.size,
    missing,
    extra,
    canonicalHash: canonical.contentHash ?? null,
    otherHash,
    hashMatches: otherHash === (canonical.contentHash ?? null),
  };
}

export function validateCatalog(canonical, expected, actual) {
  const legacy = compareCatalogs(canonical, actual);
  return {
    catalogOk: expected === actual && !legacy.missing.length && !legacy.extra.length,
    legacy,
  };
}

export function checkLinks(canonical, scenes, consumers) {
  const canonicalIds = new Set(canonical.territories.map((t) => t.id));
  const sceneById = new Map(scenes.scenes.map((s) => [s.sceneId, s]));
  const errors = [];

  const [links, other] = consumers;
  if (!isDeepStrictEqual(links, other)) errors.push('sceneLinks difieren entre consumidores');
  const seen = new Set();
  for (const link of links) {
    if (seen.has(link.sceneId)) errors.push(`sceneLink duplicado: ${link.sceneId}`);
    seen.add(link.sceneId);
    if (!canonicalIds.has(link.territoryId)) {
      errors.push(`sceneLink referencia territorio inexistente: ${link.territoryId}`);
    }
    const scene = sceneById.get(link.sceneId);
    if (!scene) {
      errors.push(`sceneLink referencia escena inexistente: ${link.sceneId}`);
      continue;
    }
    if (scene.territoryId !== link.territoryId) {
      errors.push(
        `sceneLink ${link.sceneId} declara ${link.territoryId} pero la escena canónica usa ${scene.territoryId}`,
      );
    }
    if (scene.environmentProfile !== link.environmentProfile)
      errors.push(`environmentProfile incorrecto: ${link.sceneId}`);
  }

  // Toda escena con territorio debe tener enlace.
  for (const scene of scenes.scenes) {
    if (scene.territoryId !== null) {
      if (!links.some((l) => l.sceneId === scene.sceneId)) {
        errors.push(
          `la escena ${scene.sceneId} tiene territorio ${scene.territoryId} pero no aparece en sceneLinks`,
        );
      }
    }
  }

  return { links, errors };
}

export async function validateSceneLinks() {
  const canonical = JSON.parse(await readFile(CANONICAL_PATH, 'utf8'));
  const scenes = JSON.parse(await readFile(SCENES_PATH, 'utf8'));
  const consumers = await Promise.all(
    SCENE_LINK_FILES.map(async (file) => (await import(file)).TERRITORY_SCENE_LINKS),
  );
  return checkLinks(canonical, scenes, consumers);
}

async function main() {
  // 1. Catálogo consumidor ausente = error.
  let consumerText;
  try {
    consumerText = await readFile(CONSUMER_PATH, 'utf8');
  } catch {
    process.stderr.write(
      `error: falta el catálogo consumidor ${path.relative(REPO_ROOT, CONSUMER_PATH)}; ` +
        `en CI su ausencia es un error\n`,
    );
    return 1;
  }

  // 2. Paridad completa por regeneración.
  let generated;
  try {
    generated = await buildConsumerText();
  } catch (error) {
    process.stderr.write(`error: ${error.message}\n`);
    return 1;
  }

  // 3. Validación de sceneLinks.
  const { errors: sceneErrors } = await validateSceneLinks();
  const scenesOk = sceneErrors.length === 0;

  const canonical = JSON.parse(await readFile(CANONICAL_PATH, 'utf8'));
  const { catalogOk, legacy } = validateCatalog(canonical, generated, consumerText);

  const ok = catalogOk && scenesOk && legacy.missing.length === 0 && legacy.extra.length === 0;

  if (process.argv.includes('--json')) {
    process.stdout.write(
      JSON.stringify({ catalogOk, scenesOk, sceneErrors, legacy }, null, 2) + '\n',
    );
  } else {
    process.stdout.write(
      `parity: catalogo ${catalogOk ? 'OK' : 'DRIFT'}, sceneLinks ${scenesOk ? 'OK' : 'DRIFT'} ` +
        `(${legacy.canonicalIds} ids canonicos, ${legacy.otherIds} consumidor)\n`,
    );
    for (const e of sceneErrors) process.stderr.write(`  - ${e}\n`);
  }

  return ok ? 0 : 1;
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
  main().then((code) => {
    process.exitCode = code;
  });
}
