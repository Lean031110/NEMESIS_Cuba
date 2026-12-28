import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { PNG } from 'pngjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LOCK = JSON.parse(
  readFileSync(join(ROOT, 'tools/asset-integration/asset-pack.lock.json'), 'utf8'),
);
const RUNTIME = JSON.parse(
  readFileSync(join(ROOT, 'apps/web/src/game/assets/pack.generated.json'), 'utf8'),
);
const EXCLUDED = ['UI-MISC-025', 'UI-MISC-026', 'UI-MISC-027', 'UI-MISC-028'];

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

test('el lock separa 313 visuales y 8 metadatos, sin los NEM rechazados', () => {
  assert.equal(LOCK.format, 'nemesis.asset-pack-lock/1');
  assert.equal(LOCK.assets.length, 313);
  assert.equal(LOCK.metadata.length, 8);
  assert.equal(LOCK.totals.visual, 313);
  assert.equal(LOCK.totals.metadata, 8);
  assert.equal(LOCK.totals.files, 321);
  assert.equal(LOCK.totals.bytes, 119_477);
  assert.equal(new Set(LOCK.assets.map((asset) => asset.id)).size, 313);
  assert.equal(new Set(LOCK.metadata.map((metadata) => metadata.id)).size, 8);
  for (const id of EXCLUDED) {
    assert.equal(
      LOCK.assets.some((asset) => asset.id === id),
      false,
      `${id} no debe estar`,
    );
    assert.equal(
      LOCK.metadata.some((metadata) => metadata.id === id),
      false,
    );
    assert.equal(JSON.stringify(LOCK).includes(id), true, 'el lock debe documentar la exclusión');
  }
  assert.deepEqual(
    LOCK.excluded.map((entry) => entry.id),
    EXCLUDED,
  );
});

test('todos los registros visuales son APPROVED, image o sprite-sheet', () => {
  for (const asset of LOCK.assets) {
    assert.equal(asset.recordType, 'visual');
    assert.equal(asset.auditState, 'APPROVED');
    assert.ok(['image', 'sprite-sheet'].includes(asset.kind), asset.id);
    assert.equal(typeof asset.sha256, 'string');
    assert.equal(asset.sha256.length, 64);
  }
  for (const metadata of LOCK.metadata) {
    assert.equal(metadata.recordType, 'metadata');
    assert.equal(metadata.auditState, 'APPROVED');
    assert.ok(['icon-master', 'nine-slice-meta', 'atlas'].includes(metadata.kind));
    assert.ok(LOCK.assets.some((asset) => asset.assetId === metadata.relatedAssetId));
  }
});

test('cada archivo destino existe y su SHA-256 coincide con el lock', () => {
  for (const record of [...LOCK.assets, ...LOCK.metadata]) {
    const path = join(ROOT, record.destPath);
    assert.equal(existsSync(path), true, `falta ${record.destPath}`);
    assert.equal(readFileSync(path).byteLength, record.bytes, record.destPath);
    assert.equal(sha256(path), record.sha256, record.destPath);
  }
});

test('el pack de runtime está sincronizado con el lock', () => {
  assert.equal(RUNTIME.format, 'nemesis.asset-pack/1');
  assert.deepEqual(RUNTIME.totals, LOCK.totals);
  assert.equal(RUNTIME.assets.length, 313);
  assert.equal(RUNTIME.metadata.length, 8);
  assert.deepEqual(
    RUNTIME.assets.map((asset) => asset.id),
    LOCK.assets.map((asset) => asset.id),
  );
  assert.deepEqual(
    RUNTIME.metadata.map((metadata) => metadata.id),
    LOCK.metadata.map((metadata) => metadata.id),
  );
  for (const asset of RUNTIME.assets) {
    assert.equal(asset.path.startsWith('/assets/') || asset.path.startsWith('/brand/'), true);
    assert.equal(asset.sha256.length, 64);
  }
});

test('el PNG 512 del isotipo es un escalado nearest-neighbor exacto del 64', () => {
  const byId = new Map(LOCK.assets.map((asset) => [asset.id, asset]));
  const small = PNG.sync.read(readFileSync(join(ROOT, byId.get('BRD-LOGO-015').destPath)));
  const large = PNG.sync.read(readFileSync(join(ROOT, byId.get('BRD-LOGO-018').destPath)));
  assert.equal(small.width, 64);
  assert.equal(large.width, 512);
  const factor = large.width / small.width;
  for (let y = 0; y < small.height; y += 1) {
    for (let x = 0; x < small.width; x += 1) {
      const source = (y * small.width + x) * 4;
      for (let dy = 0; dy < factor; dy += 1) {
        for (let dx = 0; dx < factor; dx += 1) {
          const target = ((y * factor + dy) * large.width + (x * factor + dx)) * 4;
          for (let channel = 0; channel < 4; channel += 1) {
            assert.equal(large.data[target + channel], small.data[source + channel]);
          }
        }
      }
    }
  }
});

test('el importador --check se ejecuta de nuevo sin escribir', () => {
  const result = spawnSync(
    process.execPath,
    [join(ROOT, 'tools/asset-integration/import-pack.mjs'), '--check'],
    { cwd: ROOT, encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /321 archivos destino verificados/);
});
