import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CLIENT_SCENE_FORMAT,
  DEFAULT_OUT,
  SOURCE_PATH,
  buildClientSceneBundle,
  renderSceneJson,
} from '../src/scene-export.mjs';
import { validateAssetRegistry, blockingAssetFindings } from '../src/assets.mjs';
import { buildCoverage } from '../src/coverage-report.mjs';
import {
  FIRST_NEIGHBORHOOD,
  blockingFindings,
  parseSceneConfig,
  validateSceneConfig,
} from '../../../packages/domain/dist/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
const TERRITORY_PATH = path.join(REPO_ROOT, 'apps/web/src/territory/data/cuba-territories.json');

async function loadInputs() {
  const [source, territoryCatalog] = await Promise.all([
    readFile(SOURCE_PATH, 'utf8').then(JSON.parse),
    readFile(TERRITORY_PATH, 'utf8').then(JSON.parse),
  ]);
  return { source, territoryCatalog };
}

async function bundle() {
  const { source, territoryCatalog } = await loadInputs();
  return buildClientSceneBundle(source, {
    parseSceneConfig,
    validateSceneConfig,
    blockingFindings,
    FIRST_NEIGHBORHOOD,
    territoryCatalog,
  });
}

test('exporta un paquete válido y determinista', async () => {
  const first = await bundle();
  const second = await bundle();
  assert.equal(first.format, CLIENT_SCENE_FORMAT);
  assert.equal(first.contentHash, second.contentHash, 'el hash no cambia sin cambios reales');
  assert.equal(first.scenes.length, 4);
  assert.deepEqual(first.templateIds, ['coastal-base', 'interior-base', 'urban-base']);
});

test('el archivo del cliente no tiene deriva', async () => {
  const generated = renderSceneJson(await bundle());
  const committed = await readFile(DEFAULT_OUT, 'utf8');
  assert.equal(committed, generated, 'ejecuta node tools/world-content/src/scene-export.mjs');
});

test('el piloto coincide con el dominio por id, no por orden', async () => {
  const pilot = (await bundle()).scenes.find((scene) => scene.sceneId === FIRST_NEIGHBORHOOD.id);
  assert.ok(pilot);
  for (const obstacle of FIRST_NEIGHBORHOOD.obstacles) {
    assert.ok(
      pilot.buildings.some((building) => building.id === obstacle.visualId),
      `falta el edificio ${obstacle.visualId}`,
    );
  }
});

test('rechaza una escena sintética asignada a un territorio real', async () => {
  const { source, territoryCatalog } = await loadInputs();
  const tampered = structuredClone(source);
  const coastal = tampered.scenes.find((scene) => scene.sceneId === 'costa-sintetica');
  coastal.territoryId = 'cu-camaguey';
  await assert.rejects(
    () =>
      buildClientSceneBundle(tampered, {
        parseSceneConfig,
        validateSceneConfig,
        blockingFindings,
        FIRST_NEIGHBORHOOD,
        territoryCatalog,
      }),
    /sintética/,
  );
});

test('rechaza configuraciones incompletas antes del validador', async () => {
  const { source, territoryCatalog } = await loadInputs();
  const tampered = structuredClone(source);
  delete tampered.scenes[0].buildings;
  await assert.rejects(
    () =>
      buildClientSceneBundle(tampered, {
        parseSceneConfig,
        validateSceneConfig,
        blockingFindings,
        FIRST_NEIGHBORHOOD,
        territoryCatalog,
      }),
    /buildings/,
  );
});

test('el registro de activos exige procedencia y licencia', async () => {
  const registry = JSON.parse(
    await readFile(
      path.join(REPO_ROOT, 'tools/world-content/content/assets/registry.json'),
      'utf8',
    ),
  );
  assert.deepEqual(blockingAssetFindings(validateAssetRegistry(registry)), []);
  assert.ok(registry.assets.every((asset) => asset.status === 'draft'));
  assert.deepEqual(
    blockingAssetFindings(validateAssetRegistry({ assets: [{ assetId: 'x' }] })).length > 0,
    true,
  );
});

test('la cobertura no inventa contenido ni escenas verificadas', async () => {
  const { territoryCatalog } = await loadInputs();
  const coverage = buildCoverage(territoryCatalog, await bundle());
  assert.equal(coverage.counts.registered, 184);
  assert.equal(coverage.counts.selectableAsOrigin, 16);
  assert.equal(coverage.counts.inDevelopment, 1);
  assert.equal(coverage.counts.published, 0);
  assert.equal(coverage.counts.verified, 0);
});
