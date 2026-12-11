// Minimal, dependency-free JSON Schema validator covering the subset used by
// schemas/world-catalog.schema.json (draft 2020-12 subset).
//
// Supported keywords: $ref (local JSON pointers), type, enum, const, allOf,
// anyOf, oneOf, not, if/then/else, required, properties, additionalProperties,
// items, minItems, maxItems, uniqueItems, minProperties, maxProperties,
// minLength, maxLength, pattern, minimum, maximum, exclusiveMinimum,
// exclusiveMaximum, multipleOf.
//
// `format` is treated as an annotation and is NOT enforced, except for the
// explicitly documented patterns in the schema itself.
//
// This is intentionally small: it is a catalog checker, not a general-purpose
// schema engine. Unsupported keywords are reported once per schema root so a
// future schema edit cannot silently skip validation.

import { canonicalize } from './canonical.mjs';

const SUPPORTED = new Set([
  '$schema',
  '$id',
  '$defs',
  '$comment',
  '$ref',
  'type',
  'enum',
  'const',
  'allOf',
  'anyOf',
  'oneOf',
  'not',
  'if',
  'then',
  'else',
  'required',
  'properties',
  'additionalProperties',
  'items',
  'minItems',
  'maxItems',
  'uniqueItems',
  'minProperties',
  'maxProperties',
  'minLength',
  'maxLength',
  'pattern',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'format',
  'title',
  'description',
  'default',
]);

export class SchemaCompileError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SchemaCompileError';
    this.code = 'SCHEMA_COMPILE';
  }
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  if (typeof value === 'number' && Number.isFinite(value)) return 'number';
  return typeof value;
}

function matchesType(value, expected) {
  const actual = typeOf(value);
  if (expected === 'number') return actual === 'number' || actual === 'integer';
  if (expected === 'integer') return actual === 'integer';
  return actual === expected;
}

function deepEqual(a, b) {
  try {
    return canonicalize(a) === canonicalize(b);
  } catch {
    return false;
  }
}

function resolvePointer(root, ref) {
  if (ref === '#') return root;
  if (!ref.startsWith('#/')) return undefined;
  const parts = ref
    .slice(2)
    .split('/')
    .map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  let node = root;
  for (const part of parts) {
    if (node === null || typeof node !== 'object' || !(part in node)) return undefined;
    node = node[part];
  }
  return node;
}

function collectUnsupported(schema, found, path = '#') {
  if (!schema || typeof schema !== 'object') return;
  for (const key of Object.keys(schema)) {
    if (!SUPPORTED.has(key)) found.add(`${path}/${key}`);
  }
  for (const key of ['properties', '$defs']) {
    const group = schema[key];
    if (group && typeof group === 'object') {
      for (const [name, sub] of Object.entries(group)) {
        collectUnsupported(sub, found, `${path}/${key}/${name}`);
      }
    }
  }
  for (const key of ['allOf', 'anyOf', 'oneOf']) {
    if (Array.isArray(schema[key])) {
      schema[key].forEach((sub, i) => collectUnsupported(sub, found, `${path}/${key}/${i}`));
    }
  }
  for (const key of ['items', 'not', 'if', 'then', 'else', 'additionalProperties']) {
    if (schema[key] && typeof schema[key] === 'object') {
      collectUnsupported(schema[key], found, `${path}/${key}`);
    }
  }
}

/**
 * Compile a schema root once; returns a validator that collects structured
 * errors instead of throwing on the first problem.
 */
export function compileSchema(root) {
  if (!root || typeof root !== 'object') {
    throw new SchemaCompileError('schema root must be a JSON object');
  }
  const unsupported = new Set();
  collectUnsupported(root, unsupported);
  if (unsupported.size > 0) {
    throw new SchemaCompileError(
      `schema uses unsupported keywords: ${[...unsupported].sort().join(', ')}`,
    );
  }

  /** @returns {{valid: boolean, errors: Array<{path: string, keyword: string, message: string}>}} */
  function validate(data) {
    const errors = [];
    check(data, root, '$', errors, new Set());
    return { valid: errors.length === 0, errors };
  }

  function check(value, schema, path, errors, refStack) {
    if (schema === true || schema === undefined) return;
    if (schema === false) {
      errors.push({ path, keyword: 'false', message: 'no value is allowed here' });
      return;
    }
    if (typeof schema !== 'object' || schema === null) return;

    if (schema.$ref !== undefined) {
      const target = resolvePointer(root, schema.$ref);
      if (target === undefined) {
        throw new SchemaCompileError(`unresolvable $ref: ${schema.$ref}`);
      }
      const key = `${schema.$ref}|${path}`;
      if (refStack.has(key)) return;
      refStack.add(key);
      check(value, target, path, errors, refStack);
      refStack.delete(key);
    }

    if (Array.isArray(schema.allOf)) {
      for (const sub of schema.allOf) check(value, sub, path, errors, refStack);
    }

    if (Array.isArray(schema.anyOf)) {
      const failures = [];
      const ok = schema.anyOf.some((sub) => {
        const local = [];
        check(value, sub, path, local, refStack);
        failures.push(local);
        return local.length === 0;
      });
      if (!ok) {
        const detail = failures
          .map((list) => list[0]?.message)
          .filter(Boolean)
          .slice(0, 3)
          .join(' / ');
        errors.push({
          path,
          keyword: 'anyOf',
          message: `does not match any allowed shape${detail ? ` (${detail})` : ''}`,
        });
      }
    }

    if (Array.isArray(schema.oneOf)) {
      let matches = 0;
      const failureMessages = [];
      for (const sub of schema.oneOf) {
        const local = [];
        check(value, sub, path, local, refStack);
        if (local.length === 0) matches += 1;
        else if (local[0]) failureMessages.push(local[0].message);
      }
      if (matches !== 1) {
        errors.push({
          path,
          keyword: 'oneOf',
          message:
            matches === 0
              ? `does not match any allowed shape (${failureMessages.slice(0, 2).join(' / ')})`
              : `matches ${matches} mutually exclusive shapes`,
        });
      }
    }

    if (schema.not) {
      const local = [];
      check(value, schema.not, path, local, refStack);
      if (local.length === 0) {
        errors.push({ path, keyword: 'not', message: 'value matches a forbidden shape' });
      }
    }

    if (schema.if) {
      const local = [];
      check(value, schema.if, path, local, refStack);
      if (local.length === 0) {
        if (schema.then) check(value, schema.then, path, errors, refStack);
      } else if (schema.else) {
        check(value, schema.else, path, errors, refStack);
      }
    }

    if (schema.type !== undefined) {
      const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
      if (!allowed.some((t) => matchesType(value, t))) {
        errors.push({
          path,
          keyword: 'type',
          message: `expected ${allowed.join(' | ')}, received ${typeOf(value)}`,
        });
        return;
      }
    }

    if (schema.enum !== undefined && !schema.enum.some((option) => deepEqual(option, value))) {
      errors.push({
        path,
        keyword: 'enum',
        message: `value ${JSON.stringify(value)} is not one of ${JSON.stringify(schema.enum)}`,
      });
    }

    if (schema.const !== undefined && !deepEqual(schema.const, value)) {
      errors.push({
        path,
        keyword: 'const',
        message: `value must equal ${JSON.stringify(schema.const)}`,
      });
    }

    if (typeof value === 'string') {
      if (schema.minLength !== undefined && [...value].length < schema.minLength) {
        errors.push({
          path,
          keyword: 'minLength',
          message: `string is shorter than ${schema.minLength} characters`,
        });
      }
      if (schema.maxLength !== undefined && [...value].length > schema.maxLength) {
        errors.push({
          path,
          keyword: 'maxLength',
          message: `string is longer than ${schema.maxLength} characters`,
        });
      }
      if (schema.pattern !== undefined) {
        let re;
        try {
          re = new RegExp(schema.pattern, 'u');
        } catch (error) {
          throw new SchemaCompileError(`invalid pattern ${schema.pattern}: ${error.message}`);
        }
        if (!re.test(value)) {
          errors.push({
            path,
            keyword: 'pattern',
            message: `string ${JSON.stringify(value)} does not match ${schema.pattern}`,
          });
        }
      }
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      if (schema.minimum !== undefined && value < schema.minimum) {
        errors.push({ path, keyword: 'minimum', message: `must be >= ${schema.minimum}` });
      }
      if (schema.maximum !== undefined && value > schema.maximum) {
        errors.push({ path, keyword: 'maximum', message: `must be <= ${schema.maximum}` });
      }
      if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
        errors.push({
          path,
          keyword: 'exclusiveMinimum',
          message: `must be > ${schema.exclusiveMinimum}`,
        });
      }
      if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) {
        errors.push({
          path,
          keyword: 'exclusiveMaximum',
          message: `must be < ${schema.exclusiveMaximum}`,
        });
      }
      if (schema.multipleOf !== undefined) {
        const ratio = value / schema.multipleOf;
        if (Math.abs(ratio - Math.round(ratio)) > 1e-9) {
          errors.push({
            path,
            keyword: 'multipleOf',
            message: `must be a multiple of ${schema.multipleOf}`,
          });
        }
      }
    }

    if (Array.isArray(value)) {
      if (schema.minItems !== undefined && value.length < schema.minItems) {
        errors.push({
          path,
          keyword: 'minItems',
          message: `array has ${value.length} items, minimum is ${schema.minItems}`,
        });
      }
      if (schema.maxItems !== undefined && value.length > schema.maxItems) {
        errors.push({
          path,
          keyword: 'maxItems',
          message: `array has ${value.length} items, maximum is ${schema.maxItems}`,
        });
      }
      if (schema.uniqueItems === true) {
        const seen = new Set();
        value.forEach((entry, index) => {
          let key;
          try {
            key = canonicalize(entry);
          } catch {
            key = `#${index}`;
          }
          if (seen.has(key)) {
            errors.push({
              path: `${path}[${index}]`,
              keyword: 'uniqueItems',
              message: 'duplicate array entry',
            });
          }
          seen.add(key);
        });
      }
      if (schema.items !== undefined) {
        value.forEach((entry, index) =>
          check(entry, schema.items, `${path}[${index}]`, errors, refStack),
        );
      }
    }

    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const keys = Object.keys(value);
      if (schema.minProperties !== undefined && keys.length < schema.minProperties) {
        errors.push({
          path,
          keyword: 'minProperties',
          message: `object has ${keys.length} properties, minimum is ${schema.minProperties}`,
        });
      }
      if (schema.maxProperties !== undefined && keys.length > schema.maxProperties) {
        errors.push({
          path,
          keyword: 'maxProperties',
          message: `object has ${keys.length} properties, maximum is ${schema.maxProperties}`,
        });
      }
      const properties = schema.properties ?? {};
      if (Array.isArray(schema.required)) {
        for (const key of schema.required) {
          if (!(key in value)) {
            errors.push({
              path: `${path}.${key}`,
              keyword: 'required',
              message: 'missing required property',
            });
          }
        }
      }
      for (const [key, sub] of Object.entries(properties)) {
        if (key in value) check(value[key], sub, `${path}.${key}`, errors, refStack);
      }
      if (schema.additionalProperties !== undefined) {
        for (const key of keys) {
          if (key in properties) continue;
          if (schema.additionalProperties === false) {
            errors.push({
              path: `${path}.${key}`,
              keyword: 'additionalProperties',
              message: 'unknown property (additionalProperties: false)',
            });
          } else if (schema.additionalProperties !== true) {
            check(value[key], schema.additionalProperties, `${path}.${key}`, errors, refStack);
          }
        }
      }
    }
  }

  return validate;
}

/** Convenience: compile once and assert validity, throwing on the first errors. */
export function assertValid(root, data, label = 'data') {
  const validate = compileSchema(root);
  const result = validate(data);
  if (!result.valid) {
    const lines = result.errors.slice(0, 10).map((e) => `${e.path}: ${e.message}`);
    throw new SchemaCompileError(`${label} does not match the schema:\n${lines.join('\n')}`);
  }
  return result;
}
