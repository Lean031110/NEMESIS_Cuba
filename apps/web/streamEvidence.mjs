// Ejecutar desde la raíz después de npm run build.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { partitionPilot } from './worldTiles.mjs';
import { sectorStream } from './src/game/sectorStream.ts';
import { verifyPortalContinuity, hashScene } from '../../tools/world-content/src/geo/partition.mjs';

const sha = (data) => createHash('sha256').update(data).digest('hex');
const input = JSON.parse(readFileSync('apps/web/src/game/territory/data/playable-scenes.json'));
const { manifest, base, scenes } = partitionPilot(input);
const root = 'apps/web/dist/world/';
const out = 'artifacts/stream-evidence/';
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const dirty =
  execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], {
    encoding: 'utf8',
  }).trim().length > 0;
const files = new Map();
assert.equal(scenes.length, 12);
assert.equal(readdirSync(root).length, 12);
assert.equal(
  sha(JSON.stringify(manifest)),
  '7b6be432b7afd0d6ba2b24e0ddf72a199b6648d65220575b2c299b9ea37dbc1c',
  'Revisar el cambio de manifiesto antes de renovar su huella',
);
const errors = verifyPortalContinuity({ scenes });
assert.deepEqual(errors, []);
const portals = scenes.flatMap((s) =>
  s.portals.filter((p) => p.toSceneId > s.sceneId).map((p) => ({ from: s.sceneId, ...p })),
);
assert.equal(portals.length, 5);
const decorations = (b) => b.scenes.find((s) => s.sceneId === manifest.zoneId).decorations;
const sorted = (a) => a.map((item) => JSON.stringify(item)).sort();
assert.deepEqual(
  sorted(decorations(input)),
  sorted([...decorations(base), ...scenes.flatMap((s) => s.layers[0].features)]),
);
const sizes = scenes.map((s, i) => {
  const { contentHash, sceneId } = manifest.tiles[i];
  const file = contentHash + '.json';
  const bytes = readFileSync(root + file);
  assert.equal(s.status, 'TEST_ONLY');
  assert.equal(s.zoneId, manifest.zoneId);
  assert.equal(s.version, manifest.version);
  assert.equal(s.sceneId, sceneId);
  assert.equal(hashScene(s), contentHash);
  assert.ok(bytes.length <= 32768);
  assert.equal(bytes.toString(), JSON.stringify(s));
  files.set(file, bytes);
  return { file, sceneId, bytes: bytes.length, sha256: sha(bytes), contentHash };
});
// Ensayo determinista con bytes del build, sin latencia HTTP ni GPU.
let downloads = 0,
  readBytes = 0,
  live = 0;
const stream = sectorStream(
  manifest,
  () => {
    live++;
    return () => {
      live--;
    };
  },
  async (hash) => {
    const body = files.get(hash + '.json');
    readBytes += body.length;
    return ++downloads === 1 ? {} : JSON.parse(body);
  },
);
const samples = [];
for (const i of [0, 1, 0, 1, 2, 3, 7, 6, 5, 4, 8, 9, 10, 11]) {
  const { x, y } = scenes[i].bounds;
  stream.follow(x, y);
  const deadline = Date.now() + 3000;
  while (stream.stats().pending) {
    assert.ok(Date.now() < deadline, 'Tiempo de carga agotado');
    await wait(5);
  }
  const stats = stream.stats();
  delete stats.lastReadyMs;
  assert.equal(stats.current, i);
  assert.equal(stats.errors, 0);
  assert.equal(stats.visible, live);
  assert.ok(live >= 3 && live <= 5 && stats.bytes <= 32768 && stats.entries <= 6);
  samples.push(stats);
}
const final = samples.at(-1);
assert.ok(final.hits > 0 && final.evictions > 0);
assert.equal(final.retries, 1);
stream.destroy();
assert.equal(live, 0);
assert.equal(stream.stats().bytes, 0);
files.set('manifest.json', Buffer.from(JSON.stringify(manifest)));
files.set(
  'report.json',
  Buffer.from(
    JSON.stringify(
      {
        revision,
        dirty,
        node: process.version,
        version: manifest.version,
        source: input.contentHash,
        manifestSha256: sha(files.get('manifest.json')),
        sizes,
        totalBytes: sizes.reduce((n, t) => n + t.bytes, 0),
        portals,
        errors,
        simulation: { downloads, readBytes, recoveredInvalidResponse: true, samples },
      },
      null,
      2,
    ),
  ),
);
mkdirSync(out, { recursive: true });
for (const [name, data] of files) writeFileSync(out + name, data);
writeFileSync(
  out + 'SHA256SUMS',
  Array.from(files, ([name, data]) => sha(data) + '  ' + name + '\n').join(''),
);
