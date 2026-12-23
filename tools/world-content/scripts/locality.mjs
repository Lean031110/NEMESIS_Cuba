// Offline authoring only. No publication or registration in the game.
import { readFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildGeoBundle,
  validateGeoBundleObject,
  buildSceneSet,
  verifyPortalContinuity,
} from '../src/geo/index.mjs';

const [command, file, output] = process.argv.slice(2);
function write(path, object) {
  writeFileSync(path, JSON.stringify(object) + '\n', { flag: 'wx' });
}
async function main() {
  if (command === 'template' && file && !output) {
    const { gridFeatures, ORIGIN, source, buildingFeature } =
      await import('../tests/geo-helpers.mjs');
    write(file, {
      bundleId: 'test-locality',
      name: 'TEST_ONLY · módulo sintético',
      contentVersion: '1.0.0',
      origin: ORIGIN,
      sources: [source()],
      features: [
        ...gridFeatures(),
        buildingFeature({
          id: 'test-house',
          ring: [
            [15, 15],
            [35, 15],
            [35, 35],
            [15, 35],
            [15, 15],
          ],
        }),
      ],
      limitations: ['No representa una localidad real'],
    });
    return;
  }
  if (!file || !['check', 'pack'].includes(command) || !!output !== (command === 'pack'))
    throw Error('template INPUT | check INPUT | pack INPUT NEW_DIRECTORY');
  if (statSync(file).size > 32 * 1024 * 1024)
    throw Error('Dividir entrada en módulos de 32 MiB o menos');
  const input = JSON.parse(readFileSync(file, 'utf8'));
  const bundle = buildGeoBundle(input);
  const synthetic = bundle.sources.every((s) => s.kind === 'synthetic');
  const { graph, findings } = validateGeoBundleObject(bundle, { productionMode: !synthetic });
  for (const issue of findings) console.error(issue.path, issue.code, issue.message);
  if (!synthetic) {
    const catalog = JSON.parse(
      readFileSync(
        new URL('../../../apps/web/src/territory/data/cuba-territories.json', import.meta.url),
      ),
    );
    if (
      !catalog.territories.some(
        (t) =>
          t.id === bundle.territoryId && ['municipality', 'special-municipality'].includes(t.type),
      )
    )
      throw Error('territoryId municipal desconocido: ' + bundle.territoryId);
  }
  const stats = graph.stats();
  if (!stats.pedestrianEdges || stats.components !== 1)
    throw Error('Red peatonal no conectada: ' + JSON.stringify(stats));
  if (bundle.features.some((f) => f.renderable === false)) throw Error('Elementos en cuarentena');
  const manifest = {
    bundleId: bundle.bundleId,
    version: bundle.contentVersion,
    territoryId: bundle.territoryId,
    synthetic,
    release: false,
    contentHash: bundle.contentHash,
    sources: bundle.sources,
    stats,
    scenes: [],
  };
  if (output) mkdirSync(output);
  for (const lod of ['city', 'neighborhood']) {
    const set = buildSceneSet(bundle, graph, { lod });
    const issues = verifyPortalContinuity(set);
    if (issues.length) throw Error('Portales rotos: ' + JSON.stringify(issues));
    for (const scene of set.scenes) {
      const path = lod + '-' + manifest.scenes.length + '.json';
      manifest.scenes.push({
        lod,
        path,
        sceneId: scene.sceneId,
        neighbors: scene.neighbors,
        contentHash: scene.contentHash,
      });
      if (output) write(join(output, path), scene);
    }
  }
  if (output) {
    write(join(output, 'bundle.json'), bundle);
    write(join(output, 'manifest.json'), manifest);
  }
  console.log(
    JSON.stringify({
      id: manifest.bundleId,
      hash: manifest.contentHash,
      tiles: manifest.scenes.length,
      stats,
    }),
  );
}
main().catch((error) => {
  console.error(error.message, error.findings ?? '');
  process.exitCode = 1;
});
