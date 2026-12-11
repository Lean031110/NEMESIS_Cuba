// Paridad entre el catálogo canónico y una copia consumidora.
//
// La fuente única es el catálogo administrativo validado por
// `tools/world-content` y exportado a
// `apps/web/src/territory/data/cuba-territories.json`. La PR #44 incorpora una
// copia generada en `packages/territory/src/data/catalogData.ts`; este script
// demuestra que los ids y el hash coinciden, para que no existan dos listas
// nacionales mantenidas a mano.
//
// Uso:
//   node tools/territory-parity/check.mjs [--against <catalogData.ts>] [--json]

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');
export const CANONICAL_PATH = path.join(
  REPO_ROOT,
  'apps/web/src/territory/data/cuba-territories.json',
);
export const DEFAULT_OTHER = path.join(REPO_ROOT, 'packages/territory/src/data/catalogData.ts');

export function compareCatalogs(canonical, otherText) {
  const canonicalIds = canonical.territories.map((territory) => territory.id).sort();
  // El archivo consumidor declara `id: '...'` para cada territorio; el id de la
  // fuente documental (`src-onei-dpa`) también aparece y se excluye.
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

function parseArgs(argv) {
  const flags = { other: DEFAULT_OTHER, json: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--against') {
      const value = argv[index + 1];
      if (!value) throw new Error('--against needs a path');
      flags.other = path.resolve(value);
      index += 1;
    } else if (arg === '--json') flags.json = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return flags;
}

async function main(argv) {
  const flags = parseArgs(argv);
  const canonical = JSON.parse(await readFile(CANONICAL_PATH, 'utf8'));
  let otherText;
  try {
    otherText = await readFile(flags.other, 'utf8');
  } catch {
    process.stdout.write(
      `parity: no hay catálogo consumidor en ${path.relative(REPO_ROOT, flags.other)}; nada que comparar\n`,
    );
    return 0;
  }
  const result = compareCatalogs(canonical, otherText);
  if (flags.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else {
    process.stdout.write(
      `parity: canonical ${result.canonicalIds} ids, other ${result.otherIds} ids, ` +
        `missing ${result.missing.length}, extra ${result.extra.length}, ` +
        `hash ${result.hashMatches ? 'match' : 'MISMATCH'}\n`,
    );
  }
  const ok =
    result.missing.length === 0 &&
    result.extra.length === 0 &&
    result.duplicateOtherIds === 0 &&
    result.hashMatches;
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
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      process.stderr.write(`error: ${error.message}\n`);
      process.exitCode = 1;
    },
  );
}
