import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { CASES, CASE_NAMES, buildCase } from '../fixtures/cases.mjs';
import { buildIndex, renderCase } from '../fixtures/generate-fixtures.mjs';
import { validateCase, findingCodes, FIXTURES_DIR } from './helpers.mjs';

const index = JSON.parse(await readFile(path.join(FIXTURES_DIR, 'index.json'), 'utf8'));

test('fixture index is regenerable and matches the cases', () => {
  assert.deepEqual(buildIndex(), index);
  assert.equal(index.count, CASES.length);
  assert.equal(new Set(CASE_NAMES).size, CASE_NAMES.length, 'case names are unique');
});

test('the fixture index still covers every required failure category', () => {
  const names = new Set(CASE_NAMES);
  for (const required of [
    'duplicate-location-id',
    'missing-parent',
    'circular-hierarchy',
    'invalid-parent-type',
    'out-of-bounds-coordinates',
    'negative-dimensions',
    'route-missing-target',
    'disconnected-graph',
    'unpaired-portal',
    'missing-asset',
    'malformed-content',
    'cycle-not-allowed',
    'route-to-retired',
    'duplicate-connection-id',
    'portal-missing-pair',
    'rejected-asset',
    'special-municipality-as-province',
    'special-municipality-contains-municipality',
    'duplicate-administrative-code',
    'two-way-street-is-not-a-cycle',
    'closed-route-disconnects',
    'planned-route-is-pending',
    'legacy-schema-version',
  ]) {
    assert.ok(names.has(required), `missing fixture case ${required}`);
  }
});

for (const entry of CASES) {
  test(`fixture ${entry.name}: ${entry.description}`, async () => {
    const built = buildCase(entry.name);
    const committed = await readFile(
      path.join(FIXTURES_DIR, 'cases', `${entry.name}.json`),
      'utf8',
    );
    assert.equal(
      committed,
      await renderCase(entry.name),
      'committed fixture must equal the generated one',
    );

    const validated = await validateCase(entry.name);
    const codes = findingCodes(validated.validation.findings, entry.severity);
    for (const expected of entry.expect) {
      assert.ok(
        codes.includes(expected),
        `expected ${expected}, got ${codes.join(', ') || '(none)'}`,
      );
    }
    if (entry.expect.length === 0 && entry.severity === 'error') {
      assert.equal(validated.validation.valid, true, `unexpected blocking error in ${entry.name}`);
      assert.deepEqual(findingCodes(validated.validation.findings, 'error'), []);
    }
    if (entry.expect.length > 0 && entry.severity === 'error') {
      assert.equal(validated.validation.valid, false, `${entry.name} must not validate`);
    }
    // The bundle object is never mutated by validation.
    assert.deepEqual(buildCase(entry.name), built);
  });
}

test('every fixture is a self-contained single-file bundle', async () => {
  const raw = JSON.parse(
    await readFile(path.join(FIXTURES_DIR, 'cases', 'valid-minimal.json'), 'utf8'),
  );
  assert.equal(raw.bundleFormat, 'nemesis.world-bundle/2');
  assert.equal(raw.schemaVersion, 2);
  assert.equal(raw.catalogRole, 'playable');
  assert.equal(raw.id, 'fixtures-base');
});

test('the generator refuses to write when fixtures are stale', async () => {
  const { status, stdout, stderr } = await runGenerator(['--check']);
  assert.equal(status, 0, stderr || stdout);
  assert.match(stdout, /up to date/);
});

async function runGenerator(argv) {
  const { spawnSync } = await import('node:child_process');
  const result = spawnSync(
    process.execPath,
    [path.join(FIXTURES_DIR, 'generate-fixtures.mjs'), ...argv],
    {
      encoding: 'utf8',
    },
  );
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}
