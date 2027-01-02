import assert from 'node:assert/strict';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { PROTECTED_ROOTS, assertSafeOutput, createTemporaryOutput } from '../src/temp-output.mjs';

const REPO_ROOT = resolve(import.meta.dirname, '../../..');

test('la salida temporal se crea fuera del repositorio y acepta escritura', () => {
  const directory = createTemporaryOutput('nemesis-assets-test-');
  try {
    assert.equal(directory.startsWith(REPO_ROOT), false);
    assert.equal(assertSafeOutput(directory, REPO_ROOT), directory);
    const file = join(directory, 'sample.txt');
    writeFileSync(file, 'ok');
    assert.equal(existsSync(file), true);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('rechaza escribir en catálogos, registro de derechos y assets del juego', () => {
  for (const protectedRoot of PROTECTED_ROOTS) {
    assert.throws(
      () => assertSafeOutput(join(protectedRoot, 'sample.txt'), REPO_ROOT),
      /salida rechazada/,
      protectedRoot,
    );
  }
});

test('rechaza la raíz del repositorio y rutas que escapan del catálogo', () => {
  assert.throws(() => assertSafeOutput('.', REPO_ROOT), /raíz del repositorio/);
  assert.throws(
    () => assertSafeOutput('assets/../tools/assets-gallery/manifest.json', REPO_ROOT),
    /salida rechazada/,
  );
});

test('acepta una ruta fuera del repositorio distinta de la temporal', () => {
  const output = resolve(REPO_ROOT, '..', 'nemesis-output-test');
  assert.equal(assertSafeOutput(output, REPO_ROOT), output);
});
