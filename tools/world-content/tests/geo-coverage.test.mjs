import assert from 'node:assert/strict';
import test from 'node:test';

import {
  COVERAGE_STATES,
  buildCoverageMatrix,
  loadCoverageInputs,
  renderCoverageMarkdown,
} from '../src/geo/index.mjs';

test('la matriz cubre los 16 territorios de primer nivel y los 168 municipios', async () => {
  const { catalog, registry } = await loadCoverageInputs();
  const matrix = buildCoverageMatrix(catalog, registry);
  assert.equal(matrix.counts.firstLevel, 16);
  assert.equal(matrix.counts.provinces, 15);
  assert.equal(matrix.counts.municipalities, 168);
  assert.equal(matrix.provinces.length, 16);
  const special = matrix.provinces.find((province) => province.type === 'special-municipality');
  assert.equal(special.municipalityCount, 1);
  assert.equal(
    matrix.provinces.reduce((sum, province) => sum + province.municipalityCount, 0),
    168,
  );
});

test('los identificadores son únicos y la jerarquía no tiene ciclos', async () => {
  const { catalog } = await loadCoverageInputs();
  const byId = new Map(catalog.territories.map((territory) => [territory.id, territory]));
  assert.equal(byId.size, catalog.territories.length);
  const firstLevel = new Set(
    catalog.territories
      .filter(
        (territory) => territory.type === 'province' || territory.type === 'special-municipality',
      )
      .map((territory) => territory.id),
  );
  for (const municipality of catalog.territories.filter(
    (territory) => territory.type === 'municipality',
  )) {
    assert.ok(firstLevel.has(municipality.parentId), municipality.id);
  }
  for (const territory of catalog.territories) {
    const seen = new Set([territory.id]);
    let cursor = territory;
    while (cursor.parentId) {
      assert.equal(seen.has(cursor.parentId), false, `ciclo en ${territory.id}`);
      seen.add(cursor.parentId);
      cursor = byId.get(cursor.parentId);
      assert.ok(cursor, `padre inexistente en ${territory.id}`);
    }
  }
});

test('un paquete sintético alcanza seis estados y el resto sigue en referencia', async () => {
  const { catalog, registry } = await loadCoverageInputs();
  assert.equal(buildCoverageMatrix(catalog, registry).counts.withScenes, 0);
  registry.packages.push({
    bundleId: 'synthetic-coverage',
    municipalityId: 'cu-camaguey-camaguey',
    states: COVERAGE_STATES.slice(0, 6),
    availability: { streets: true, buildings: true, scenesPrepared: true },
  });
  const matrix = buildCoverageMatrix(catalog, registry);
  const pilot = matrix.municipalities.find((row) => row.id === 'cu-camaguey-camaguey');
  assert.ok(pilot);
  assert.equal(pilot.achieved, 'scene-generated');
  assert.deepEqual(pilot.states, [
    'reference-only',
    'source-discovered',
    'geometry-imported',
    'geometry-validated',
    'navigation-ready',
    'scene-generated',
  ]);
  assert.equal(pilot.availability.streets, true);
  assert.equal(pilot.availability.buildings, true);
  assert.equal(pilot.availability.scenesPrepared, true);
  assert.equal(pilot.availability.administrativeBoundary, false);
  assert.equal(pilot.availability.popularCouncils, false);
  assert.equal(pilot.availability.scenesVerified, false);
  assert.equal(pilot.sourceDiscovery, 'investigated');

  const untouched = matrix.municipalities.filter((row) => row.id !== pilot.id);
  assert.equal(untouched.length, 167);
  for (const row of untouched) {
    assert.equal(row.achieved, 'reference-only', row.id);
    assert.equal(row.sourceDiscovery, 'not-investigated', row.id);
    assert.deepEqual(row.packages, []);
  }
});

test('los estados se ordenan de referencia a verificado', () => {
  assert.deepEqual(COVERAGE_STATES, [
    'reference-only',
    'source-discovered',
    'geometry-imported',
    'geometry-validated',
    'navigation-ready',
    'scene-generated',
    'playable',
    'verified',
  ]);
});

test('el documento de cobertura lista los 168 municipios y no infla el estado', async () => {
  const { catalog, registry } = await loadCoverageInputs();
  const matrix = buildCoverageMatrix(catalog, registry);
  const markdown = renderCoverageMarkdown(matrix);
  const rows = markdown
    .split('\n')
    .filter((line) => line.startsWith('| ') && line.includes('`reference-only`'));
  assert.ok(rows.length >= 167);
  assert.match(markdown, /Camagüey/);
  assert.match(markdown, /reference-only/);
  assert.match(markdown, /not-investigated/);
  assert.match(markdown, /scene-generated/);
});
