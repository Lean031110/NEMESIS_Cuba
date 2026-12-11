/**
 * E2E de assets sin API ni base de datos.
 *
 * Compila la web con VITE_ASSET_PACK=all, sirve `apps/web/dist` y comprueba en
 * Chromium que el isotipo, un icono, un 9-slice, un prop, un emote y el viento
 * se sirven con el hash del lock y decodifican como imágenes reales.
 *
 *   node tools/asset-integration/e2e-assets.mjs
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = join(ROOT, 'apps/web/dist');
const LOCK = JSON.parse(
  readFileSync(join(ROOT, 'tools/asset-integration/asset-pack.lock.json'), 'utf8'),
);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = http.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolvePort(port));
    });
  });
}

function serve(dist, port) {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const requested = normalize(join(dist, url.pathname));
    const file =
      requested.startsWith(dist) && existsSync(requested) && !requested.endsWith('/')
        ? requested
        : join(dist, 'index.html');
    response.writeHead(200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolveServer) =>
    server.listen(port, '127.0.0.1', () => resolveServer(server)),
  );
}

function build(mode) {
  const result = spawnSync('npm', ['run', 'build', '-w', '@nemesis/web'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, VITE_ASSET_PACK: mode },
  });
  if (result.status !== 0) throw new Error(`falló el build de la web con VITE_ASSET_PACK=${mode}`);
}

function assertPackAbsent() {
  for (const record of [...LOCK.assets, ...LOCK.metadata]) {
    const file = join(DIST, record.publicPath.replace(/^\/+/, ''));
    assert.equal(existsSync(file), false, `${record.id} se publicó con VITE_ASSET_PACK=off`);
  }
  const html = readFileSync(join(DIST, 'index.html'), 'utf8');
  assert.equal(
    html.includes('nemesis-cuba-isotipo'),
    false,
    'el favicon se publicó con VITE_ASSET_PACK=off',
  );
}

async function launch() {
  const args = ['--no-sandbox', '--disable-dev-shm-usage'];
  try {
    return await chromium.launch({ args });
  } catch {
    const install = spawnSync('npx', ['playwright', 'install', '--with-deps', 'chromium'], {
      cwd: ROOT,
      stdio: 'inherit',
      env: process.env,
    });
    if (install.status !== 0) throw new Error('no se pudo instalar Chromium');
    return chromium.launch({ args });
  }
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

build('off');
assertPackAbsent();
build('all');
assert.ok(existsSync(join(DIST, 'index.html')), 'falta apps/web/dist/index.html');

const port = await freePort();
const origin = `http://127.0.0.1:${port}`;
const server = await serve(DIST, port);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const consoleErrors = [];
const failedAssets = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => consoleErrors.push(error.stack ?? String(error)));
page.on('response', (response) => {
  const path = new URL(response.url()).pathname;
  if ((path.startsWith('/assets/') || path.startsWith('/brand/')) && response.status() >= 400) {
    failedAssets.push(`${response.status()} ${path}`);
  }
});

try {
  for (const record of [...LOCK.assets, ...LOCK.metadata]) {
    const response = await fetch(`${origin}${record.publicPath}`);
    assert.equal(response.status, 200, `${record.id} no se sirve`);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.byteLength, record.bytes, `${record.id} cambió de tamaño`);
    assert.equal(sha256(bytes), record.sha256, `${record.id} cambió de hash`);
  }

  await page.goto(origin);
  const brand = page.locator('img.auth-brand');
  await brand.waitFor({ timeout: 20_000 });
  assert.equal(
    await page.locator('.auth-brand--fallback').count(),
    0,
    'el isotipo no debe caer al texto',
  );
  const brandState = await brand.evaluate((image) => ({
    naturalWidth: image.naturalWidth,
    naturalHeight: image.naturalHeight,
    src: image.src,
    srcset: image.getAttribute('srcset'),
  }));
  assert.equal(brandState.naturalWidth, 64);
  assert.equal(brandState.naturalHeight, 64);
  assert.ok(
    brandState.src.startsWith('blob:'),
    'el isotipo debe servirse desde el pack verificado',
  );
  assert.ok(brandState.srcset?.includes('blob:'), 'el isotipo debe declarar el 512 como 8x');

  const favicon = await page.locator('link[rel="icon"]').getAttribute('href');
  assert.equal(favicon, '/brand/logos/masters/nemesis-cuba-isotipo.svg');
  const faviconResponse = await fetch(`${origin}${favicon}`);
  assert.equal(faviconResponse.status, 200);

  const byId = new Map(LOCK.assets.map((asset) => [asset.id, asset]));
  const samples = [
    'UI-APP-054',
    'UI-KIT-048',
    'TIL-TER-008',
    'FIN-005',
    'CLM2-005',
    'BRD-LOGO-015',
  ].map((id) => {
    const asset = byId.get(id);
    assert.ok(asset, `falta ${id}`);
    return { id, path: asset.publicPath, width: asset.width, height: asset.height };
  });
  const decoded = await page.evaluate(async (items) => {
    return Promise.all(
      items.map(
        (item) =>
          new Promise((resolveImage, rejectImage) => {
            const image = new globalThis.Image();
            image.onload = () =>
              resolveImage({ id: item.id, width: image.naturalWidth, height: image.naturalHeight });
            image.onerror = () => rejectImage(new Error(`no decodifica ${item.id}`));
            image.src = item.path;
          }),
      ),
    );
  }, samples);
  for (const [index, item] of decoded.entries()) {
    const expected = samples[index];
    assert.equal(item.width, expected.width, `${item.id} ancho`);
    assert.equal(item.height, expected.height, `${item.id} alto`);
  }

  assert.deepEqual(failedAssets, [], 'no puede haber assets 404/500');
  assert.deepEqual(consoleErrors, [], 'la consola no puede tener errores');
  console.log(
    `✅ E2E assets: ${LOCK.totals.files} archivos servidos con hash, isotipo 64/512, 6 muestras decodificadas en Chromium.`,
  );
} finally {
  await page.close();
  await browser.close();
  await new Promise((resolveServer) => server.close(resolveServer));
}
