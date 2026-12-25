#!/usr/bin/env node
// Verificación real del atlas geográfico en Chromium, sin PostgreSQL.
// Sirve `apps/web/dist` y recorre los cinco tamaños obligatorios.
//
// Uso: node tools/geography/browser-check.mjs
// Requisito: `npm run build -w @nemesis/web`.

/* global document, window */

import { createReadStream, existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'apps', 'web', 'dist');
const RUN_ID = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = path.join(ROOT, 'artifacts', 'geography-browser', RUN_ID);
const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve('axe-core/axe.min.js');

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '640x360-horizontal', width: 640, height: 360 },
];

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.woff2', 'font/woff2'],
]);

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const candidate = path.join(DIST, decodeURIComponent(url.pathname));
      const file =
        url.pathname === '/' || !path.extname(url.pathname) || !existsSync(candidate)
          ? path.join(DIST, 'index.html')
          : candidate;
      response.writeHead(200, {
        'content-type': MIME.get(path.extname(file)) ?? 'application/octet-stream',
      });
      createReadStream(file).pipe(response);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

await mkdir(OUT, { recursive: true });
const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });
const report = { generatedAt: new Date().toISOString(), origin, viewports: [] };

for (const viewport of VIEWPORTS) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(`${origin}/mundo`, { waitUntil: 'domcontentloaded' });
  // La API no está levantada: el atlas es estático y debe renderizar igual.
  await page.getByTestId('geography-atlas').waitFor({ timeout: 30_000 });
  await page.getByTestId('atlas-notice').waitFor();
  const notice = await page.getByTestId('atlas-notice').textContent();
  if (!/GAME_GENERATED/.test(notice ?? '')) throw new Error('falta el aviso GAME_GENERATED');

  const map = page.getByTestId('atlas-map');
  await map.scrollIntoViewIfNeeded();
  const atlas = page.getByTestId('geography-atlas');
  const search = atlas.getByLabel('Buscar provincia o municipio');
  await search.fill('Camagüey');
  await atlas.getByRole('list', { name: 'Resultados de búsqueda' }).waitFor();
  await search.fill('');
  await atlas.getByRole('button', { name: 'Acercar' }).click();
  await atlas.getByRole('button', { name: 'Alejar' }).click();

  const province = page.getByTestId('atlas-province-30');
  await province.focus();
  await province.press('Enter');
  await page.getByTestId('atlas-map').waitFor();
  const municipality = page.getByTestId('atlas-municipality-3008');
  await municipality.focus();
  await municipality.press('Enter');
  await page.getByTestId('atlas-scene').waitFor({ timeout: 30_000 });
  const detail = (await page.getByTestId('atlas-detail').textContent()) ?? '';
  if (!/Camagüey/.test(detail) || !/3008/.test(detail)) {
    throw new Error(`detalle inesperado: ${detail.slice(0, 120)}`);
  }

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  if (overflow > 1) throw new Error(`desbordamiento horizontal: ${overflow}px`);

  await page.addScriptTag({ path: AXE_PATH });
  const audit = async () =>
    page.evaluate(async () => {
      const container = document.querySelector('[data-testid="geography-atlas"]');
      return globalThis.axe.run(container, {
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
        },
      });
    });
  const sceneAxe = await audit();
  await page.getByRole('button', { name: 'Cuba', exact: true }).click();
  await page.getByTestId('atlas-map').waitFor();
  const nationalAxe = await audit();
  const blocking = [...sceneAxe.violations, ...nationalAxe.violations].filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  await page.screenshot({ path: path.join(OUT, `${viewport.name}.png`), fullPage: true });
  report.viewports.push({
    name: viewport.name,
    notice: notice?.trim(),
    detail: detail.replace(/\s+/g, ' ').trim().slice(0, 240),
    overflowPx: overflow,
    axeViolations: blocking.map((violation) => violation.id),
    pageErrors: errors,
  });
  await context.close();
}

await browser.close();
server.close();
await writeFile(path.join(OUT, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
