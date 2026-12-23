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
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = resolve(root, 'docs/art/evidence');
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
    await page.locator('.previews canvas').first().waitFor();
    await page.screenshot({ path: join(outDir, 'gallery-detail-tileset-3x3.png') });
    await page.locator('#close').click();

    const citizensCard = page.locator('.card', { hasText: 'Atlas de ciudadanos' });
    await citizensCard.getByRole('button', { name: 'Ficha técnica' }).click();
    await page.locator('#detail[open]').waitFor();
    const animationCanvas = page.locator('.previews .animation-canvas').first();
    await animationCanvas.waitFor();
    await page.locator('.previews select').selectOption('walk-south');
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
    results.push({ detailChecks: { tileset3x3: true, animationFramesChange: animates } });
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
