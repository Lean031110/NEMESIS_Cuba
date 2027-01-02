/**
 * Guarda de salida del generador procedural.
 *
 * El generador escribe únicamente en un directorio temporal. Los catálogos,
 * registros de derechos y assets consumidos por el juego son de solo lectura
 * para este módulo: cambiarlos exige una revisión humana y una PR propia.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';

/** Rutas que el generador nunca debe escribir. */
export const PROTECTED_ROOTS = Object.freeze([
  'assets',
  'apps/web/src/game/assets',
  'tools/assets-gallery',
  'tools/world-content/content/assets',
]);

function isInside(parent, child) {
  const path = relative(parent, child);
  return path !== '' && !path.startsWith('..') && !isAbsolute(path);
}

/** Crea un directorio temporal nuevo, fuera del repositorio. */
export function createTemporaryOutput(prefix = 'nemesis-assets-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

/**
 * Rechaza cualquier salida dentro de un catálogo protegido o del propio
 * repositorio. Acepta rutas temporales y rutas explícitas fuera del repo.
 */
export function assertSafeOutput(target, repoRoot = process.cwd()) {
  const root = resolve(repoRoot);
  const output = resolve(root, target);

  if (output === root) {
    throw new Error(`salida rechazada: ${target} es la raíz del repositorio`);
  }

  for (const protectedRoot of PROTECTED_ROOTS) {
    if (isInside(resolve(root, protectedRoot), output)) {
      throw new Error(`salida rechazada: ${target} está dentro de ${protectedRoot}`);
    }
  }

  return output;
}
