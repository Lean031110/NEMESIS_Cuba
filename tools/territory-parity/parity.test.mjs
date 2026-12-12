import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  CANONICAL_PATH,
  CONSUMER_PATH,
  validateCatalog,
  validateSceneLinks,
  checkLinks,
} from './check.mjs';
import { buildText } from '../world-content/src/territory-consumer-gen.mjs';

const canonical = JSON.parse(await readFile(CANONICAL_PATH, 'utf8'));
const expected = await buildText();
const verify = (actual) => validateCatalog(canonical, expected, actual);

test('catálogo publicado y enlaces reales válidos', async () => {
  assert.equal(verify(await readFile(CONSUMER_PATH, 'utf8')).catalogOk, true);
  assert.deepEqual((await validateSceneLinks()).errors, []);
});
for (const [field, value] of Object.entries({
  name: 'Cambio',
  parentId: 'cu-matanzas',
  status: 'published',
  administrativeCode: '99',
  type: 'municipality',
})) {
  test('rechaza deriva en ' + field, async () => {
    const modified = structuredClone(canonical);
    modified.territories[1][field] = value;
    assert.equal(verify(await buildText(modified)).catalogOk, false);
  });
}
test('rechaza contenido generado adicional', () =>
  assert.equal(verify(expected + '// extra').catalogOk, false));
for (const field of ['missing', 'extra'])
  test('diagnostica ' + field, async () => {
    const modified = structuredClone(canonical);
    const id = field === 'missing' ? modified.territories.pop().id : 'cu-extra';
    if (field === 'extra') modified.territories.push({ ...modified.territories.at(-1), id });
    const result = verify(await buildText(modified));
    assert.equal(result.catalogOk, false);
    assert.deepEqual(result.legacy[field], [id]);
  });

const link = { territoryId: 'cu-la-habana', sceneId: 'barrio', environmentProfile: 'INLAND' };
const scenes = { scenes: [link] };
for (const [reason, links, other] of [
  ['escena inexistente', [{ ...link, sceneId: 'otra' }]],
  ['territorio inexistente', [{ ...link, territoryId: 'fantasma' }]],
  ['escena canónica usa', [{ ...link, territoryId: 'cu-matanzas' }]],
  ['no aparece', []],
  ['duplicado', [link, link]],
  ['environmentProfile', [{ ...link, environmentProfile: 'COASTAL' }]],
  ['difieren', [link], []],
])
  test(reason, () =>
    assert.match(
      checkLinks(canonical, scenes, [links, other ?? links]).errors.join(';'),
      new RegExp(reason),
    ),
  );
