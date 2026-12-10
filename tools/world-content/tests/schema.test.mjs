import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSchema } from '../src/json-schema.mjs';
import { loadSchema } from '../src/loader.mjs';

const schema = compileSchema(await loadSchema());

function catalogFile(overrides = {}) {
  return {
    schemaVersion: 2,
    kind: 'locations',
    id: 'file-ok',
    name: 'File',
    contentVersion: '1.0.0',
    status: 'draft',
    dataProvenance: 'synthetic',
    catalogRole: 'playable',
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

test('accepts a minimal, well-formed schema 2 catalog file', () => {
  const result = schema(catalogFile({ locations: [location()] }));
  assert.equal(result.valid, true, JSON.stringify(result.errors));
});

test('accepts every territorial level of the docs/05 chain', () => {
  for (const type of [
    'country',
    'province',
    'special-municipality',
    'municipality',
    'settlement',
    'district',
    'neighborhood',
    'locality',
    'parcel',
    'building',
    'interior',
    'business',
    'service',
    'landmark',
    'interaction-point',
    'other',
  ]) {
    const result = schema(catalogFile({ locations: [location({ type })] }));
    assert.equal(result.valid, true, `${type} must be an accepted location type`);
  }
});

test('accepts schemaVersion 1 for legacy files and rejects anything else', () => {
  assert.equal(schema(catalogFile({ schemaVersion: 1 })).valid, true);
  assert.equal(schema(catalogFile({ schemaVersion: 3 })).valid, false);
});

test('validates catalogRole', () => {
  assert.equal(schema(catalogFile({ catalogRole: 'playable' })).valid, true);
  assert.equal(schema(catalogFile({ catalogRole: 'reference' })).valid, true);
  assert.equal(schema(catalogFile({ catalogRole: 'sandbox' })).valid, false);
});

test('validates administrative codes without making them identifiers', () => {
  assert.equal(
    schema(catalogFile({ locations: [location({ administrativeCode: '3001' })] })).valid,
    true,
  );
  assert.equal(
    schema(catalogFile({ locations: [location({ administrativeCode: 'Camagüey' })] })).valid,
    false,
  );
  assert.equal(
    schema(catalogFile({ locations: [location({ administrativeCode: '1' })] })).valid,
    false,
  );
});

test('rejects a missing required property', () => {
  const data = catalogFile();
  delete data.kind;
  const result = schema(data);
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some((error) => error.keyword === 'required' && error.path.endsWith('.kind')),
  );
});

test('rejects an unknown kind and an unknown location type', () => {
  assert.equal(schema(catalogFile({ kind: 'not-a-kind' })).valid, false);
  assert.equal(
    schema(catalogFile({ kind: 'locations', locations: [location({ type: 'castle' })] })).valid,
    false,
  );
});

test('rejects malformed ids', () => {
  const result = schema(catalogFile({ locations: [location({ id: 'Bad_ID' })] }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === 'pattern'));
});

test('rejects a negative or zero footprint dimension', () => {
  for (const width of [-5, 0]) {
    const result = schema(
      catalogFile({ locations: [location({ bounds: { x: 0, y: 0, width, height: 10 } })] }),
    );
    assert.equal(result.valid, false, `width ${width} should be rejected`);
  }
});

test('rejects unknown properties (typo protection)', () => {
  const result = schema(catalogFile({ locations: [location({ stauts: 'draft' })] }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === 'additionalProperties'));
});

test('rejects duplicate tags', () => {
  const result = schema(catalogFile({ locations: [location({ tags: ['a', 'a'] })] }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === 'uniqueItems'));
});

test('applies oneOf to a feature shape (a line needs at least two points)', () => {
  const scene = {
    id: 'scene-one',
    worldId: 'world-one',
    name: 'Scene',
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    cells: { origin: { x: 0, y: 0 }, size: { width: 4, height: 4 } },
    layers: [
      {
        id: 'layer-one',
        kind: 'walkable',
        z: 0,
        features: [{ id: 'f-one', kind: 'line', shape: [{ x: 1, y: 1 }] }],
      },
    ],
    contentVersion: '1.0.0',
    status: 'draft',
    dataProvenance: 'synthetic',
    assets: [],
  };
  const result = schema(catalogFile({ kind: 'scenes', locations: [], scenes: [scene] }));
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.keyword === 'oneOf'));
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
