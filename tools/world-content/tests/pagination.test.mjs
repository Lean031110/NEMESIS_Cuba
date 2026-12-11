import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_DIR, loadValidated } from './helpers.mjs';
import { createWorldService } from '../src/contracts.mjs';

const validated = await loadValidated(CATALOG_DIR);
const service = createWorldService(validated);

test('listLocations without pagination returns a plain array (backwards compatible)', () => {
  const result = service.listLocations({});
  assert.ok(Array.isArray(result));
});

test('cursor pagination does not repeat or skip records', () => {
  const first = service.listLocations({ limit: 5 });
  assert.equal(first.items.length, 5);
  assert.equal(typeof first.nextCursor, 'string');
  const second = service.listLocations({ limit: 5, cursor: first.nextCursor });
  assert.equal(second.items.length, 5);
  const firstIds = new Set(first.items.map((e) => e.id));
  for (const entry of second.items) assert.ok(!firstIds.has(entry.id), 'no overlap between pages');
});

test('cursor pagination reaches the end', () => {
  const total = service.listLocations({}).length;
  let cursor = null;
  let collected = 0;
  let guard = 0;
  do {
    const page = service.listLocations({ limit: 7, cursor: cursor ?? undefined });
    collected += page.items.length;
    cursor = page.nextCursor;
    guard += 1;
  } while (cursor && guard < 1000);
  assert.equal(collected, total);
});

test('an invalid cursor is rejected', () => {
  assert.throws(
    () => service.listLocations({ cursor: 'does-not-exist' }),
    (e) => e.code === 'INVALID_CURSOR',
  );
});

test('filters remain consistent across pages', () => {
  const buildings = service.listLocations({ type: 'building' });
  const paged = [];
  let cursor = null;
  do {
    const page = service.listLocations({ type: 'building', limit: 3, cursor: cursor ?? undefined });
    paged.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  assert.equal(paged.length, buildings.length);
  assert.deepEqual(
    paged.map((e) => e.id),
    buildings.map((e) => e.id),
  );
});
