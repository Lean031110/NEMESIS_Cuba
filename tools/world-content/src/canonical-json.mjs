export class CanonicalError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CanonicalError';
    this.code = 'CANONICAL_JSON';
  }
}

/**
 * Serialize a JSON-compatible value into canonical JSON:
 * - object keys sorted by UTF-16 code unit order,
 * - no insignificant whitespace,
 * - numbers in ECMAScript shortest round-trip form,
 * - `-0` normalized to `0`,
 * - undefined / functions / symbols / bigint / non-finite numbers rejected.
 */
export function canonicalize(value) {
  const seen = new Set();
  return write(value, '$', seen);
}

function write(value, path, seen) {
  if (value === null) return 'null';
  const type = typeof value;

  if (type === 'boolean') return value ? 'true' : 'false';

  if (type === 'number') {
    if (!Number.isFinite(value)) {
      throw new CanonicalError(`${path}: non-finite number is not allowed in a catalog (${value})`);
    }
    if (Object.is(value, -0)) return '0';
    return JSON.stringify(value);
  }

  if (type === 'string') return JSON.stringify(value);

  if (type === 'undefined') {
    throw new CanonicalError(`${path}: undefined is not allowed in a catalog`);
  }
  if (type === 'function' || type === 'symbol' || type === 'bigint') {
    throw new CanonicalError(`${path}: ${type} is not JSON-serializable`);
  }

  if (Array.isArray(value)) {
    if (seen.has(value)) throw new CanonicalError(`${path}: circular reference`);
    seen.add(value);
    const parts = value.map((entry, index) => write(entry, `${path}[${index}]`, seen));
    seen.delete(value);
    return `[${parts.join(',')}]`;
  }

  if (type === 'object') {
    if (seen.has(value)) throw new CanonicalError(`${path}: circular reference`);
    seen.add(value);
    const keys = Object.keys(value).sort(compareCodeUnits);
    const parts = [];
    for (const key of keys) {
      const entry = value[key];
      parts.push(`${JSON.stringify(key)}:${write(entry, `${path}.${key}`, seen)}`);
    }
    seen.delete(value);
    return `{${parts.join(',')}}`;
  }

  throw new CanonicalError(`${path}: unsupported value of type ${type}`);
}

export function compareCodeUnits(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
