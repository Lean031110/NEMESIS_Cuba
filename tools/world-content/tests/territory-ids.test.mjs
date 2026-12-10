import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { CATALOG_PATH, OUT_PATH, renderIdsModule } from '../src/territory-ids-gen.mjs';

test('territory ids generator matches the committed file (no drift)', async () => {
  const catalog = JSON.parse(await readFile(CATALOG_PATH, 'utf8'));
  const generated = renderIdsModule(catalog);
  const committed = await readFile(OUT_PATH, 'utf8');
  assert.equal(
    committed,
    generated,
    'packages/domain/src/territory-catalog.generated.ts is stale. Run: node tools/world-content/src/territory-ids-gen.mjs',
  );
});

test('territory ids generator is deterministic', async () => {
  const catalog = JSON.parse(await readFile(CATALOG_PATH, 'utf8'));
  assert.equal(renderIdsModule(catalog), renderIdsModule(catalog));
});
