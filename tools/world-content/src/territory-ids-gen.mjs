// Genera la lista tipada de territorios de contenido para `@nemesis/domain`.
//
// La fuente canónica sigue siendo el catálogo administrativo validado que
// exporta `territory-export.mjs` a `apps/web/src/territory/data/cuba-territories.json`.
// Este script no inventa ni ordena territorios: copia los ids reales para que el
// dominio pueda rechazar un territorio desconocido en el contenido sin cargar
// un JSON en el navegador ni duplicar nombres, códigos o jerarquía.
//
// Uso:
//   node tools/world-content/src/territory-ids-gen.mjs [--check]

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
export const CATALOG_PATH = path.join(
  REPO_ROOT,
  'apps/web/src/territory/data/cuba-territories.json',
);
export const OUT_PATH = path.join(REPO_ROOT, 'packages/domain/src/territory-catalog.generated.ts');

function singleQuote(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export function renderIdsModule(catalog) {
  if (!catalog || !Array.isArray(catalog.territories)) {
    throw new Error('el catálogo territorial no tiene una lista territories');
  }
  const territories = catalog.territories
    .filter((territory) => territory.type !== 'country')
    .map((territory) => ({ id: territory.id, type: territory.type }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (territories.length === 0) throw new Error('el catálogo territorial está vacío');

  const ids = territories.map((territory) => `  ${singleQuote(territory.id)},`).join('\n');
  const levels = territories
    .map((territory) => `  ${singleQuote(territory.id)}: ${singleQuote(territory.type)},`)
    .join('\n');

  const raw = `/**
 * GENERADO POR \`tools/world-content/src/territory-ids-gen.mjs\`. NO EDITAR A MANO.
 *
 * Ids del catálogo administrativo validado (15 provincias, 1 municipio especial
 * y 167 municipios). Es la lista de territorios que pueden referenciar
 * contenido. El origen del personaje usa una lista cerrada distinta y menor:
 * \`ORIGIN_TERRITORY_IDS\`.
 *
 * Hash del catálogo de origen: ${catalog.contentHash ?? 'sin hash'}.
 */
export const CONTENT_TERRITORY_IDS = Object.freeze([
${ids}
] as const);

/** Nivel administrativo de cada id de contenido. */
export const CONTENT_TERRITORY_LEVELS: Readonly<
  Record<string, 'province' | 'special-municipality' | 'municipality'>
> = Object.freeze({
${levels}
});
`;

  return raw;
}

async function main(argv) {
  const check = argv.includes('--check');
  const catalog = JSON.parse(await readFile(CATALOG_PATH, 'utf8'));
  const text = renderIdsModule(catalog);
  if (check) {
    let current = null;
    try {
      current = await readFile(OUT_PATH, 'utf8');
    } catch {
      current = null;
    }
    if (current === text) {
      process.stdout.write(
        `territory ids are up to date (${catalog.territories.length - 1} ids)\n`,
      );
      return 0;
    }
    process.stderr.write(
      'error: packages/domain/src/territory-catalog.generated.ts is stale. Run: node tools/world-content/src/territory-ids-gen.mjs\n',
    );
    return 1;
  }
  await writeFile(OUT_PATH, text, 'utf8');
  process.stdout.write(`wrote ${path.relative(REPO_ROOT, OUT_PATH)}\n`);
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
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
