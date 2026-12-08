import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSchema } from '../src/json-schema.mjs';
import { loadSchema } from '../src/loader.mjs';

const schema = compileSchema(await loadSchema());

function catalogFile(overrides = {}) {
  return {
    schemaVersion: 1,
    kind: 'locations',
    id: 'file-ok',
    name: 'File',
    contentVersion: '1.0.0',
    status: 'draft',
    dataProvenance: 'synthetic',
    locations: [],
    ...overrides,
  };
}

function location(overrides = {}) {
  return {
    id: 'loc-one',
    type: 'building',
    worldId: 'world-one',
    parentId: null,
    relationToParent: 'contains',
    sceneId: null,
    name: 'Building',
    description: 'A building.',
    position: null,
    bounds: { x: 1, y: 1, width: 10, height: 10 },
    tags: ['tag'],
    status: 'draft',
    contentVersion: '1.0.0',
    dataProvenance: 'synthetic',
    assets: [],
    ...overrides,
  };
}

test('accepts a minimal, well-formed catalog file', () => {
  const result = schema(catalogFile({ locations: [location()] }));
  assert.equal(result.valid, true, JSON.stringify(result.errors));
});

test('rejects a missing required property', () => {
  const data = catalogFile();
  delete data.kind;
  const result = schema(data);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.keyword === 'required' && e.path.endsWith('.kind')));
});

test('rejects an unknown kind and an unknown location type', () => {
  assert.equal(schema(catalogFile({ kind: 'not-a-kind' })).valid, false);
  assert.equal(schema(catalogFile({ kind: 'locations', locations: [location({ type: 'castle' })] })).valid, false);
});

test('rejects malformed ids', () => {
  const result = schema(catalogFile({ locations: [location({ id: 'Bad_ID' })] }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.keyword === 'pattern'));
});

test('rejects a negative or zero footprint dimension', () => {
  for (const width of [-5, 0]) {
    const result = schema(catalogFile({ locations: [location({ bounds: { x: 0, y: 0, width, height: 10 } })] }));
    assert.equal(result.valid, false, `width ${width} should be rejected`);
    assert.ok(
      result.errors.some((e) => e.keyword === 'exclusiveMinimum' || e.keyword === 'anyOf' || e.keyword === 'oneOf'),
      JSON.stringify(result.errors),
    );
  }
});

test('rejects unknown properties (typo protection)', () => {
  const result = schema(catalogFile({ locations: [location({ stauts: 'draft' })] }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.keyword === 'additionalProperties'));
});

test('rejects duplicate tags', () => {
  const result = schema(catalogFile({ locations: [location({ tags: ['a', 'a'] })] }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.keyword === 'uniqueItems'));
});

test('applies oneOf to a feature shape (a line needs at least two points)', () => {
  const scene = {
    id: 'scene-one',
    worldId: 'world-one',
    name: 'Scene',
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    cells: { origin: { x: 0, y: 0 }, size: { width: 4, height: 4 } },
    layers: [{ id: 'layer-one', kind: 'walkable', z: 0, features: [{ id: 'f-one', kind: 'line', shape: [{ x: 1, y: 1 }] }] }],
    contentVersion: '1.0.0',
    status: 'draft',
    dataProvenance: 'synthetic',
    assets: [],
  };
  const result = schema(catalogFile({ kind: 'scenes', locations: [], scenes: [scene] }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.keyword === 'oneOf'));
});

test('requires connections for the routes kind', () => {
  assert.equal(schema(catalogFile({ kind: 'routes' })).valid, false);
  assert.equal(schema(catalogFile({ kind: 'routes', connections: [] })).valid, true);
});

test('refuses to run a schema with unsupported keywords', () => {
  assert.throws(
    () => compileSchema({ type: 'object', dependentRequired: { a: ['b'] } }),
    /unsupported keywords/,
  );
});
