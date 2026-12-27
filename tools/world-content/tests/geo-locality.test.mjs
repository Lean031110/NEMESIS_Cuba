import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { hashScene, loadGeoBundle } from '../src/geo/index.mjs';

test('locality: paquete reproducible con teselas íntegras, sin sobrescritura ni ids duplicados', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'locality-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [fileURLToPath(new URL('../scripts/locality.mjs', import.meta.url)), ...args],
      { cwd: dir, encoding: 'utf8' },
    );
  const read = (path) => JSON.parse(readFileSync(join(dir, path), 'utf8'));
  const template = run('template', 'map.json');
  assert.equal(template.status, 0, template.stderr);
  const check = run('check', 'map.json');
  assert.equal(check.status, 0, check.stderr);
  const packed = run('pack', 'map.json', 'out');
  assert.equal(packed.status, 0, packed.stderr);
  assert.equal(packed.stdout, check.stdout);
  const manifest = read('out/manifest.json');
  assert.equal(manifest.synthetic, true);
  assert.equal(manifest.release, false);
  assert.equal((await loadGeoBundle(join(dir, 'out/bundle.json'))).hash, manifest.contentHash);
  assert.ok(manifest.scenes.length > 1);
  for (const s of manifest.scenes) assert.equal(hashScene(read('out/' + s.path)), s.contentHash);
  assert.notEqual(run('pack', 'map.json', 'out').status, 0);
  const bad = read('map.json');
  bad.features.push(bad.features[0]);
  writeFileSync(join(dir, 'bad.json'), JSON.stringify(bad));
  assert.match(run('check', 'bad.json').stderr, /duplicado/);
});
