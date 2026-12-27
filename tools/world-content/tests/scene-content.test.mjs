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
  ARCHETYPE_PREFAB_IDS,
  FIRST_NEIGHBORHOOD,
  AUTHORITATIVE_NEIGHBORHOODS,
  authoritativeNeighborhoodById,
  HOUSING_PREFAB_IDS,
  HOUSING_VISUAL_PROFILES,
  ORIGIN_TERRITORY_IDS,
  PREFAB_BY_ARCHETYPE,
  blockingFindings,
  blockingHousingFindings,
  computeSceneContentHash,
  isContentTerritoryId,
  isOriginTerritoryId,
  parseSceneConfig,
  validateHousingVisualProfiles,
  validateSceneConfig,
  verifyPlayableSceneBundle,
} from '../../../packages/domain/dist/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
const TERRITORY_PATH = path.join(REPO_ROOT, 'apps/web/src/territory/data/cuba-territories.json');
const REGISTRY_PATH = path.join(REPO_ROOT, 'tools/world-content/content/assets/registry.json');

async function loadInputs() {
  const [source, territoryCatalog, assetRegistry] = await Promise.all([
    readFile(SOURCE_PATH, 'utf8').then(JSON.parse),
    readFile(TERRITORY_PATH, 'utf8').then(JSON.parse),
    readFile(REGISTRY_PATH, 'utf8').then(JSON.parse),
  ]);
  return { source, territoryCatalog, assetRegistry };
}

function depsFor({ territoryCatalog, assetRegistry }) {
  return {
    parseSceneConfig,
    validateSceneConfig,
    blockingFindings,
    FIRST_NEIGHBORHOOD,
    AUTHORITATIVE_NEIGHBORHOODS,
    authoritativeNeighborhoodById,
    AUTHORITATIVE_NEIGHBORHOODS,
    authoritativeNeighborhoodById,
    territoryCatalog,
    computeSceneContentHash,
    PREFAB_BY_ARCHETYPE,
    ARCHETYPE_PREFAB_IDS,
    HOUSING_VISUAL_PROFILES,
    HOUSING_PREFAB_IDS,
    validateHousingVisualProfiles,
    blockingHousingFindings,
    assetRegistry,
  };
}

async function bundle(overrides = {}) {
  const inputs = await loadInputs();
  return buildClientSceneBundle(
    overrides.source ?? inputs.source,
    depsFor({ ...inputs, ...overrides }),
  );
}

test('exporta un paquete válido y determinista', async () => {
  const first = await bundle();
  const second = await bundle();
  assert.equal(first.format, CLIENT_SCENE_FORMAT);
  assert.equal(first.contentHash, second.contentHash, 'el hash no cambia sin cambios reales');
  assert.equal(first.scenes.length, 9);
  assert.deepEqual(first.templateIds, ['coastal-base', 'interior-base', 'urban-base']);
});

test('los portales B3 apuntan a escenas presentes y tienen vuelta', async () => {
  const { source } = await loadInputs();
  const byId = new Map(source.scenes.map((scene) => [scene.sceneId, scene]));
  const camaguey = byId.get('barrio-camaguey-sintetico');
  assert.deepEqual((camaguey.portals ?? []).map((portal) => portal.targetSceneId).sort(), [
    'interior-bodega-camaguey',
    'interior-consultorio-camaguey',
  ]);
  for (const scene of source.scenes) {
    for (const portal of scene.portals ?? []) {
      const target = byId.get(portal.targetSceneId);
      assert.ok(target, `${scene.sceneId}/${portal.id}: destino desconocido`);
      assert.ok(
        (target.portals ?? []).some((entry) => entry.targetSceneId === scene.sceneId),
        `${scene.sceneId}/${portal.id}: sin portal de vuelta en ${portal.targetSceneId}`,
      );
    }
  }
  // Un portal sin vuelta bloquea el paquete (lo comprueba el exportador).
  const broken = JSON.parse(JSON.stringify(source));
  const brokenScene = broken.scenes.find((s) => s.sceneId === 'interior-bodega-camaguey');
  brokenScene.portals = [];
  await assert.rejects(bundle({ source: broken }), /no tiene portal de vuelta|portal apunta/);
});

test('la escena piloto de Camaguey es sintetica, draft y sin territorio real asignado', async () => {
  const { source } = await loadInputs();
  const scene = source.scenes.find((entry) => entry.sceneId === 'barrio-camaguey-sintetico');
  assert.ok(scene, 'falta la escena barrio-camaguey-sintetico');
  assert.equal(scene.synthetic, true);
  assert.equal(scene.status, 'draft');
  assert.equal(scene.templateId, 'urban-base');
  assert.equal(scene.environmentProfile, 'INLAND');
  // D/E1: la escena tiene geometria autoritativa registrada en el dominio
  // (CAMAGUEY_NEIGHBORHOOD) con paridad comprobada por el exporter, por lo
  // que puede declarar su territorio real aun siendo sintetica. El enlace
  // territorial la marca synthetic:true y published:false.
  assert.equal(scene.territoryId, 'cu-camaguey-camaguey');
  assert.ok(scene.buildings.length >= 6);
  assert.ok(scene.interactionPoints.length >= 7);
  const parsed = parseSceneConfig(scene);
  assert.equal(parsed.ok, true);
  assert.equal(blockingFindings(validateSceneConfig(parsed.config)).length, 0);
});

test('la escena de Nuevitas es costera, sintetica, draft y enlazada a su municipio', async () => {
  const { source } = await loadInputs();
  const scene = source.scenes.find((entry) => entry.sceneId === 'barrio-nuevitas-sintetico');
  assert.ok(scene, 'falta la escena barrio-nuevitas-sintetico');
  assert.equal(scene.synthetic, true);
  assert.equal(scene.status, 'draft');
  assert.equal(scene.templateId, 'coastal-base');
  assert.equal(scene.environmentProfile, 'COASTAL');
  // EXP-1: geometría autoritativa registrada (NUEVITAS_NEIGHBORHOOD) con
  // paridad comprobada por el exportador; territorio real declarado.
  assert.equal(scene.territoryId, 'cu-camaguey-nuevitas');
  assert.ok(scene.coastal, 'Nuevitas declara rasgos costeros');
  assert.ok(scene.buildings.length >= 6);
  assert.ok(scene.interactionPoints.length >= 7);
  const parsed = parseSceneConfig(scene);
  assert.equal(parsed.ok, true);
  assert.equal(blockingFindings(validateSceneConfig(parsed.config)).length, 0);
});

test('EXP-2 Céspedes es una escena rural sintética, inland y enlazada al municipio 3001', async () => {
  const { source } = await loadInputs();
  const scene = source.scenes.find((entry) => entry.sceneId === 'barrio-cespedes-sintetico');
  assert.ok(scene, 'falta la escena barrio-cespedes-sintetico');
  assert.equal(scene.synthetic, true);
  assert.equal(scene.status, 'draft');
  assert.equal(scene.templateId, 'urban-base');
  assert.equal(scene.environmentProfile, 'INLAND');
  assert.equal(scene.territoryId, 'cu-camaguey-carlos-m-de-cespedes');
  assert.equal(scene.buildings.length, 6);
  assert.equal(scene.interactionPoints.length, 7);
  const parsed = parseSceneConfig(scene);
  assert.equal(parsed.ok, true);
  assert.equal(blockingFindings(validateSceneConfig(parsed.config)).length, 0);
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
  const { source } = await loadInputs();
  const tampered = structuredClone(source);
  const coastal = tampered.scenes.find((scene) => scene.sceneId === 'costa-sintetica');
  coastal.territoryId = 'cu-camaguey';
  await assert.rejects(() => bundle({ source: tampered }), /sintética/);
});

test('rechaza configuraciones incompletas antes del validador', async () => {
  const { source } = await loadInputs();
  const tampered = structuredClone(source);
  delete tampered.scenes[0].buildings;
  await assert.rejects(() => bundle({ source: tampered }), /buildings/);
});

test('el origen sigue limitado a 16 y un municipio nunca es origen', () => {
  assert.equal(ORIGIN_TERRITORY_IDS.length, 16);
  for (const id of ORIGIN_TERRITORY_IDS) assert.equal(isOriginTerritoryId(id), true);
  assert.equal(isOriginTerritoryId('cu-pinar-del-rio-sandino'), false);
  assert.equal(isContentTerritoryId('cu-pinar-del-rio-sandino'), true);
});

test('el contenido puede referenciar un municipio real del catálogo', async () => {
  const { source } = await loadInputs();
  const linked = structuredClone(source);
  const coastal = linked.scenes.find((scene) => scene.sceneId === 'costa-sintetica');
  coastal.territoryId = 'cu-pinar-del-rio-sandino';
  coastal.synthetic = false;
  const built = await bundle({ source: linked });
  assert.equal(
    built.scenes.find((scene) => scene.sceneId === 'costa-sintetica')?.territoryId,
    'cu-pinar-del-rio-sandino',
  );
});

test('rechaza un territorio de contenido desconocido', async () => {
  const { source } = await loadInputs();
  const tampered = structuredClone(source);
  tampered.scenes[0].territoryId = 'cu-territorio-inventado';
  await assert.rejects(() => bundle({ source: tampered }), /INVALID_TERRITORY_ID/);
});

test('verifica el sobre y rechaza una escena modificada con el hash anterior', async () => {
  const built = await bundle();
  assert.equal(verifyPlayableSceneBundle(built).ok, true);
  const tampered = structuredClone(built);
  const point = tampered.scenes[0].interactionPoints[0];
  assert.ok(point);
  point.label = 'Etiqueta manipulada';
  const result = verifyPlayableSceneBundle(tampered);
  assert.equal(result.ok, false);
  assert.ok(result.findings.some((finding) => finding.code === 'CONTENT_HASH_MISMATCH'));
});

test('rechaza un sobre con formato o hash ausente', () => {
  assert.equal(verifyPlayableSceneBundle({ format: 'otro', scenes: [] }).ok, false);
  const built = { format: CLIENT_SCENE_FORMAT, contentVersion: '1.0.0', scenes: [] };
  assert.equal(verifyPlayableSceneBundle(built).ok, false);
});

test('el registro de activos exige procedencia y licencia', async () => {
  const { assetRegistry } = await loadInputs();
  assert.deepEqual(blockingAssetFindings(validateAssetRegistry(assetRegistry)), []);
  assert.ok(assetRegistry.assets.every((asset) => asset.status === 'draft'));
  assert.deepEqual(
    blockingAssetFindings(validateAssetRegistry({ assets: [{ assetId: 'x' }] })).length > 0,
    true,
  );
});

test('todos los arquetipos y perfiles de vivienda resuelven un prefab registrado', async () => {
  const { assetRegistry } = await loadInputs();
  const ids = new Set(assetRegistry.assets.map((asset) => asset.assetId));
  for (const prefabId of ARCHETYPE_PREFAB_IDS) assert.ok(ids.has(prefabId), prefabId);
  for (const tier of Object.keys(HOUSING_VISUAL_PROFILES)) {
    const profile = HOUSING_VISUAL_PROFILES[tier];
    assert.ok(ids.has(profile.visualPrefabId), `${tier} sin prefab registrado`);
  }
  assert.deepEqual(blockingHousingFindings(validateHousingVisualProfiles()), []);
});

test('el paquete no se publica si falta un prefab en el registro', async () => {
  const { assetRegistry } = await loadInputs();
  const tampered = structuredClone(assetRegistry);
  tampered.assets = tampered.assets.filter((asset) => asset.assetId !== 'prefab-bodega');
  await assert.rejects(
    () => bundle({ assetRegistry: tampered }),
    /prefab-bodega no está registrado/,
  );
});

test('la cobertura deriva estados del contenido real', async () => {
  const { territoryCatalog } = await loadInputs();
  const coverage = buildCoverage(territoryCatalog, await bundle(), { updatedAt: '2026-01-02' });
  assert.equal(coverage.counts.registered, 184);
  assert.equal(coverage.counts.selectableAsOrigin, 16);
  // Cuatro escenas sintéticas en desarrollo con geometría autoritativa:
  // piloto de La Habana, Camagüey 3008, Nuevitas 3005 y Céspedes 3001.
  // Ninguna publicada ni verificada.
  assert.equal(coverage.counts.inDevelopment, 4);
  assert.equal(coverage.counts.synthetic, 4);
  assert.equal(coverage.counts.inReview, 1);
  assert.equal(coverage.counts.published, 0);
  assert.equal(coverage.counts.verified, 0);
  assert.equal(coverage.updatedAt, '2026-01-02');
});
