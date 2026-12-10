import test from 'node:test';
import assert from 'node:assert/strict';
import { REFERENCE_CATALOG, REFERENCE_DIR, findingCodes, loadValidated } from './helpers.mjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  buildReferenceCatalog,
  referenceCounts,
  renderReference,
} from '../reference/cuba-administrative/build-reference.mjs';
import { EXPECTED, TERRITORIES } from '../reference/cuba-administrative/source.mjs';
import { contentHash, exportBundle } from '../src/catalog.mjs';
import { loadValidatedCatalog } from '../src/pipeline.mjs';

const validated = await loadValidated(REFERENCE_CATALOG);
const byType = (type) => validated.bundle.locations.filter((location) => location.type === type);

test('the reference pack is valid, and it is a reference — not a playable catalog', () => {
  assert.equal(validated.validation.valid, true);
  assert.equal(validated.validation.counts.errors, 0);
  assert.equal(validated.catalogRole, 'reference');
  assert.equal(validated.bundle.dataProvenance, 'official-reference');
  assert.equal(validated.bundle.wasteland, undefined);
  assert.deepEqual(findingCodes(validated.validation.findings, 'error'), []);
});

test('exactly 15 provinces', () => {
  assert.equal(byType('province').length, EXPECTED.provinces);
  assert.equal(byType('province').length, 15);
});

test('exactly one special municipality', () => {
  const special = byType('special-municipality');
  assert.equal(special.length, 1);
  assert.equal(special[0].name, 'Isla de la Juventud');
});

test('exactly 168 municipalities counting the special territory correctly', () => {
  const regularMunicipalities = byType('municipality').length;
  const specialMunicipalities = byType('special-municipality').length;
  assert.equal(regularMunicipalities, 167);
  assert.equal(regularMunicipalities + specialMunicipalities, EXPECTED.municipalities);
  assert.equal(regularMunicipalities + specialMunicipalities, 168);
});

test('Isla de la Juventud is never classified as a province', () => {
  const provinceNames = byType('province').map((province) => province.name);
  assert.ok(!provinceNames.includes('Isla de la Juventud'));

  const special = byType('special-municipality')[0];
  assert.equal(special.parentId, 'cu');
  const parent = validated.bundle.locations.find((location) => location.id === special.parentId);
  assert.equal(parent.type, 'country');
});

test('no municipality is assigned to two provinces', () => {
  const municipalities = [...byType('municipality'), ...byType('special-municipality')];
  const seen = new Set();
  for (const municipality of municipalities) {
    assert.ok(!seen.has(municipality.id), `${municipality.id} appears twice`);
    seen.add(municipality.id);
    assert.equal(typeof municipality.parentId, 'string', `${municipality.id} has a single parent`);
  }
  assert.equal(seen.size, 168);

  // Every parent is either a province or the country (special municipality).
  const parents = new Map(validated.bundle.locations.map((location) => [location.id, location]));
  for (const municipality of municipalities) {
    const parent = parents.get(municipality.parentId);
    assert.ok(parent, `${municipality.id} parent exists`);
    assert.ok(
      ['province', 'country'].includes(parent.type),
      `${municipality.id} parent type is ${parent.type}`,
    );
  }
});

test('every territorial parent exists and every province answers to the country', () => {
  const ids = new Set(validated.bundle.locations.map((location) => location.id));
  for (const location of validated.bundle.locations) {
    if (location.parentId === null) {
      assert.equal(location.type, 'country');
      continue;
    }
    assert.ok(ids.has(location.parentId), `${location.id} parent ${location.parentId} exists`);
  }
  for (const province of byType('province')) {
    assert.equal(province.parentId, 'cu');
  }
});

test('the per-province municipality counts match the ONEI table', () => {
  const expected = new Map(
    TERRITORIES.map((territory) => [territory.name, territory.municipalities.length]),
  );
  const actual = new Map();
  for (const municipality of byType('municipality')) {
    const parent = validated.bundle.locations.find(
      (location) => location.id === municipality.parentId,
    );
    actual.set(parent.name, (actual.get(parent.name) ?? 0) + 1);
  }
  assert.deepEqual(
    Object.fromEntries([...actual].sort()),
    Object.fromEntries([...expected].sort()),
  );
});

test('administrative codes are unique and match the ONEI numbering', () => {
  const codes = validated.bundle.locations
    .map((location) => location.administrativeCode)
    .filter(Boolean);
  assert.equal(new Set(codes).size, codes.length, 'no duplicate administrative code');
  assert.equal(codes.length, 183, 'every unit except the country carries a numeric code');

  const camaguey = validated.bundle.locations.find((location) => location.id === 'cu-camaguey');
  assert.equal(camaguey.administrativeCode, '30');
  const santaCruz = validated.bundle.locations.find(
    (location) => location.name === 'Santa Cruz del Sur',
  );
  assert.equal(santaCruz.administrativeCode, '3013');
  const special = byType('special-municipality')[0];
  assert.equal(special.administrativeCode, '4001');
  assert.equal(special.metadata.territoryCode, '40');
});

test('ids are unique and independent from the administrative code', () => {
  const ids = validated.bundle.locations.map((location) => location.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  // Same name in two provinces stays two distinct ids.
  const sanLuis = validated.bundle.locations.filter((location) => location.name === 'San Luis');
  assert.equal(sanLuis.length, 2);
  assert.notEqual(sanLuis[0].id, sanLuis[1].id);
});

test('official names keep Spanish accents and characters', () => {
  const names = new Set(validated.bundle.locations.map((location) => location.name));
  for (const expected of [
    'Camagüey',
    'Ciego de Ávila',
    'Sancti Spíritus',
    'Güines',
    'Alquízar',
    'Güira de Melena',
    'Ciénaga de Zapata',
    'Jagüey Grande',
    'Bartolomé Masó',
    'Songo–La Maya',
    'Mayarí',
    'Niceto Pérez',
    'Quemado de Güines',
    'Cabaiguán',
    'Pinar del Río',
  ]) {
    assert.ok(names.has(expected), `missing official name with its accents: ${expected}`);
  }
  for (const asciiOnly of ['Camaguey', 'Ciego de Avila', 'Sancti Spiritus', 'Guines', 'Alquizar']) {
    assert.ok(
      !names.has(asciiOnly),
      `ASCII-only spelling must not be used as the official name: ${asciiOnly}`,
    );
  }
});

test('the pack contains no geometry, no scenes and no routes', () => {
  assert.equal(validated.bundle.scenes.length, 0);
  assert.equal(validated.bundle.connections.length, 0);
  assert.equal(validated.bundle.worlds.length, 0);
  for (const location of validated.bundle.locations) {
    assert.equal(location.worldId, null, `${location.id} has no world`);
    assert.equal(location.position, null, `${location.id} has no position`);
    assert.equal(location.bounds, null, `${location.id} has no bounds`);
    assert.equal(location.sceneId, null, `${location.id} is not placed in a scene`);
    assert.equal(location.metadata.geometry, 'none');
  }
});

test('no territorial unit is marked as playable', () => {
  for (const location of validated.bundle.locations) {
    assert.equal(location.metadata.playable, false);
  }
});

test('every record cites its source and its confidence', () => {
  const sourceIds = new Set(validated.bundle.sources.map((source) => source.id));
  for (const location of validated.bundle.locations) {
    assert.ok(sourceIds.has(location.metadata.sourceId), `${location.id} cites an existing source`);
    assert.match(location.metadata.sourceAccessDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(location.metadata.confidence.length > 0);
  }
  const dpa = validated.bundle.sources.find((source) => source.id === 'src-onei-dpa');
  assert.equal(dpa.url, 'https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF');
  assert.equal(dpa.accessDate, '2026-12-08');
});

test('the pack is regenerable and byte-identical', async () => {
  const committed = await readFile(REFERENCE_CATALOG, 'utf8');
  assert.equal(committed, await renderReference());
  assert.deepEqual(referenceCounts().provinces, 15);
  assert.equal(referenceCounts().municipalities, 167);
});

test('hash and export/import are deterministic for the reference pack', async () => {
  const first = contentHash(validated.bundle);
  const second = contentHash(buildReferenceCatalog());
  assert.equal(first, second);

  const exported = exportBundle(validated.bundle);
  const reValidated = await loadValidatedCatalog(REFERENCE_CATALOG);
  assert.equal(reValidated.hash, first);
  assert.equal(exported.catalogRole, 'reference');

  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const dir = await mkdtemp(path.join(tmpdir(), 'nemesis-ref-'));
  try {
    const file = path.join(dir, 'reference.bundle.json');
    await writeFile(file, JSON.stringify(exported), 'utf8');
    const reimported = await loadValidatedCatalog(file);
    assert.equal(reimported.hash, first);
    assert.equal(reimported.catalogRole, 'reference');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the reference pack path lives under docs-ready reference/', () => {
  assert.ok(REFERENCE_DIR.endsWith(path.join('reference', 'cuba-administrative')));
});
