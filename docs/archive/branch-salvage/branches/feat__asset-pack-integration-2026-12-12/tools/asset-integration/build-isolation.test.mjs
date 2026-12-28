/**
 * Comprueba que el build normal no publica el pack y que el build de pruebas
 * autorizado sí lo publica con los hashes del lock.
 *
 *   node --test tools/asset-integration/build-isolation.test.mjs
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = join(ROOT, 'apps/web/dist');
const LOCK = JSON.parse(
  readFileSync(join(ROOT, 'tools/asset-integration/asset-pack.lock.json'), 'utf8'),
);
const RECORDS = [...LOCK.assets, ...LOCK.metadata];
const MIME = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function build(mode) {
  const result = spawnSync('npm', ['run', 'build', '-w', '@nemesis/web'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, VITE_ASSET_PACK: mode },
  });
  assert.equal(result.status, 0, `falló el build con VITE_ASSET_PACK=${mode}`);
}

function distPath(publicPath) {
  return join(DIST, publicPath.replace(/^\/+/, ''));
}

function assertPackAbsent() {
  for (const record of RECORDS) {
    assert.equal(existsSync(distPath(record.publicPath)), false, `${record.id} se publicó en off`);
  }
  const html = readFileSync(join(DIST, 'index.html'), 'utf8');
  assert.equal(html.includes('nemesis-cuba-isotipo'), false, 'el favicon se publicó en off');
}

function assertPackPresent() {
  for (const record of RECORDS) {
    const file = distPath(record.publicPath);
    assert.equal(existsSync(file), true, `${record.id} falta en all`);
    assert.equal(statSync(file).size, record.bytes, `${record.id} cambió de tamaño`);
    const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
    assert.equal(digest, record.sha256, `${record.id} cambió de hash`);
  }
  const html = readFileSync(join(DIST, 'index.html'), 'utf8');
  assert.ok(html.includes('/brand/logos/masters/nemesis-cuba-isotipo.svg'), 'falta el favicon');
}

function serve(dist) {
  const server = http.createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    const file = resolve(dist, `.${pathname}`);
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('not found');
      return;
    }
    response.writeHead(200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolveServer) => {
    server.listen(0, '127.0.0.1', () => resolveServer(server));
  });
}

async function fetchAll(origin) {
  for (const record of RECORDS) {
    const response = await fetch(`${origin}${record.publicPath}`);
    assert.equal(response.status, 200, `${record.id} no responde en all`);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.byteLength, record.bytes, `${record.id} cambió de tamaño al servir`);
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      record.sha256,
      `${record.id} cambió de hash al servir`,
    );
  }
}

async function fetchAllMissing(origin) {
  for (const record of RECORDS) {
    const response = await fetch(`${origin}${record.publicPath}`);
    assert.equal(response.status, 404, `${record.id} responde en off`);
  }
}

test('el pack solo entra en dist cuando el build lo autoriza', async () => {
  build('off');
  assertPackAbsent();
  const offServer = await serve(DIST);
  try {
    const origin = `http://127.0.0.1:${offServer.address().port}`;
    await fetchAllMissing(origin);
  } finally {
    await new Promise((resolveServer) => offServer.close(resolveServer));
  }

  build('all');
  assertPackPresent();
  const allServer = await serve(DIST);
  try {
    const origin = `http://127.0.0.1:${allServer.address().port}`;
    await fetchAll(origin);
  } finally {
    await new Promise((resolveServer) => allServer.close(resolveServer));
  }
});
