#!/usr/bin/env node
/* global document */
/**
 * Verificación visual de la galería de assets con Chromium real.
 *
 * Sirve la raíz del repositorio, abre la galería en los cinco viewports del
 * proyecto, comprueba carga de imágenes, diagnóstico, ficha técnica, preview
 * de tileset y reproducción de animación, y guarda capturas en
 * `docs/art/evidence/`. Requiere `npx playwright install chromium`.
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = resolve(root, 'docs/art/evidence');
const manifest = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
const integrationCount = (status) =>
  manifest.assets.filter((asset) => asset.integrationStatus === status).length;
const viewports = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
];
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function startServer() {
  return new Promise((resolveServer) => {
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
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

async function main() {
  mkdirSync(outDir, { recursive: true });
  const { server, port } = await startServer();
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const viewport of viewports) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      const errors = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(String(error)));
      await page.goto(`http://127.0.0.1:${port}/tools/assets-gallery/`, {
        waitUntil: 'networkidle',
      });
      await page.waitForFunction(
        () => !document.getElementById('summary')?.textContent?.startsWith('Cargando'),
      );
      const summary = await page.locator('#summary').textContent();
      const cards = await page.locator('.card').count();
      const diagnostics = await page.locator('#diagnostics .tag').allTextContents();
      if (!diagnostics.some((text) => text.includes('parcialmente integrados'))) {
        throw new Error('el diagnóstico debe distinguir recursos parcialmente integrados');
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      await page.waitForFunction(
        () => [...document.querySelectorAll('img')].every((image) => image.complete),
        undefined,
        { timeout: 10_000 },
      );
      const broken = await page.evaluate(
        () =>
          [...document.querySelectorAll('img')].filter((image) => image.naturalWidth === 0).length,
      );
      if ((cards ?? 0) < 12) throw new Error(`esperaba al menos 12 tarjetas; hay ${cards}`);
      if (overflow > 1)
        throw new Error(`desbordamiento horizontal ${overflow}px en ${viewport.width}`);
      if (broken > 0) throw new Error(`${broken} imágenes no cargaron en ${viewport.width}`);
      if (errors.length > 0) throw new Error(`errores de consola: ${errors.join(' | ')}`);
      const shot = join(outDir, `gallery-${viewport.width}x${viewport.height}.png`);
      await page.screenshot({ path: shot, fullPage: true });
      results.push({ viewport, summary, cards, diagnostics, overflow, broken, errors, shot });
      await context.close();
    }

    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${port}/tools/assets-gallery/`, { waitUntil: 'networkidle' });
    const terrainCard = page.locator('.card', { hasText: 'Terrenos caribeños' });
    await terrainCard.getByRole('button', { name: 'Ficha técnica' }).click();
    await page.locator('#detail[open]').waitFor();
    const tilesetCanvas = page.locator('#detail .previews .animation-canvas').first();
    await tilesetCanvas.waitFor();
    const detailText = await page.locator('#detail').textContent();
    if (!detailText?.includes('LicenseRef-Nemesis-Cuba-Assets-1.0')) {
      throw new Error('la ficha técnica debe mostrar la licencia de assets');
    }
    await page.screenshot({ path: join(outDir, 'gallery-detail-tileset-3x3.png') });
    const centerFrame = await tilesetCanvas.evaluate((canvas) => canvas.toDataURL());
    await page.locator('#detail select[aria-label="Vista del material"]').selectOption('mask');
    await page.locator('#detail select[aria-label="Máscara 0-15"]').selectOption('6');
    await page.waitForFunction(() =>
      document.querySelector('#detail .mask-legend')?.textContent?.startsWith('Máscara 6'),
    );
    const maskFrame = await tilesetCanvas.evaluate((canvas) => canvas.toDataURL());
    if (maskFrame === centerFrame) {
      throw new Error('la vista de máscara debe cambiar el canvas del tileset');
    }
    await page.screenshot({ path: join(outDir, 'gallery-detail-masks.png') });
    const comparisonItems = await page.locator('#detail .compare-list li').count();
    if (comparisonItems < 1) throw new Error('la ficha debe ofrecer comparación de versiones');
    await page.locator('#close').click();

    const propsCard = page.locator('.card', { hasText: 'Mobiliario, vegetación' });
    await propsCard.getByRole('button', { name: 'Ficha técnica' }).click();
    await page.locator('#detail[open]').waitFor();
    const frameCount = await page.locator('#detail canvas[data-frame]').count();
    if (frameCount !== 32 * 3) {
      throw new Error(`esperaba 32 frames a 1×/2×/3×; hay ${frameCount} canvases`);
    }
    const scales = await page
      .locator('#detail canvas[data-frame="street-lamp"]')
      .evaluateAll((canvases) => canvases.map((canvas) => canvas.dataset.scale).join(','));
    if (scales !== '1,2,3') throw new Error(`escalas inesperadas en street-lamp: ${scales}`);
    await page.screenshot({ path: join(outDir, 'gallery-detail-frames.png') });
    await page.locator('#close').click();

    for (const status of ['partially-integrated', 'prepared']) {
      await page.locator('#integration').selectOption(status);
      const filteredCount = await page.locator('.card').count();
      const expected = integrationCount(status);
      if (filteredCount !== expected) {
        throw new Error(
          `el filtro ${status} muestra ${filteredCount} recursos; el manifiesto declara ${expected}`,
        );
      }
    }
    await page.locator('#integration').selectOption({ index: 0 });

    const citizensCard = page.locator('.card', {
      hasText: 'Ciudadanos con animaciones (runtime)',
    });
    await citizensCard.getByRole('button', { name: 'Ficha técnica' }).click();
    await page.locator('#detail[open]').waitFor();
    const animationCanvas = page.locator('#detail .previews .animation-canvas').first();
    await animationCanvas.waitFor();
    await page.locator('#detail select[aria-label="Animación"]').selectOption('walk-south');
    const frames = await animationCanvas.evaluate(async (canvas) => {
      const seen = new Set();
      for (let index = 0; index < 10; index += 1) {
        seen.add(canvas.toDataURL());
        await new Promise((resolve) => setTimeout(resolve, 90));
      }
      return seen.size;
    });
    const animates = frames > 1;
    if (!animates) throw new Error('la vista previa de animación no cambió de frame');
    await page.screenshot({ path: join(outDir, 'gallery-detail-animation.png') });
    results.push({
      detailChecks: {
        tileset3x3: true,
        maskPreviewChanges: true,
        frameExplorerScales: scales,
        frameExplorerCanvases: frameCount,
        comparisonItems,
        partialFilterCards: integrationCount('partially-integrated'),
        preparedFilterCards: integrationCount('prepared'),
        animationFramesChange: animates,
      },
    });
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
  console.log(JSON.stringify(results, null, 2));
}

void main().catch((error) => {
  console.error(String(error));
  process.exitCode = 1;
});
