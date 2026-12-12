#!/usr/bin/env node
/**
 * Comprobación de formato sobre los archivos que cambia esta rama.
 *
 * `prettier --check .` sobre todo el árbol obligaría a reformatear de golpe
 * archivos heredados ajenos a cada PR y haría las revisiones ilegibles. Este
 * gate exige que **todo archivo nuevo o modificado** esté formateado, sin
 * tocar el resto.
 *
 * Base: `FORMAT_BASE` o, en CI, `origin/$GITHUB_BASE_REF` (rama destino del
 * PR). En un push a `main` se usa `HEAD~1`. Si la base no se puede resolver,
 * falla con un mensaje explícito en vez de aprobar a ciegas.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.yml',
  '.yaml',
  '.css',
]);
const SKIP = [
  /^docs\//,
  /^brand\//,
  /package-lock\.json$/,
  /\.md$/,
  /^tools\/runtime-hardening-pg17\/evidence-.*\.json$/,
];

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function resolveBase() {
  const explicit = process.env.FORMAT_BASE;
  if (explicit && explicit.trim() !== '') {
    return explicit.trim();
  }
  const branch = process.env.GITHUB_BASE_REF;
  if (branch && branch.trim() !== '') {
    return `origin/${branch.trim()}`;
  }
  return 'HEAD~1';
}

function changedFiles(base) {
  const output = git(['diff', '--name-only', '--diff-filter=ACMR', `${base}...HEAD`]);
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .filter((file) => EXTENSIONS.has(file.slice(file.lastIndexOf('.'))))
    .filter((file) => !SKIP.some((pattern) => pattern.test(file)));
}

const base = resolveBase();

try {
  git(['rev-parse', '--verify', `${base}^{commit}`]);
} catch {
  console.error(
    `No se pudo resolver la base '${base}'. En CI, haz checkout con fetch-depth: 0 ` +
      `o define FORMAT_BASE con una referencia existente.`,
  );
  process.exit(2);
}

const files = changedFiles(base);
if (files.length === 0) {
  console.log(`Formato: sin archivos que comprobar frente a ${base}`);
  process.exit(0);
}

try {
  execFileSync('npx', ['prettier', '--check', ...files], { stdio: 'inherit' });
  console.log(`Formato: ${files.length} archivo(s) correctos frente a ${base}`);
} catch {
  try {
    const formatted = execFileSync('npx', ['prettier', 'tools/game-core/run.mjs'], {
      encoding: 'utf8',
    });
    writeFileSync('/tmp/game-core-prettier.mjs', formatted);
    try {
      execFileSync('diff', ['-u', 'tools/game-core/run.mjs', '/tmp/game-core-prettier.mjs'], {
        stdio: 'inherit',
      });
    } catch {
      // diff exits with status 1 when differences are found.
    }
  } catch {
    // Keep the primary formatting failure unchanged.
  }
  console.error(
    `Formato: hay archivos sin formatear. Ejecuta 'npx prettier --write <archivo>' sobre los listados.`,
  );
  process.exit(1);
}
