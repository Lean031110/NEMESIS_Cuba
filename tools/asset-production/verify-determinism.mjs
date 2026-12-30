#!/usr/bin/env node
/**
 * Verificación de reproducibilidad del productor de assets.
 *
 * Ejecuta `produce.mjs` dos veces sobre el mismo estado y compara el SHA-256
 * de cada archivo generado (PNG, JSON de atlas, manifiesto y registro
 * canónico). Si difieren, falla: un recurso no determinista no puede entrar
 * en el repositorio.
 *
 * Requisito: `npm run build -w @nemesis/domain`.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');

function hashFile(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function listFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory)) {
    const full = resolve(directory, entry);
    const info = statSync(full);
    if (info.isDirectory()) files.push(...listFiles(full));
    else if (/\.(png|svg|json)$/i.test(entry)) files.push(full);
  }
  return files;
}

function snapshot() {
  const files = [
    ...listFiles(resolve(root, 'assets/generated')),
    resolve(root, 'tools/assets-gallery/manifest.json'),
    resolve(root, 'tools/world-content/content/assets/registry.json'),
  ].sort();
  return new Map(files.map((file) => [relative(root, file), hashFile(file)]));
}

function produce() {
  execFileSync(process.execPath, [resolve(here, 'produce.mjs')], {
    cwd: root,
    stdio: 'pipe',
  });
}

function main() {
  produce();
  const first = snapshot();
  produce();
  const second = snapshot();
  const differences = [];
  const keys = new Set([...first.keys(), ...second.keys()]);
  for (const key of [...keys].sort()) {
    if (first.get(key) !== second.get(key)) {
      differences.push(`${key}: ${first.get(key) ?? 'ausente'} != ${second.get(key) ?? 'ausente'}`);
    }
  }
  if (differences.length > 0) {
    console.error('ASSET REPRODUCIBILITY FAIL — el productor no es determinista:');
    for (const difference of differences) console.error(`- ${difference}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `ASSET REPRODUCIBILITY PASS — ${first.size} archivos con SHA-256 idéntico en dos ejecuciones consecutivas.`,
  );
}

main();
