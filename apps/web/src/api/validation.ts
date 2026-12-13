/**
 * Validación mínima de respuestas HTTP.
 *
 * No pretende sustituir a un generador de esquemas: comprueba los campos que
 * la interfaz consume y falla de forma controlada ante una respuesta con otra
 * forma. Así un proxy, una versión vieja o un error HTML no se presentan como
 * datos del jugador.
 */
export class ResponseShapeError extends Error {
  constructor(readonly path: string) {
    super(`respuesta inválida en ${path}`);
    this.name = 'ResponseShapeError';
  }
}

export function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ResponseShapeError(path);
  }
  return value as Record<string, unknown>;
}

export function readString(source: Record<string, unknown>, key: string, path: string): string {
  const value = source[key];
  if (typeof value !== 'string') {
    throw new ResponseShapeError(`${path}.${key}`);
  }
  return value;
}

export function readNullableString(
  source: Record<string, unknown>,
  key: string,
  path: string,
): string | null {
  const value = source[key];
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ResponseShapeError(`${path}.${key}`);
  }
  return value;
}

export function readNumber(source: Record<string, unknown>, key: string, path: string): number {
  const value = source[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ResponseShapeError(`${path}.${key}`);
  }
  return value;
}

export function readInteger(source: Record<string, unknown>, key: string, path: string): number {
  const value = readNumber(source, key, path);
  if (!Number.isSafeInteger(value)) {
    throw new ResponseShapeError(`${path}.${key}`);
  }
  return value;
}

export function readNonNegativeInteger(
  source: Record<string, unknown>,
  key: string,
  path: string,
): number {
  const value = readInteger(source, key, path);
  if (value < 0) {
    throw new ResponseShapeError(`${path}.${key}`);
  }
  return value;
}

export function readBoolean(source: Record<string, unknown>, key: string, path: string): boolean {
  const value = source[key];
  if (typeof value !== 'boolean') {
    throw new ResponseShapeError(`${path}.${key}`);
  }
  return value;
}

export function readArray(source: Record<string, unknown>, key: string, path: string): unknown[] {
  const value = source[key];
  if (!Array.isArray(value)) {
    throw new ResponseShapeError(`${path}.${key}`);
  }
  return value;
}

export function readNullableObject(
  source: Record<string, unknown>,
  key: string,
  path: string,
): Record<string, unknown> | null {
  const value = source[key];
  if (value === null) {
    return null;
  }
  return asRecord(value, `${path}.${key}`);
}
