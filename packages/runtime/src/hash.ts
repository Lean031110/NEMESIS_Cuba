/**
 * Serialización canónica y hashing (doc 57 Fase 1, criterio «misma versión,
 * estado y semilla producen el mismo hash»).
 *
 * Reglas:
 * - Claves de objeto ordenadas por código UTF-16 ascendente.
 * - Números enteros seguros; se rechazan NaN/Infinity y decimales (rompen la
 *   reproducibilidad y esconden coma flotante en el estado).
 * - Sin `undefined`, funciones, símbolos ni clases: solo JSON puro.
 * - El resultado no depende del orden de inserción ni del entorno.
 */
import { createHash } from 'node:crypto';

export type JsonPrimitive = string | number | boolean | null;

export type JsonValue =
  | JsonPrimitive
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export class CanonicalJsonError extends Error {
  override readonly name: string = 'CanonicalJsonError';
}

function canonical(value: unknown, path: string): string {
  if (value === null) {
    return 'null';
  }

  switch (typeof value) {
    case 'string':
      return JSON.stringify(value);
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number': {
      if (!Number.isFinite(value)) {
        throw new CanonicalJsonError(`número no finito en ${path}`);
      }
      if (!Number.isSafeInteger(value)) {
        throw new CanonicalJsonError(`número no entero o no seguro en ${path}: ${value}`);
      }
      return JSON.stringify(value);
    }
    case 'object': {
      if (Array.isArray(value)) {
        const items = value.map((item, index) => canonical(item, `${path}[${index}]`));
        return `[${items.join(',')}]`;
      }

      const record = value as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      const entries = keys.map(
        (key) => `${JSON.stringify(key)}:${canonical(record[key], `${path}.${key}`)}`,
      );
      return `{${entries.join(',')}}`;
    }
    default:
      throw new CanonicalJsonError(`valor no serializable en ${path}: ${typeof value}`);
  }
}

/** Devuelve la forma canónica de un valor JSON puro. */
export function canonicalJson(value: JsonValue): string {
  return canonical(value, '$');
}

/** SHA-256 en hexadecimal minúsculas. */
export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

/** Hash estable de un valor JSON puro. */
export function hashJson(value: JsonValue): string {
  return sha256Hex(canonicalJson(value));
}
