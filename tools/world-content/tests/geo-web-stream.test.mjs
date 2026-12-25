import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { verifyPlayableSceneBundle } from '@nemesis/domain';
import { partitionPilot } from '../../../apps/web/worldTiles.mjs';
import { hashScene, verifyPortalContinuity } from '../src/geo/partition.mjs';

const raw = JSON.parse(
  readFileSync(
    new URL('../../../apps/web/src/game/territory/data/playable-scenes.json', import.meta.url),
    'utf8',
  ),
);
test('la base y los sectores reconstruyen la decoración original sin solapes', () => {
  const { base, manifest, scenes } = partitionPilot(raw);
  assert.equal(verifyPlayableSceneBundle(base).ok, true);
  assert.equal(scenes.length, 12);
  assert.ok(scenes.some((s) => s.portals.length > 0));
  assert.deepEqual(verifyPortalContinuity({ scenes }), []);
  const decorations = (b) => b.scenes.find((s) => s.sceneId === manifest.zoneId).decorations;
  const sorted = (a) => a.map((d) => JSON.stringify(d)).sort();
  assert.deepEqual(
    sorted([...decorations(base), ...scenes.flatMap((s) => s.layers[0].features)]),
    sorted(decorations(raw)),
  );
  for (const [i, s] of scenes.entries()) {
    assert.equal(hashScene(s), manifest.tiles[i].contentHash);
    assert.equal(s.status, 'TEST_ONLY');
    assert.ok(Buffer.byteLength(JSON.stringify(s)) < 32768);
  }
  assert.deepEqual(partitionPilot(raw).manifest, manifest);
  assert.throws(() => partitionPilot({ ...raw, contentHash: '0'.repeat(64) }));
  assert.throws(() => partitionPilot(raw, 1));
});
