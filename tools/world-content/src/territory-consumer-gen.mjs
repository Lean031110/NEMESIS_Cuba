// Genera la copia consumidora del catálogo territorial en
// `packages/territory/src/data/catalogData.ts` a partir del catálogo canónico
// validado (`apps/web/src/territory/data/cuba-territories.json`). Así no existen
// dos listas nacionales mantenidas a mano: la fuente única es `tools/world-content`.
//
// Uso:
//   node tools/world-content/src/territory-consumer-gen.mjs [--out <file>] [--check]

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
const CANONICAL_PATH = path.join(REPO_ROOT, 'apps/web/src/territory/data/cuba-territories.json');
const DEFAULT_OUT = path.join(REPO_ROOT, 'packages/territory/src/data/catalogData.ts');

const HEADER = `/**
 * Catálogo administrativo de Cuba, generado desde
 * tools/world-content (PR #43) y validado contra la fuente ONEI.
 * No editar a mano: regenerar con el exportador territorial.
 */
import type { TerritoryClientBundle } from '../types.js';

`;

function parseArgs(argv) {
  const flags = { check: false, out: DEFAULT_OUT };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') flags.check = true;
    else if (arg === '--out') {
      const value = argv[i + 1];
      if (!value) throw new Error('--out needs a path');
      flags.out = path.resolve(value);
      i += 1;
    } else if (arg === '--help' || arg === '-h') flags.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return flags;
}

async function buildText() {
  const canonical = JSON.parse(await readFile(CANONICAL_PATH, 'utf8'));
  const raw = `${HEADER}export const TERRITORY_DATA: TerritoryClientBundle = ${JSON.stringify(canonical, null, 2)};\n`;
  // Normalizar con prettier para que coincida con el estilo del repositorio.
  const tmp = path.join(os.tmpdir(), `catalogData-${Date.now()}.ts`);
  await writeFile(tmp, raw, 'utf8');
  try {
    execFileSync(
      'npx',
      ['prettier', '--write', '--config', path.join(REPO_ROOT, '.prettierrc.json'), tmp],
      { stdio: 'ignore', cwd: REPO_ROOT },
    );
  } catch {
    // prettier puede no estar disponible; se devuelve el texto sin normalizar
  }
  const formatted = await readFile(tmp, 'utf8');
  try {
    await (await import('node:fs/promises')).unlink(tmp);
  } catch {
    // ignore
  }
  return formatted;
}

async function main(argv) {
  let flags;
  try {
    flags = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`error: ${error.message}\n`);
    return 2;
  }
  if (flags.help) {
    process.stdout.write('Usage: node tools/world-content/src/territory-consumer-gen.mjs [--out <file>] [--check]\n');
    return 0;
  }

  let text;
  try {
    text = await buildText();
  } catch (error) {
    process.stderr.write(`error: ${error.message}\n`);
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
      process.stdout.write('catalogo consumidor actualizado (paridad completa)\n');
      return 0;
    }
    process.stderr.write(
      `error: ${path.relative(REPO_ROOT, flags.out)} esta desactualizado. Ejecuta: node tools/world-content/src/territory-consumer-gen.mjs\n`,
    );
    return 1;
  }

  await mkdir(path.dirname(flags.out), { recursive: true });
  await writeFile(flags.out, text, 'utf8');
  process.stdout.write(`wrote ${path.relative(REPO_ROOT, flags.out)}\n`);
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

export { buildText };