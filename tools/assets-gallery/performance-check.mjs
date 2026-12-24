#!/usr/bin/env node
/* global window */
/**
 * Medición local de peso y carga de los assets de ejecución.
 *
 * Mide:
 * - bytes y gzip de cada PNG/JSON de ejecución y del build de `apps/web/dist`;
 * - carga y decodificación reales en Chromium (normal y con red lenta 3G);
 * - memoria JS usada tras cargar los atlas;
 * - composición de 600 celdas de 32×32 en canvas desde el PNG real (proxy
 *   local del estampado del terreno);
 * - comportamiento cuando falta el PNG de props (fallo registrado, sin romper).
 *
 * No sustituye la medición en teléfono Android físico ni los FPS reales de la
 * exploración: esos datos se obtienen del E2E (`canvas.dataset.sceneFps`) y el
 * procedimiento queda documentado en docs/art/ASSET_SYSTEM_FINALIZATION_PLAN.md.
 * Requiere `npx playwright install chromium`.
 */
import { createServer } from 'node:http';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const outFile = resolve(root, 'docs/art/evidence/performance-local.json');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function listFiles(directory, extensions) {
  if (!existsSync(directory)) return [];
  const files = [];
  for (const entry of readdirSync(directory)) {
    const full = resolve(directory, entry);
    const info = statSync(full);
    if (info.isDirectory()) files.push(...listFiles(full, extensions));
    else if (extensions.some((extension) => entry.endsWith(extension))) files.push(full);
  }
  return files;
}

function sizeInfo(files) {
  let bytes = 0;
  let gzipBytes = 0;
  for (const file of files) {
    const content = readFileSync(file);
    bytes += content.length;
    gzipBytes += gzipSync(content, { level: 9 }).length;
  }
  return { files: files.length, bytes, gzipBytes };
}

function runtimeAssetList() {
  const source = readFileSync(resolve(root, 'apps/web/src/game/assets.ts'), 'utf8');
  const paths = [
    ...new Set(
      [...source.matchAll(/assets\/generated\/[A-Za-z0-9_./-]+\.png/g)].map((match) => match[0]),
    ),
  ].sort();
  const manifest = JSON.parse(
    readFileSync(resolve(root, 'tools/assets-gallery/manifest.json'), 'utf8'),
  );
  return paths.map((path) => {
    const metadataPath = path.replace(/\.png$/, '.json');
    const asset = manifest.assets.find((entry) => entry.path === path);
    const png = readFileSync(resolve(root, path));
    const json = readFileSync(resolve(root, metadataPath));
    return {
      id: asset?.id ?? path,
      path,
      metadataPath,
      pngBytes: png.length,
      pngGzipBytes: gzipSync(png, { level: 9 }).length,
      jsonBytes: json.length,
      jsonGzipBytes: gzipSync(json, { level: 9 }).length,
    };
  });
}

const HARNESS = `<!doctype html><html><body><script>
async function run() {
  const assets = __ASSETS__;
  const started = performance.now();
  let loaded = 0;
  const failed = [];
  const decoded = [];
  for (const asset of assets) {
    try {
      const [imageResponse, jsonResponse] = await Promise.all([
        fetch('/' + asset.path, { cache: 'no-store' }),
        fetch('/' + asset.metadataPath, { cache: 'no-store' }),
      ]);
      if (!imageResponse.ok) throw new Error(asset.path + ': ' + imageResponse.status);
      if (!jsonResponse.ok) throw new Error(asset.metadataPath + ': ' + jsonResponse.status);
      const [blob, metadata] = await Promise.all([imageResponse.blob(), jsonResponse.json()]);
      const bitmap = await createImageBitmap(blob);
      decoded.push({ asset, bitmap, metadata });
      loaded += 1;
    } catch (error) {
      failed.push(asset.path + ' -> ' + String(error));
    }
  }
  const loadMs = performance.now() - started;
  const decodeStart = performance.now();
  await Promise.all(decoded.map((entry) => entry.bitmap.decode?.() ?? Promise.resolve()));
  const decodeMs = performance.now() - decodeStart;
  let cellsMs = null;
  const terrain = decoded.find((entry) => entry.asset.id === 'terrain-caribbean-v002');
  if (terrain) {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 640;
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = false;
    const cell = terrain.metadata.cell.width;
    const columns = terrain.metadata.grid.columns;
    const start = performance.now();
    for (let row = 0; row < 20; row += 1) {
      for (let column = 0; column < 30; column += 1) {
        const frame = (row + column) % 4;
        context.drawImage(
          terrain.bitmap,
          frame * cell,
          (row % terrain.metadata.grid.rows) * cell,
          cell,
          cell,
          column * 32,
          row * 32,
          32,
          32,
        );
      }
    }
    context.getImageData(0, 0, 1, 1);
    cellsMs = performance.now() - start;
  }
  return {
    loaded,
    failed,
    loadMs: Math.round(loadMs * 10) / 10,
    decodeMs: Math.round(decodeMs * 10) / 10,
    cellsMs: cellsMs === null ? null : Math.round(cellsMs * 100) / 100,
    memoryBytes: performance.memory?.usedJSHeapSize ?? null,
    totalBytes: assets.reduce((sum, asset) => sum + asset.pngBytes + asset.jsonBytes, 0),
  };
}
window.__runPerf = run;
</script></body></html>`;

function startServer(assets) {
  return new Promise((resolveServer) => {
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      if (url.pathname === '/__perf__') {
        response.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-store' });
        response.end(HARNESS.replace('__ASSETS__', JSON.stringify(assets)));
        return;
      }
      const path = normalize(decodeURIComponent(url.pathname));
      let target = resolve(root, '.' + path);
      if (existsSync(target) && statSync(target).isDirectory()) {
        target = join(target, 'index.html');
      }
      if (!target.startsWith(root) || !existsSync(target) || statSync(target).isDirectory()) {
        response.writeHead(404).end('not found');
        return;
      }
      response.writeHead(200, {
        'content-type': MIME[extname(target)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      });
      createReadStream(target).pipe(response);
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolveServer({ server, port: typeof address === 'object' && address ? address.port : 0 });
    });
  });
}

async function measure(page, port) {
  await page.goto(`http://127.0.0.1:${port}/__perf__`, { waitUntil: 'load' });
  return page.evaluate(() => window.__runPerf());
}

async function main() {
  const assets = runtimeAssetList();
  const distDir = resolve(root, 'apps/web/dist');
  if (!existsSync(distDir)) {
    throw new Error('Falta apps/web/dist. Ejecuta `npm run build -w @nemesis/web` antes.');
  }
  const distFiles = listFiles(distDir, ['.js', '.css', '.png', '.json', '.html', '.svg', '.woff2']);
  const report = {
    note: 'Medición local en Chromium de escritorio/VM; no sustituye teléfono Android real.',
    runtimeAssets: assets,
    runtimeTotals: {
      pngBytes: assets.reduce((sum, asset) => sum + asset.pngBytes, 0),
      pngGzipBytes: assets.reduce((sum, asset) => sum + asset.pngGzipBytes, 0),
      jsonBytes: assets.reduce((sum, asset) => sum + asset.jsonBytes, 0),
      jsonGzipBytes: assets.reduce((sum, asset) => sum + asset.jsonGzipBytes, 0),
    },
    dist: {
      total: sizeInfo(distFiles),
      js: sizeInfo(listFiles(distDir, ['.js'])),
      css: sizeInfo(listFiles(distDir, ['.css'])),
      png: sizeInfo(listFiles(distDir, ['.png'])),
      json: sizeInfo(listFiles(distDir, ['.json'])),
    },
  };
  if (process.env.PERF_SKIP_BROWSER === '1') {
    writeFileSync(outFile, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  const { server, port } = await startServer(assets);
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    report.browser = {};
    report.browser.normal = await measure(page, port);

    const slowPage = await context.newPage();
    const slowClient = await context.newCDPSession(slowPage);
    await slowClient.send('Network.enable');
    await slowClient.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 400,
      downloadThroughput: 50_000,
      uploadThroughput: 50_000,
    });
    report.browser.slow3g = await measure(slowPage, port);
    await slowPage.close();

    const missingPage = await context.newPage();
    await missingPage.route('**/urban-props-v002.png', (route) => route.abort());
    report.browser.missingPropsPng = await measure(missingPage, port);
    await missingPage.close();
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(String(error));
  process.exitCode = 1;
});
