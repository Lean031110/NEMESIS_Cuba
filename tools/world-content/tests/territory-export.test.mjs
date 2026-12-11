import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  CLIENT_TERRITORY_FORMAT,
  DEFAULT_OUT,
  EXPECTED_COUNTS,
  REFERENCE_PATH,
  buildTerritoryPayload,
  renderTerritoryJson,
} from '../src/territory-export.mjs';
import { loadValidatedCatalog } from '../src/index.mjs';

let cached = null;
async function payload() {
  if (cached === null) {
    const validated = await loadValidatedCatalog(REFERENCE_PATH);
    cached = buildTerritoryPayload(validated);
  }
  return cached;
}

test('client payload keeps the 184 administrative records', async () => {
  const entry = await payload();
  assert.equal(entry.format, CLIENT_TERRITORY_FORMAT);
  assert.equal(entry.catalogRole, 'reference');
  assert.deepEqual(entry.counts, EXPECTED_COUNTS);
  assert.equal(entry.territories.length, 184);
  assert.match(entry.contentHash, /^[0-9a-f]{64}$/);
});

test('client payload has one country, 15 provinces and the special municipality', async () => {
  const entry = await payload();
  const count = (type) => entry.territories.filter((row) => row.type === type).length;
  assert.equal(count('country'), 1);
  assert.equal(count('province'), 15);
  assert.equal(count('special-municipality'), 1);
  assert.equal(count('municipality'), 167);
  const special = entry.territories.find((row) => row.id === 'cu-isla-de-la-juventud');
  assert.equal(special.parentId, 'cu');
  assert.notEqual(special.type, 'province');
});

test('client payload has unique ids and codes and valid parents', async () => {
  const entry = await payload();
  const ids = new Set();
  const codes = new Set();
  const byId = new Map(entry.territories.map((row) => [row.id, row]));
  for (const row of entry.territories) {
    assert.equal(ids.has(row.id), false, `duplicate id ${row.id}`);
    ids.add(row.id);
    if (row.administrativeCode !== null) {
      assert.equal(
        codes.has(row.administrativeCode),
        false,
        `duplicate code ${row.administrativeCode}`,
      );
      codes.add(row.administrativeCode);
    }
    if (row.parentId !== null) {
      assert.ok(byId.has(row.parentId), `missing parent ${row.parentId} for ${row.id}`);
      assert.equal(row.parentId, byId.get(row.parentId).id);
    }
  }
  assert.equal(ids.size, 184);
  assert.equal(codes.size, 183);
});

test('client payload carries no geometry or playable flags', async () => {
  const entry = await payload();
  for (const row of entry.territories) {
    for (const forbidden of ['position', 'bounds', 'sceneId', 'geometry', 'playable', 'worldId']) {
      assert.equal(forbidden in row, false, `${row.id} must not expose ${forbidden}`);
    }
  }
  assert.match(entry.notice, /No contiene geometría/);
});

test('client payload is deterministic and matches the committed file', async () => {
  const first = await payload();
  const second = await payload();
  assert.equal(renderTerritoryJson(first), renderTerritoryJson(second));
  const committed = await readFile(DEFAULT_OUT, 'utf8');
  assert.equal(
    committed,
    renderTerritoryJson(first),
    'apps/web/src/territory/data/cuba-territories.json is stale: run node tools/world-content/src/territory-export.mjs',
  );
});
