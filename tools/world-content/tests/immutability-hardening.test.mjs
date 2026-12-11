import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_DIR, loadValidated } from './helpers.mjs';
import { createWorldService, isValidatedCatalog, deepFreeze } from '../src/contracts.mjs';
import { VALIDATED_CATALOG, VALIDATED_INSTANCES } from '../src/pipeline.mjs';
import { contentHash } from '../src/catalog.mjs';

const validated = await loadValidated(CATALOG_DIR);
const service = createWorldService(validated);

test('a manually branded object cannot pose as a validated catalog', () => {
  const forged = {
    [VALIDATED_CATALOG]: true,
    validation: { valid: true },
    bundle: validated.bundle,
    graph: validated.graph,
    hash: validated.hash,
    schemaVersion: validated.schemaVersion,
    catalogRole: validated.catalogRole,
  };
  assert.equal(VALIDATED_INSTANCES.has(forged), false, 'not registered in the module-private set');
  assert.equal(isValidatedCatalog(forged), false);
  assert.throws(
    () => createWorldService(forged),
    (error) => error.code === 'UNVALIDATED_CATALOG',
  );
});

test('the validation brand cannot be forged by setting a public property', () => {
  const forged = { validation: { valid: true } };
  forged[Symbol.for('nemesis.world-content.validated-catalog/1')] = true;
  assert.equal(isValidatedCatalog(forged), false);
});

test('deepFreeze blocks Map mutators', () => {
  const map = new Map([['a', { n: 1 }]]);
  const frozen = deepFreeze(map);
  assert.equal(Object.isFrozen(frozen), true);
  assert.throws(() => frozen.set('b', 2), /cannot mutate a frozen Map/);
  assert.throws(() => frozen.delete('a'), /cannot mutate a frozen Map/);
  assert.throws(() => frozen.clear(), /cannot mutate a frozen Map/);
  assert.equal(frozen.size, 1);
  assert.equal(frozen.get('a').n, 1);
});

test('deepFreeze blocks Set mutators', () => {
  const set = new Set([1, 2, 3]);
  const frozen = deepFreeze(set);
  assert.equal(Object.isFrozen(frozen), true);
  assert.throws(() => frozen.add(4), /cannot mutate a frozen Set/);
  assert.throws(() => frozen.delete(1), /cannot mutate a frozen Set/);
  assert.throws(() => frozen.clear(), /cannot mutate a frozen Set/);
  assert.equal(frozen.size, 3);
});

test('deepFreeze freezes nested Map/Set values', () => {
  const map = new Map([['a', new Set([1, 2])]]);
  const frozen = deepFreeze(map);
  const inner = frozen.get('a');
  assert.throws(() => inner.add(3), /cannot mutate a frozen Set/);
});

test('two consecutive getter calls return coherent but independent results', () => {
  const a = service.getLocation('demo-casa-familia');
  const b = service.getLocation('demo-casa-familia');
  assert.deepEqual(a, b);
  a.name = 'mutated';
  a.tags.push('x');
  const c = service.getLocation('demo-casa-familia');
  assert.notEqual(c.name, 'mutated');
  assert.ok(!c.tags.includes('x'));
});

test('exported bundles do not share mutable references with the service', async () => {
  const before = contentHash(validated.bundle);
  const exported = (await import('../src/catalog.mjs')).exportBundle(validated.bundle);
  exported.locations[0].name = 'mutated-export';
  exported.locations[0].tags.push('mutated');
  assert.notEqual(service.getLocation(validated.bundle.locations[0].id).name, 'mutated-export');
  assert.equal(contentHash(validated.bundle), before);
});
