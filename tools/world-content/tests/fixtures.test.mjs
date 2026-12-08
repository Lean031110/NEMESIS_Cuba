import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fixturePath, findingCodes, loadValidated } from './helpers.mjs';

const index = JSON.parse(await readFile(new URL('../fixtures/index.json', import.meta.url), 'utf8'));

test('fixture index covers every required failure category', () => {
  assert.ok(index.fixtures.length >= 18);
  const names = index.fixtures.map((f) => f.name);
  for (const required of [
    'duplicate-location-id',
    'missing-parent',
    'circular-hierarchy',
    'out-of-bounds-coordinates',
    'negative-dimensions',
    'route-missing-target',
    'disconnected-graph',
    'unpaired-portal',
    'missing-asset',
    'malformed-content',
    'cycle-not-allowed',
    'route-to-retired',
  ]) {
    assert.ok(names.includes(required), `missing fixture ${required}`);
  }
});

for (const fixture of index.fixtures) {
  test(`fixture ${fixture.name} produces ${fixture.expect.join(', ') || 'no findings'}`, async () => {
    const { validation } = await loadValidated(fixturePath(fixture.name));
    if (fixture.expect.length === 0) {
      assert.equal(validation.valid, true);
      assert.deepEqual(findingCodes(validation.findings, 'error'), []);
      return;
    }
    const codes = findingCodes(validation.findings, fixture.severity);
    for (const expected of fixture.expect) {
      assert.ok(codes.includes(expected), `expected ${expected}, got ${codes.join(', ')}`);
    }
    if (fixture.severity === 'error') {
      assert.equal(validation.valid, false, 'a blocking fixture must not validate');
    }
  });
}

test('an invalid fixture cannot be exported as valid', async () => {
  const { ensureValid } = await import('../src/pipeline.mjs');
  const { validation } = await loadValidated(fixturePath('missing-parent'));
  assert.throws(() => ensureValid(validation, 'export'), (error) => error.code === 'BLOCKING_ERRORS');
});

test('the baseline fixture is valid and clean', async () => {
  const { validation } = await loadValidated(fixturePath('valid-minimal'));
  assert.equal(validation.valid, true);
  assert.equal(validation.counts.errors, 0);
  assert.equal(validation.counts.warnings, 0);
});
