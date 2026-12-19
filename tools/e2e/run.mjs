/**
 * Prueba de navegador real (P2.1): React + Phaser + Fastify + PostgreSQL.
 *
 * No hay mocks: se registra una cuenta por la interfaz, se captura el correo
 * del transportista de pruebas, se verifica, se inicia sesión, se abre el
 * mundo, se mueve el personaje con teclado y con controles táctiles, se
 * recarga la página y se comprueba que la posición confirmada coincide con la
 * persistida, y se cierra la sesión.
 *
 * Requisitos: `npm run build` y un PostgreSQL accesible (`NEMESIS_TEST_PG_URL`)
 * o `PGBIN` con un PostgreSQL embebido. Chromium se instala si falta.
 *
 *   node tools/e2e/run.mjs
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
/* global document, navigator, window */
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import {
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { startPostgres } from '../runtime-hardening-pg17/lib/pg.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const ARTIFACTS = path.join(REPO_ROOT, 'artifacts', 'e2e', RUN_ID);
// Puertos libres por ejecución: nunca se reutiliza una API de una corrida
// anterior que pudiera seguir escuchando con otra base de datos.
let WEB_PORT = 0;
let API_PORT = 0;
let WEB_ORIGIN = '';

async function freePort() {
  const net = await import('node:net');
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}
const ALL_VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1366x768', width: 1366, height: 768 },
];
const selected = (process.env['E2E_VIEWPORTS'] ?? '')
  .split(',')
  .map((value) => value.trim())
  .filter((value) => value !== '');
const VIEWPORTS =
  selected.length === 0 ? ALL_VIEWPORTS : ALL_VIEWPORTS.filter((v) => selected.includes(v.name));
const PASSWORD = 'clave-de-prueba-2026';
const NEW_PASSWORD = 'clave-nueva-de-prueba-2026';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHttp(url, attempts = 60, delayMs = 250) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return response;
      }
    } catch {
      // todavía no escucha
    }
    await sleep(delayMs);
  }
  throw new Error(`no respondió ${url}`);
}

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

async function freshDatabase(adminUrl, name) {
  const pool = createPgPool({ connectionString: adminUrl, maxConnections: 1 });
  try {
    await pool.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await pool.query(`CREATE DATABASE ${name}`);
  } finally {
    await pool.end();
  }
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  return url.toString();
}

function serveStaticWithApi(distDir, apiPort, webPort) {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const isApi =
      url.pathname.startsWith('/auth/') ||
      url.pathname.startsWith('/worlds/') ||
      url.pathname.startsWith('/public/') ||
      url.pathname === '/health' ||
      url.pathname === '/ready';
    if (isApi) {
      const upstream = http.request(
        {
          host: '127.0.0.1',
          port: apiPort,
          path: request.url,
          method: request.method,
          headers: { ...request.headers, host: `localhost:${apiPort}` },
        },
        (reply) => {
          const headers = { ...reply.headers };
          const setCookie = reply.headers['set-cookie'];
          if (setCookie !== undefined) {
            headers['set-cookie'] = setCookie;
          }
          response.writeHead(reply.statusCode ?? 502, headers);
          reply.pipe(response);
        },
      );
      upstream.on('error', () => {
        response.writeHead(502).end('bad_gateway');
      });
      request.pipe(upstream);
      return;
    }
    const requested = path.normalize(path.join(distDir, url.pathname));
    const file =
      requested.startsWith(distDir) && existsSync(requested) && !requested.endsWith('/')
        ? requested
        : path.join(distDir, 'index.html');
    const extension = path.extname(file);
    response.writeHead(200, {
      'content-type': MIME[extension] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(file).pipe(response);
  });
  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => undefined);
    if (!(request.url ?? '').startsWith('/ws/')) {
      socket.destroy();
      return;
    }
    const upstream = http.request({
      host: '127.0.0.1',
      port: apiPort,
      path: request.url,
      method: request.method,
      headers: { ...request.headers, host: `localhost:${apiPort}` },
    });
    upstream.on('upgrade', (reply, upstreamSocket, upstreamHead) => {
      const lines = [`HTTP/1.1 101 Switching Protocols`];
      for (let index = 0; index < reply.rawHeaders.length; index += 2) {
        lines.push(`${reply.rawHeaders[index]}: ${reply.rawHeaders[index + 1]}`);
      }
      socket.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (upstreamHead.length > 0) socket.write(upstreamHead);
      if (head.length > 0) upstreamSocket.write(head);
      upstreamSocket.on('error', () => socket.destroy());
      socket.on('error', () => upstreamSocket.destroy());
      upstreamSocket.pipe(socket);
      socket.pipe(upstreamSocket);
    });
    upstream.on('error', () => socket.destroy());
    upstream.end();
  });
  return new Promise((resolve) => {
    server.listen(webPort, '127.0.0.1', () => resolve(server));
  });
}

async function seedInventory(databaseUrl, worldId, characterId) {
  const pool = createPgPool({ connectionString: databaseUrl, maxConnections: 1 });
  try {
    await pool.query(
      `INSERT INTO economy_inventory (world_id, owner_kind, owner_id, product_id, units)
       VALUES ($1, 'character', $2, 'pan', 2), ($1, 'character', $2, 'jabon', 1)
       ON CONFLICT (world_id, owner_kind, owner_id, product_id)
       DO UPDATE SET units = EXCLUDED.units, version = economy_inventory.version + 1`,
      [worldId, characterId],
    );
  } finally {
    await pool.end();
  }
}

// El mundo de pruebas (test-zone-01) no existía cuando 0028 sembró el catálogo
// estatal. Se añade un producto para poder intentar una compra real offline.
async function seedStateProduct(databaseUrl, worldId) {
  const pool = createPgPool({ connectionString: databaseUrl, maxConnections: 1 });
  try {
    await pool.query(
      `INSERT INTO economy_state_product
         (world_id, product_id, display_name, category, unit, price_minor, stock_units, restock_units, max_per_buyer)
       VALUES ($1, 'pan', 'Pan (unidad)', 'alimentos', 'u', 100, 500, 100, 5)
       ON CONFLICT (world_id, product_id) DO NOTHING`,
      [worldId],
    );
  } finally {
    await pool.end();
  }
}

async function mailboxToken(base, pathname) {
  const response = await fetch(`${base}/auth/test/mailbox`);
  const body = await response.json();
  const messages = body.messages ?? [];
  assert.ok(messages.length > 0, 'el transportista de captura debe tener mensajes');
  const match = new RegExp(
    `${pathname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\?token=([A-Za-z0-9_-]+)`,
  ).exec(messages.at(-1).text);
  assert.ok(match, `el correo debe contener ${pathname}?token=`);
  return match[1];
}

async function auditAccessibility(page, label) {
  await page.addScriptTag({ path: AXE_PATH });
  const result = await page.evaluate(async () => {
    const report = await globalThis.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
    });
    return report.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => node.target.join(' ')),
    }));
  });
  const serious = result.filter(
    (violation) => violation.impact === 'critical' || violation.impact === 'serious',
  );
  assert.equal(serious.length, 0, `accesibilidad ${label}: ${JSON.stringify(serious)}`);
}

async function assertNoHorizontalOverflow(page, label) {
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: document.documentElement.clientWidth,
    body: {
      scrollWidth: document.body.scrollWidth,
      clientWidth: document.body.clientWidth,
    },
    scrollers: [...document.querySelectorAll('body *')]
      .filter((element) => element.scrollWidth > element.clientWidth + 1)
      .slice(0, 8)
      .map((element) => ({
        tag: element.tagName,
        className: typeof element.className === 'string' ? element.className : '',
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      })),
    offenders: [...document.querySelectorAll('body *')]
      .map((element) => ({
        tag: element.tagName,
        className: typeof element.className === 'string' ? element.className : '',
        right: Math.round(element.getBoundingClientRect().right),
        left: Math.round(element.getBoundingClientRect().left),
        width: Math.round(element.getBoundingClientRect().width),
      }))
      .filter((item) => item.right > document.documentElement.clientWidth + 1 || item.left < -1)
      .slice(0, 8),
  }));
  assert.ok(
    layout.scrollWidth <= layout.innerWidth + 1,
    `desbordamiento horizontal en ${label}: ${layout.scrollWidth}px > ${layout.innerWidth}px ${JSON.stringify(layout.offenders)} ${JSON.stringify(layout.body)} ${JSON.stringify(layout.scrollers)}`,
  );
}

function pixels(buffer) {
  const png = PNG.sync.read(buffer);
  const seen = new Set();
  let orange = 0;
  for (let index = 0; index < png.data.length; index += 4) {
    const r = png.data[index];
    const g = png.data[index + 1];
    const b = png.data[index + 2];
    seen.add(`${r},${g},${b}`);
    if (r > 200 && g > 80 && g < 190 && b < 90) {
      orange += 1;
    }
  }
  return { colors: seen.size, orange, width: png.width, height: png.height };
}

function hudPosition(text) {
  const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text ?? '');
  return match === null ? null : { x: Number(match[1]), y: Number(match[2]) };
}

/**
 * Mantiene una tecla de movimiento hasta que el HUD confirmado cumpla una
 * condición o se agote el tiempo acotado. Devuelve si la condición se cumplió:
 * un paso largo puede sobrepasar el objetivo y la vuelta siguiente lo corrige.
 */
async function holdKey(page, key, predicate, arg, maxMs = 8_000) {
  await page.keyboard.down(key);
  let reached = false;
  try {
    await page.waitForFunction(predicate, arg, { timeout: maxMs, polling: 100 });
    reached = true;
  } catch {
    reached = false;
  } finally {
    await page.keyboard.up(key);
  }
  return reached;
}

const HUD_BELOW = (limit) => {
  const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
  const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
  return match !== null && Number(match[2]) >= limit;
};

// Phaser sondea el teclado por fotograma. Una pulsación de duración fija puede
// desaparecer entre dos sondeos; soltar en cuanto llegue la confirmación.
async function stepKey(page, key) {
  const before = await page.getByTestId('hud-metrics').textContent();
  await holdKey(
    page,
    key,
    (previous) => document.querySelector('[data-testid="hud-metrics"]')?.textContent !== previous,
    before,
    2_000,
  );
}

async function walkToPlace(page, target) {
  const tolerance = 250;
  if (!(await page.evaluate(HUD_BELOW, target.y - 600))) {
    await holdKey(page, 's', HUD_BELOW, target.y - 600, 20_000);
  }
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if (await page.getByTestId('place-action').isEnabled()) return;
    const position = hudPosition(await page.getByTestId('hud-metrics').textContent());
    if (position === null) throw new Error('sin posición confirmada al acercarse al lugar');
    // Primero la altura; después el avance lateral hacia el lugar.
    if (Math.abs(position.y - target.y) > tolerance) {
      await stepKey(page, position.y < target.y ? 's' : 'w');
      continue;
    }
    await stepKey(page, position.x < target.x ? 'd' : 'a');
  }
  throw new Error(
    `la acción contextual no se habilitó: objetivo ${target.x},${target.y}; HUD ${await page.getByTestId('hud-metrics').textContent()}`,
  );
}

/**
 * Pulsa un marcador de la escena Phaser. El canvas se estira al contenedor, así
 * que la coordenada de la escena (unidades de mundo × 0,04 px) se escala al
 * tamaño real del elemento.
 */
async function sceneCanvasBox(canvas) {
  // Un toque absoluto no desplaza la página: el canvas debe estar a la vista.
  await canvas.scrollIntoViewIfNeeded();
  // El canvas termina de escalarse cuando el teléfono asienta su maquetación:
  // se espera a que dos medidas seguidas coincidan para no pulsar en vacío.
  let previous = await canvas.boundingBox();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await sleep(100);
    const next = await canvas.boundingBox();
    if (
      previous !== null &&
      next !== null &&
      previous.width === next.width &&
      previous.height === next.height &&
      previous.x === next.x &&
      previous.y === next.y
    ) {
      return next;
    }
    previous = next;
  }
  return previous;
}

function scenePointOffset(box, point) {
  const sceneWidth = 960;
  const sceneHeight = 640;
  const pixelsPerUnit = 0.04;
  return {
    x: ((point.x * pixelsPerUnit) / sceneWidth) * box.width,
    y: ((point.y * pixelsPerUnit) / sceneHeight) * box.height,
  };
}

async function clickScenePoint(page, canvas, point) {
  const box = await sceneCanvasBox(canvas);
  assert.ok(box !== null, 'el canvas de la escena debe tener caja visible');
  await canvas.click({ position: scenePointOffset(box, point) });
}

/** Igual que `clickScenePoint`, pero con un toque real de pantalla táctil. */
async function tapScenePoint(canvas, point) {
  const box = await sceneCanvasBox(canvas);
  assert.ok(box !== null, 'el canvas de la escena debe tener caja visible');
  // `tap` del localizador usa coordenadas relativas al elemento y desplaza la
  // página si hace falta; el toque absoluto no lo hace.
  await canvas.tap({ position: scenePointOffset(box, point) });
}

/** Pulsa el marcador hasta que la selección muestra el lugar esperado. */
async function selectPlaceInScene(page, canvas, place) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await clickScenePoint(page, canvas, place);
    const selected = await page
      .waitForFunction(
        (name) =>
          document.querySelector('[data-testid="place-selected-name"]')?.textContent === name,
        place.name,
        { timeout: 4_000 },
      )
      .then(() => true)
      .catch(() => false);
    if (selected) return;
  }
  throw new Error(`no se pudo seleccionar ${place.name} en la escena`);
}

async function waitForMovement(network, fromIndex, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = network
      .slice(fromIndex)
      .find((entry) => entry.url.includes('/movement') && entry.method === 'POST');
    if (found !== undefined) {
      return found;
    }
    await sleep(100);
  }
  throw new Error(
    `no llegó ninguna petición de movimiento (${JSON.stringify(network.slice(fromIndex))})`,
  );
}

async function runViewport(browser, viewport, databaseUrl, mailboxBase) {
  const dir = path.join(ARTIFACTS, viewport.name);
  mkdirSync(dir, { recursive: true });
  const network = [];
  const consoleErrors = [];
  // Durante las interrupciones simuladas, el navegador registra errores de red
  // esperados; fuera de esa ventana cualquier error de consola es un fallo.
  let outageConsoleWindow = false;
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    baseURL: WEB_ORIGIN,
    // Los tamaños de móvil del recorrido tienen pantalla táctil real.
    hasTouch: viewport.width < 768,
  });
  const page = await context.newPage();
  page.on('response', (response) => {
    const url = response.url();
    if (url.includes('/auth/') || url.includes('/worlds/') || url.includes('/public/')) {
      const entry = { method: response.request().method(), url, status: response.status() };
      network.push(entry);
      if (response.status() >= 400 && url.includes('/movement')) {
        void response
          .text()
          .then((body) => {
            entry.body = body.slice(0, 500);
          })
          .catch(() => undefined);
      }
    }
  });
  page.on('requestfailed', (request) => {
    if (request.url().includes('/auth/') || request.url().includes('/worlds/')) {
      network.push({
        method: request.method(),
        url: request.url(),
        failed: request.failure()?.errorText ?? 'failed',
      });
    }
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (
      outageConsoleWindow &&
      /net::ERR_(INTERNET_DISCONNECTED|NETWORK|FAILED|ABORTED|CONNECTION_)/.test(text)
    ) {
      return;
    }
    consoleErrors.push(text);
  });
  page.on('pageerror', (error) => consoleErrors.push(String(error)));

  const suffix = `${viewport.width}`;
  const username = `e2e_${suffix}_${RUN_ID}`.replace(/[^A-Za-z0-9_]/g, '').slice(0, 32);
  const email = `${username}@example.test`;

  const step = async (name, fn) => {
    process.stdout.write(`  · ${viewport.name} — ${name}\n`);
    await fn();
    await assertNoHorizontalOverflow(page, name);
    await page.screenshot({
      path: path.join(dir, `${name}.png`),
      fullPage: name !== 'portada' && name !== 'navegacion-cabecera',
    });
  };

  try {
    const publicPaths = [
      '/',
      '/el-juego',
      '/mundo',
      '/novedades',
      '/noticias',
      '/anuncios',
      '/eventos',
      '/comunidad',
      '/comunidad/debates',
      '/sugerencias',
      '/reportar',
      '/estado',
      '/ayuda',
      '/tutoriales',
      '/documentacion',
      '/preguntas-frecuentes',
      '/reglas',
      '/registro',
      '/entrar',
    ];
    for (const pathname of publicPaths) {
      await page.goto(pathname);
      await auditAccessibility(page, pathname);
    }

    await step('portada', async () => {
      await page.goto('/');
      await page.getByText('Tu vida. Tu barrio. Tu historia.').waitFor({ timeout: 20_000 });
      const menu = page.getByRole('button', { name: 'Menú' });
      if (await menu.isVisible()) {
        await menu.click();
      }
      for (const name of ['El juego', 'Mundo', 'Novedades', 'Comunidad', 'Ayuda']) {
        assert.ok(
          (await page.getByRole('link', { name, exact: true }).count()) > 0,
          `la cabecera debe enlazar a ${name}`,
        );
      }
      if (await menu.isVisible()) {
        await menu.click();
      }
    });

    await step('navegacion-cabecera', async () => {
      const menu = page.getByRole('button', { name: 'Menú' });
      if (await menu.isVisible()) {
        await menu.click();
      }
      await page.getByRole('link', { name: 'Crear cuenta', exact: true }).first().click();
      await page.getByTestId('username').waitFor({ timeout: 20_000 });
    });

    await step('secciones-publicas', async () => {
      for (const pathname of publicPaths) {
        await page.goto(pathname);
        await page.locator('main h1').first().waitFor({ timeout: 20_000 });
        const notFound = await page.getByText('Página no encontrada').count();
        assert.equal(notFound, 0, `${pathname} no debe mostrar la página 404`);
        await assertNoHorizontalOverflow(page, pathname);
      }
      await page.goto('/estado');
      await page.getByText('Estado general').waitFor({ timeout: 20_000 });
      await page.goto('/noticias');
      await page
        .getByRole('heading', { name: 'Todas las noticias', exact: true })
        .waitFor({ timeout: 20_000 });
      await page.goto('/anuncios');
      await page
        .getByRole('heading', { name: 'Comunicados activos', exact: true })
        .waitFor({ timeout: 20_000 });
      await page.goto('/eventos');
      await page
        .getByRole('heading', { name: 'Eventos programados', exact: true })
        .waitFor({ timeout: 20_000 });
    });

    await step('anuncio-detalle', async () => {
      await page.goto('/anuncios');
      const link = page.getByRole('link', { name: 'Leer el comunicado' }).first();
      await link.waitFor({ timeout: 20_000 });
      await link.click();
      await page.waitForURL(/\/anuncios\/.+/, { timeout: 20_000 });
      await page.locator('article.article h1').waitFor({ timeout: 20_000 });
      assert.ok(
        new URL(page.url()).pathname.startsWith('/anuncios/'),
        'el detalle del anuncio debe tener URL propia',
      );
    });

    await step('conectividad-portal-publico', async () => {
      const openSiteMenu = async () => {
        const menu = page.getByRole('button', { name: 'Menú' });
        if (!(await menu.isVisible())) return;
        // El menú móvil se cierra en un efecto al cambiar de ruta; espera a que
        // termine antes de decidir si hay que abrirlo.
        await page.waitForFunction(
          () => {
            const button = [...document.querySelectorAll('button')].find(
              (candidate) => candidate.textContent?.trim() === 'Menú',
            );
            return button === undefined || button.getAttribute('aria-expanded') === 'false';
          },
          undefined,
          { timeout: 5_000 },
        );
        await menu.click();
        await page.waitForFunction(
          () =>
            [...document.querySelectorAll('button')].some(
              (candidate) =>
                candidate.textContent?.trim() === 'Menú' &&
                candidate.getAttribute('aria-expanded') === 'true',
            ),
          undefined,
          { timeout: 5_000 },
        );
      };
      const goPublic = async (name) => {
        await openSiteMenu();
        await page.locator('#site-nav').getByRole('link', { name, exact: true }).click();
        await page.locator('main h1').first().waitFor({ timeout: 20_000 });
      };
      await page.goto('/');
      await page.getByText('Tu vida. Tu barrio. Tu historia.').waitFor({ timeout: 20_000 });
      // Precarga en memoria los chunks que se navegarán sin red. El servidor
      // estático de E2E responde `no-store`, así que hay que volver al inicio
      // con navegación interna (sin recargar el documento).
      for (const name of ['El juego', 'Mundo', 'Novedades']) {
        await goPublic(name);
      }
      await page.getByRole('link', { name: 'NÉMESIS CUBA, inicio' }).first().click();
      await page.getByText('Tu vida. Tu barrio. Tu historia.').waitFor({ timeout: 20_000 });
      await page.getByTestId('connectivity-banner').waitFor({ state: 'detached' });

      outageConsoleWindow = true;
      await context.setOffline(true);
      assert.equal(await page.evaluate(() => navigator.onLine), false);
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="connectivity-banner"]')
            ?.getAttribute('data-status') === 'offline',
        undefined,
        { timeout: 10_000 },
      );
      await page.getByText('Sin conexión a Internet').waitFor({ timeout: 10_000 });
      await auditAccessibility(page, 'portal-sin-conexion');

      await goPublic('Mundo');
      assert.match(new URL(page.url()).pathname, /\/mundo/);
      await goPublic('El juego');
      assert.match(new URL(page.url()).pathname, /\/el-juego/);
      await page.getByText('Sin conexión a Internet').waitFor({ timeout: 10_000 });
      await page.getByRole('link', { name: 'NÉMESIS CUBA, inicio' }).first().click();
      await page.getByText('Tu vida. Tu barrio. Tu historia.').waitFor({ timeout: 20_000 });

      await context.setOffline(false);
      await page.getByText('Conexión recuperada').waitFor({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Entendido' }).click();
      await page.getByTestId('connectivity-banner').waitFor({ state: 'detached' });
      outageConsoleWindow = false;
    });

    await step('registro', async () => {
      await page.goto('/registro');
      await page.getByTestId('username').fill(username);
      await page.getByTestId('email').fill(email);
      await page.getByTestId('new-password').fill(PASSWORD);
      await page.getByTestId('confirm-password').fill(PASSWORD);
      await page.getByTestId('accept-terms').check();
      await page.getByTestId('register-submit').click();
      await page
        .getByText('Te enviamos un enlace de verificación. Ábrelo para activar la cuenta.')
        .waitFor({ timeout: 20_000 });
    });

    const token = await mailboxToken(mailboxBase, '/verificar-correo');

    await step('verificacion', async () => {
      await page.goto(`/verificar-correo?token=${encodeURIComponent(token)}`);
      await page.getByText('Correo verificado. Ya puedes entrar.').waitFor({ timeout: 20_000 });
      await page.getByRole('link', { name: 'Ir a entrar' }).click();
      await page.getByTestId('identifier').waitFor({ timeout: 20_000 });
    });

    await step('login', async () => {
      await page.getByTestId('identifier').fill(email);
      await page.getByTestId('password').fill(PASSWORD);
      await page.getByTestId('login-submit').click();
      await page.getByText('Paso 1 · Presentación').waitFor({ timeout: 20_000 });
    });

    await step('crear-personaje', async () => {
      assert.equal(new URL(page.url()).pathname, '/crear-personaje');
      await page.getByText('Continuar', { exact: true }).click();
      await page.getByLabel('Nombre visible').fill('Vecino Costero');
      await page.getByText('Continuar', { exact: true }).click();
      await page.getByRole('button', { name: /Gorra/ }).click();
      await page.getByText('Continuar', { exact: true }).click();
      await page.getByLabel('Territorio de origen').selectOption('cu-la-habana');
      await page.getByLabel('Municipio', { exact: true }).selectOption('cu-la-habana-playa');
      await page.getByText('Continuar', { exact: true }).click();
      await page.getByText('Paso 5 · Resumen').waitFor({ timeout: 20_000 });
      assert.ok((await page.getByText(/Playa, La Habana/).count()) > 0);
      await page.screenshot({
        path: path.join(dir, 'crear-personaje-resumen.png'),
        fullPage: true,
      });
      await page.getByText('Continuar', { exact: true }).click();
      await page.getByText('Paso 6 · Confirmación').waitFor({ timeout: 20_000 });
      await page.getByText('Confirmar y guardar', { exact: true }).click();
      await page.getByText(/Tu historia empieza en Playa, La Habana/).waitFor({ timeout: 20_000 });
      await page.getByText('Entrar al mundo', { exact: true }).click();
      await page.waitForURL(/\/juego/, { timeout: 20_000 });
      await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
      // El runtime canónico monta el mundo al abrir la app Mundo del teléfono.
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-keepalive').waitFor({ timeout: 20_000 });
      const session = await page.evaluate(async () => ({
        status: (await fetch('/auth/session')).status,
        cookie: document.cookie.replace(/=([^;]{6})[^;]*/g, '=$1…'),
      }));
      assert.equal(
        session.status,
        200,
        `la cookie de sesión debe servir tras el login (${JSON.stringify(session)})`,
      );
      await sleep(1200);
      const diagnostic = await page.evaluate(async () => {
        let probe;
        try {
          const world = (await (await fetch('/auth/session')).json()).character.worldId;
          const response = await fetch(`/worlds/${world}/players/me/position`);
          probe = { status: response.status, body: await response.text() };
        } catch (error) {
          probe = { error: String(error) };
        }
        return {
          status: document.querySelector('[data-testid="movement-status"]')?.textContent ?? null,
          canvases: document.querySelectorAll('canvas').length,
          probe,
        };
      });
      console.log(`    diagnóstico: ${JSON.stringify(diagnostic)}`);
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="movement-status"]')
            ?.textContent?.includes('conectado'),
        undefined,
        { timeout: 20_000 },
      );
      const identity = await page.evaluate(async () => {
        const session = await (await fetch('/auth/session')).json();
        return session.character;
      });
      await seedInventory(databaseUrl, identity.worldId, identity.characterId);
      await seedStateProduct(databaseUrl, identity.worldId);
    });

    await step('estado-del-jugador', async () => {
      await page.getByTestId('nav-economy').click();
      await page.getByTestId('economy-app').waitFor({ timeout: 20_000 });
      const wallet = await page.evaluate(async () => {
        const world = (await (await fetch('/auth/session')).json()).character.worldId;
        return fetch(`/worlds/${world}/economy/me`).then((response) => response.json());
      });
      assert.ok(Number.isInteger(wallet.balances.CUP), 'el servidor debe devolver CUP entero');
      assert.ok(
        ((await page.getByTestId('economy-app').textContent())?.length ?? 0) > 20,
        'la cartera debe mostrar contenido real',
      );
      await page.getByTestId('nav-home').click();
    });

    await step('perfil-edicion', async () => {
      await page.goto('/personaje');
      await page.getByTestId('profile-preview').waitFor({ timeout: 20_000 });
      await page.getByTestId('profile-edit').click();
      await assertNoHorizontalOverflow(page, 'editar-perfil');
    });

    await step('mi-personaje', async () => {
      await page.getByTestId('profile-bio-input').fill(`Perfil E2E ${username}`);
      await page.getByTestId('profile-city-input').fill('Santa Clara');
      await page.getByTestId('profile-province-input').fill('Villa Clara');
      await page.getByTestId('profile-occupation-input').fill('mecánico');
      await page.getByTestId('profile-avatar-input').fill('mecanico');
      const cityToggle = page.getByRole('switch', { name: 'Mostrar ciudad' });
      if ((await cityToggle.getAttribute('aria-checked')) === 'true') {
        await cityToggle.click();
      }
      await page.getByTestId('profile-save').click();
      await page.getByTestId('profile-notice').waitFor({ timeout: 20_000 });

      const profile = await page.evaluate(async () => {
        const world = (await (await fetch('/auth/session')).json()).character.worldId;
        return fetch(`/worlds/${world}/players/me/profile`).then((response) => response.json());
      });
      assert.equal(profile.bio, `Perfil E2E ${username}`);
      assert.equal(profile.city, 'Santa Clara');
      assert.equal(profile.province, 'Villa Clara');
      assert.equal(profile.occupation, 'mecánico');
      assert.equal(profile.avatarKey, 'mecanico');
      assert.equal(profile.visibility.city, false, 'la ciudad oculta debe persistir');
      assert.equal(profile.visibility.province, true);
      assert.equal(await page.getByTestId('profile-bio').textContent(), `Perfil E2E ${username}`);
      assert.equal(await page.getByTestId('profile-place').textContent(), 'Villa Clara');
      assert.equal(await page.getByTestId('profile-occupation').textContent(), 'mecánico');

      await page.getByTestId('character-tab-inventory').click();
      await page.waitForFunction(
        () =>
          document.querySelector('[data-testid="inventory-content"]') !== null ||
          document.querySelector('[data-testid="inventory-empty-refresh"]') !== null,
        undefined,
        { timeout: 20_000 },
      );
      const inventory = await page.evaluate(async () => {
        const world = (await (await fetch('/auth/session')).json()).character.worldId;
        return fetch(`/worlds/${world}/players/me/inventory`).then((response) => response.json());
      });
      assert.equal(inventory.items.length, 2, 'el fixture debe tener dos tipos de objeto');
      assert.equal(
        await page.getByTestId('inventory-item').count(),
        inventory.items.length,
        'la UI debe mostrar todos los objetos confirmados',
      );
      assert.ok(
        (await page.getByTestId('inventory-content').textContent())?.includes('Pan'),
        'el inventario debe mostrar el nombre real del producto',
      );
    });

    await step('volver-al-mundo', async () => {
      await page.goto('/juego');
      await page.getByTestId('nav-world').click();
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="movement-status"]')
            ?.textContent?.includes('conectado'),
        undefined,
        { timeout: 20_000 },
      );
    });

    await step('escena-phaser', async () => {
      const canvas = page.locator('.game-canvas canvas');
      await canvas.waitFor({ state: 'visible', timeout: 20_000 });
      await sleep(600);
      const shot = await canvas.screenshot();
      const stats = pixels(shot);
      assert.ok(stats.colors > 5, `el canvas debe tener una escena real (${stats.colors} colores)`);
      assert.ok(stats.orange > 20, 'debe verse el personaje naranja de la escena');
    });

    const neighborhood = await page.evaluate(async () => {
      const world = (await (await fetch('/auth/session')).json()).character.worldId;
      return (await fetch(`/worlds/${world}/neighborhood`)).json();
    });
    const places = neighborhood.places;
    const PLACE_APP_LABELS = {
      economy: 'Economía',
      missions: 'Misiones',
      social: 'Gente',
      chat: 'Mensajes',
      profile: 'Perfil',
    };
    const canvas = page.locator('.game-canvas canvas').first();
    await canvas.waitFor({ state: 'visible', timeout: 20_000 });
    let bodega = null;

    await step('lugares-siete-marcadores', async () => {
      await page.getByTestId('place-panel').waitFor({ timeout: 20_000 });
      assert.equal(places.length, 7, 'el contrato del barrio debe declarar siete lugares');
      assert.equal(
        await page.locator('[data-testid^="place-item-"]').count(),
        7,
        'el teléfono debe ofrecer los siete lugares',
      );
      assert.equal(
        await page.getByTestId('place-hint').count(),
        1,
        'sin lugar seleccionado no debe existir una acción contextual',
      );
      // Selección real en la escena Phaser: se pulsa el marcador de cada lugar
      // y se comprueban su identidad y la aplicación de destino del catálogo.
      for (const place of places) {
        await selectPlaceInScene(page, canvas, place);
        assert.equal(
          await page.getByTestId('place-destination').textContent(),
          `Te lleva a ${PLACE_APP_LABELS[place.app]}`,
          `el marcador de ${place.name} debe anunciar su app de destino`,
        );
        assert.equal(
          await page.getByTestId('place-destination').getAttribute('data-app'),
          place.app,
          `${place.name} debe apuntar a la app canónica`,
        );
        assert.equal(
          await page.getByTestId('place-action').isEnabled(),
          false,
          `fuera del radio, ${place.name} no debe permitir interactuar`,
        );
        // El panel de vecinos y la escena siguen operativos con el lugar elegido.
        assert.equal(
          await page.getByTestId('place-selected-name').textContent(),
          place.name,
          'seleccionar otro lugar no debe perder la selección vigente',
        );
        await page.getByTestId('place-clear').click();
        await page.getByTestId('place-hint').waitFor({ timeout: 5_000 });
      }
      assert.ok(
        (await page.getByTestId('npcs-count').textContent())?.trim() !== '0',
        'el barrio debe seguir mostrando vecinos',
      );
    });

    await step('lugar-fuera-de-alcance', async () => {
      bodega = places.find((place) => place.id === 'bodega-la-esquina');
      assert.ok(bodega !== undefined, 'el contrato del barrio debe incluir la bodega');
      await selectPlaceInScene(page, canvas, bodega);

      await page.getByTestId('place-selected-name').waitFor({ timeout: 10_000 });
      assert.equal(await page.getByTestId('place-selected-name').textContent(), bodega.name);
      assert.equal(
        await page.getByTestId('place-action').isEnabled(),
        false,
        'fuera del radio la interacción física debe estar deshabilitada',
      );
      assert.match(
        (await page.getByTestId('place-proximity').textContent()) ?? '',
        /Fuera de alcance/,
      );
      assert.match(
        (await page.getByTestId('place-proximity-message').textContent()) ?? '',
        /Acércate/,
      );
      // Evidencia: panel contextual y escena fuera del radio.
      await page
        .getByTestId('place-panel')
        .screenshot({ path: path.join(dir, 'lugar-panel-fuera.png') });
      await page
        .locator('.game-panel')
        .screenshot({ path: path.join(dir, 'lugar-barrio-fuera.png') });
    });

    await step('lugar-en-alcance', async () => {
      assert.ok(bodega !== null, 'la bodega debe haberse resuelto antes de caminar');
      // Ruta real por la calle con los controles existentes. No se escribe
      // ninguna coordenada del jugador.
      await walkToPlace(page, { x: bodega.x, y: bodega.y });
      assert.equal(
        await page.getByTestId('place-action').isEnabled(),
        true,
        'la acción debe habilitarse al entrar en el radio',
      );
      assert.match(
        (await page.getByTestId('place-proximity').textContent()) ?? '',
        /Puedes interactuar/,
      );
      assert.match(
        (await page.getByTestId('place-proximity-message').textContent()) ?? '',
        /Estás dentro/,
      );
      assert.match((await page.getByTestId('place-current').textContent()) ?? '', /Bodega/);
      assert.match((await page.getByTestId('hud-location').textContent()) ?? '', /Bodega/);
      // Evidencia: panel contextual y escena dentro del radio.
      await page
        .getByTestId('place-panel')
        .screenshot({ path: path.join(dir, 'lugar-panel-dentro.png') });
      await page
        .locator('.game-panel')
        .screenshot({ path: path.join(dir, 'lugar-barrio-dentro.png') });
      await auditAccessibility(page, 'lugar-en-alcance');
    });

    await step('lugar-al-alejarse', async () => {
      const left = await holdKey(
        page,
        'a',
        () => document.querySelector('[data-testid="place-action"]')?.disabled === true,
        undefined,
        15_000,
      );
      assert.equal(left, true, 'al caminar debe salir del radio del lugar');
      assert.equal(
        await page.getByTestId('place-action').isEnabled(),
        false,
        'al salir del radio la acción debe volver a deshabilitarse',
      );
      assert.match(
        (await page.getByTestId('place-proximity-message').textContent()) ?? '',
        /Acércate/,
      );
      assert.doesNotMatch((await page.getByTestId('hud-location').textContent()) ?? '', /Bodega/);
    });

    await step('lugar-abre-app', async () => {
      assert.ok(bodega !== null, 'la bodega debe estar resuelta');
      await walkToPlace(page, { x: bodega.x, y: bodega.y });
      await page.getByTestId('place-action').click();
      await page.getByTestId('economy-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page
        .getByTestId('economy-app')
        .screenshot({ path: path.join(dir, 'lugar-app-economia.png') });
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-app').waitFor({ state: 'visible', timeout: 20_000 });
    });

    await step('lugar-tactil', async () => {
      if (viewport.width >= 768) {
        // Solo los tamaños de móvil del recorrido simulan pantalla táctil.
        return;
      }
      assert.ok(bodega !== null, 'la bodega debe estar resuelta');
      // Se cierra la selección anterior para probar de verdad el toque.
      await page.getByTestId('place-clear').click();
      await page.getByTestId('place-hint').waitFor({ timeout: 5_000 });
      let touched = false;
      for (let attempt = 0; attempt < 4 && !touched; attempt += 1) {
        await tapScenePoint(canvas, bodega);
        touched = await page
          .waitForFunction(
            (name) =>
              document.querySelector('[data-testid="place-selected-name"]')?.textContent === name,
            bodega.name,
            { timeout: 4_000 },
          )
          .then(() => true)
          .catch(() => false);
      }
      assert.equal(touched, true, 'el toque en el marcador debe seleccionar el lugar');
      assert.equal(await page.getByTestId('place-selected-name').textContent(), bodega.name);
      // Un vecino seleccionado no debe borrar el lugar elegido.
      const firstNpc = page.locator('[data-testid^="npc-"]').first();
      await firstNpc.click();
      await page.getByTestId('npc-detail').waitFor({ timeout: 10_000 });
      assert.equal(await page.getByTestId('place-selected-name').textContent(), bodega.name);
      // Y el control táctil de movimiento sigue confirmando con el servidor.
      const before = hudPosition(await page.getByTestId('hud-metrics').textContent());
      const from = network.length;
      await page.getByTestId('touch-west').click();
      const response = await waitForMovement(network, from);
      assert.equal(response.status, 200, 'el control táctil debe confirmar el movimiento');
      await page.waitForFunction(
        (x) => {
          const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
          const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
          return match !== null && Number(match[1]) < x;
        },
        before?.x ?? 0,
        { timeout: 20_000 },
      );
      assert.ok(
        (await page.locator('[data-testid^="npc-"]').count()) > 0,
        'los vecinos deben seguir listados después del movimiento táctil',
      );
    });
    const beforeKeyboard = hudPosition(await page.getByTestId('hud-metrics').textContent());
    await step('teclado-movimiento', async () => {
      const from = network.length;
      await page.keyboard.down('d');
      const response = await waitForMovement(network, from);
      await page.keyboard.up('d');
      assert.equal(response.status, 200, 'el movimiento debe confirmarse con 200');
      await page.waitForFunction(
        (x) => {
          const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
          const match = /\((-?\d+),/.exec(text);
          return match !== null && Number(match[1]) > x;
        },
        beforeKeyboard?.x ?? 0,
        { timeout: 20_000 },
      );
    });

    const beforeTouch = hudPosition(await page.getByTestId('hud-metrics').textContent());
    await step('tactil-movimiento', async () => {
      await sleep(350);
      // El HUD debe haber terminado de drenar la cola del teclado.
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="movement-status"]')
            ?.textContent?.includes('conectado'),
        undefined,
        { timeout: 20_000 },
      );
      // El teclado acaba de avanzar hacia el este: volver al oeste recorre
      // una casilla ya confirmada y no genera respuestas 422 esperadas.
      const from = network.length;
      await page.getByTestId('touch-west').click();
      const response = await waitForMovement(network, from);
      assert.equal(response.status, 200);
      await page.waitForFunction(
        (x) => {
          const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
          const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
          return match !== null && Number(match[1]) < x;
        },
        beforeTouch?.x ?? 0,
        { timeout: 20_000 },
      );
    });

    const beforeReload = hudPosition(await page.getByTestId('hud-metrics').textContent());

    await step('recarga-y-persistencia', async () => {
      await page.reload();
      await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-keepalive').waitFor({ timeout: 20_000 });
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="movement-status"]')
            ?.textContent?.includes('conectado'),
        undefined,
        { timeout: 20_000 },
      );
      const authoritative = await page.evaluate(async () => {
        const world = (await (await fetch('/auth/session')).json()).character.worldId;
        const response = await fetch(`/worlds/${world}/players/me/position`);
        return { status: response.status, body: await response.json() };
      });
      assert.equal(authoritative.status, 200);
      const hud = hudPosition(await page.getByTestId('hud-metrics').textContent());
      assert.deepEqual(hud, { x: authoritative.body.x, y: authoritative.body.y });
      assert.deepEqual(hud, beforeReload, 'la posición confirmada sobrevive a la recarga');
    });

    await step('notificaciones', async () => {
      await page.getByTestId('phone-bell').click();
      await page.getByTestId('notifications-app').waitFor({ timeout: 10_000 });
      await auditAccessibility(page, 'bandeja de avisos');
      await page.getByTestId('nav-home').click();
      await page.getByTestId('quick-inventory').click();
      await page.getByTestId('inventory-app').waitFor({ timeout: 10_000 });
      await page.getByTestId('nav-home').click();
      await page.getByTestId('quick-missions').click();
      const missions = page.getByRole('region', { name: 'Misiones', exact: true });
      await missions.waitFor({ timeout: 10_000 });
      await missions.focus();
      assert.ok(
        await missions.evaluate((el) => el === document.activeElement && el.tabIndex === 0),
      );
      await auditAccessibility(page, 'misiones');
      await page.getByTestId('nav-home').click();
      await page.getByTestId('quick-chat').click();
      await page.getByTestId('chat-app').waitFor({ timeout: 10_000 });
      await page.getByTestId('nav-home').click();
      await page.getByTestId('nav-economy').click();
      await page.getByTestId('economy-app').waitFor({ timeout: 10_000 });
      await page.getByTestId('nav-home').click();
    });

    await step('conectividad-inicio', async () => {
      const readyResponse = page.waitForResponse(
        (response) => new URL(response.url()).pathname === '/ready',
        { timeout: 20_000 },
      );
      await page.reload();
      await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
      assert.equal((await readyResponse).status(), 200);
      assert.equal(await page.evaluate(() => navigator.onLine), true);
      assert.equal(await page.getByTestId('connectivity-banner').count(), 0);
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-keepalive').waitFor({ timeout: 20_000 });
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="movement-status"]')
            ?.textContent?.includes('conectado'),
        undefined,
        { timeout: 20_000 },
      );
      assert.equal(await page.getByTestId('connectivity-banner').count(), 0);
    });

    await step('conectividad-economia-offline', async () => {
      await page.getByTestId('nav-economy').click();
      await page.getByTestId('economy-app').waitFor({ timeout: 20_000 });
      await page.getByRole('tab', { name: 'bodega' }).click();
      await page.getByRole('button', { name: 'Comprar' }).first().waitFor({ timeout: 20_000 });
      const walletBefore = await page.locator('.wallet-hero h2').textContent();
      await page.evaluate(() => {
        window.__nemesisConnectivityMarker = 'alive';
      });

      outageConsoleWindow = true;
      await context.setOffline(true);
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="connectivity-banner"]')
            ?.getAttribute('data-status') === 'offline',
        undefined,
        { timeout: 10_000 },
      );
      await page.getByText(/Última respuesta real del servidor/).waitFor({ timeout: 10_000 });
      assert.equal(await page.locator('.wallet-hero h2').textContent(), walletBefore);

      await page.getByRole('button', { name: 'Comprar' }).first().click();
      await page.getByText('No se pudo contactar con el servidor.').waitFor({ timeout: 10_000 });
      assert.equal(await page.locator('.inline-notice').count(), 0);
      assert.equal(await page.locator('.wallet-hero h2').textContent(), walletBefore);
    });

    await step('conectividad-navegacion-degradada', async () => {
      await page.getByTestId('nav-home').click();
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-app').waitFor({ state: 'visible', timeout: 10_000 });
      await page.locator('.game-canvas canvas').waitFor({ state: 'visible', timeout: 10_000 });
      await page.getByTestId('nav-home').click();
      await page.getByTestId('nav-economy').click();
      await page.getByTestId('economy-app').waitFor({ timeout: 10_000 });
      await page.getByText('Sin conexión a Internet').waitFor({ timeout: 10_000 });
      await page.getByTestId('nav-home').click();

      await context.setOffline(false);
      await page.getByText('Conexión recuperada').waitFor({ timeout: 20_000 });
      assert.equal(await page.getByText('Conexión recuperada').count(), 1);
      assert.equal(await page.evaluate(() => window.__nemesisConnectivityMarker), 'alive');
      await page.getByRole('button', { name: 'Entendido' }).click();
      await page.getByTestId('connectivity-banner').waitFor({ state: 'detached' });
      await sleep(400);
      assert.equal(await page.getByTestId('connectivity-banner').count(), 0);
      outageConsoleWindow = false;
    });

    await step('conectividad-servidor-no-disponible', async () => {
      let readyAttempts = 0;
      const abortReady = (route) => {
        readyAttempts += 1;
        return route.abort('failed');
      };
      await page.route('**/ready', abortReady);
      outageConsoleWindow = true;
      // El navegador sigue conectado; la API no responde.
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="connectivity-banner"]')
            ?.getAttribute('data-status') === 'server_unavailable',
        undefined,
        { timeout: 10_000 },
      );
      assert.equal(await page.evaluate(() => navigator.onLine), true);
      await page.getByText('Servicios de NÉMESIS CUBA no disponibles').waitFor({ timeout: 10_000 });
      await page.getByText(/El problema está en los servicios/).waitFor({ timeout: 10_000 });
      await auditAccessibility(page, 'servidor-no-disponible');

      // Varios intentos con backoff, sin ráfaga de sondeos.
      await sleep(3_600);
      assert.ok(
        readyAttempts >= 3 && readyAttempts <= 5,
        `se esperaban entre 3 y 5 intentos de /ready, hubo ${readyAttempts}`,
      );

      await page.unroute('**/ready', abortReady);
      await page.getByRole('button', { name: 'Reintentar' }).click();
      await page.getByText('Conexión recuperada').waitFor({ timeout: 20_000 });
      assert.equal(await page.getByText('Conexión recuperada').count(), 1);
      await page.getByRole('button', { name: 'Entendido' }).click();
      await page.getByTestId('connectivity-banner').waitFor({ state: 'detached' });
      await sleep(400);
      assert.equal(await page.getByTestId('connectivity-banner').count(), 0);
      assert.equal(await page.evaluate(() => window.__nemesisConnectivityMarker), 'alive');
      outageConsoleWindow = false;
    });

    await step('logout', async () => {
      await page.getByTestId('logout-button').click();
      await page.getByTestId('identifier').waitFor({ timeout: 20_000 });
      const after = await page.evaluate(async () => (await fetch('/auth/session')).status);
      assert.equal(after, 401, 'la sesión revocada ya no es válida');
    });

    await step('recuperacion-contrasena', async () => {
      await page.goto('/recuperar');
      await page.getByTestId('forgot-email').fill(email);
      await page.getByTestId('forgot-submit').click();
      await page
        .getByText('Si el correo existe, recibirás un enlace para restablecer la contraseña.')
        .waitFor({ timeout: 20_000 });
      const token = await mailboxToken(mailboxBase, '/restablecer');
      await page.goto(`/restablecer?token=${encodeURIComponent(token)}`);
      await page.getByTestId('reset-password').fill(NEW_PASSWORD);
      await page.getByTestId('reset-confirm').fill(NEW_PASSWORD);
      await page.getByTestId('reset-submit').click();
      await page.waitForURL(/\/entrar\?reset=1/, { timeout: 20_000 });
      await page.getByText('Contraseña actualizada. Entra con la nueva.').waitFor();
      await page.getByTestId('identifier').fill(email);
      await page.getByTestId('password').fill(NEW_PASSWORD);
      await page.getByTestId('login-submit').click();
      await page.waitForURL(/\/juego/, { timeout: 20_000 });
    });

    await step('conectividad-sesion-caducida', async () => {
      await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
      await page.getByTestId('nav-home').waitFor({ timeout: 20_000 });
      await page.evaluate(() => {
        window.__nemesisSessionMarker = 'alive';
      });
      outageConsoleWindow = true;
      await context.setOffline(true);
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="connectivity-banner"]')
            ?.getAttribute('data-status') === 'offline',
        undefined,
        { timeout: 10_000 },
      );
      // La sesión caduca mientras no hay conexión: se elimina solo la cookie de sesión.
      const cookies = await context.cookies();
      assert.ok(
        cookies.some((cookie) => cookie.name === '__Host-nemesis_session'),
        'la cookie de sesión debe existir antes de caducar',
      );
      await context.clearCookies({ name: '__Host-nemesis_session' });
      await context.setOffline(false);
      await page.getByText('Conexión recuperada').waitFor({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Entendido' }).click();
      await page.getByTestId('connectivity-banner').waitFor({ state: 'detached' });

      // Al recuperar la red, el teléfono sincroniza su bandeja: la sesión ya no
      // existe, la API responde 401 y el flujo de autenticación existente pide
      // entrar sin recargar la aplicación.
      await page.getByTestId('identifier').waitFor({ timeout: 20_000 });
      assert.ok(new URL(page.url()).pathname.startsWith('/entrar'));
      assert.equal(await page.evaluate(() => window.__nemesisSessionMarker), 'alive');
      outageConsoleWindow = false;
    });

    await step('ruta-protegida-sin-sesion', async () => {
      await page.goto('/juego');
      await page.getByTestId('identifier').waitFor({ timeout: 20_000 });
      assert.ok(new URL(page.url()).pathname.startsWith('/entrar'));
    });

    writeFileSync(
      path.join(dir, 'network.json'),
      JSON.stringify({ viewport, username, network, consoleErrors }, null, 2),
    );
    // Los 401 de `GET /auth/session` antes de entrar y tras el cierre son
    // esperados; cualquier otro error de consola es un fallo real.
    const unexpected = consoleErrors.filter((message) => !/status of 401/.test(message));
    assert.equal(unexpected.length, 0, `errores de consola: ${unexpected.join(' | ')}`);
    await context.close();
    return network;
  } catch (error) {
    writeFileSync(
      path.join(dir, 'failure.json'),
      JSON.stringify(
        { viewport, username, network, consoleErrors, error: String(error.message) },
        null,
        2,
      ),
    );
    throw error;
  }
}

async function launchBrowser() {
  const args = [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ];
  try {
    return await chromium.launch({ args });
  } catch {
    console.log('Chromium no disponible; instalando navegador de Playwright…');
    const install = spawnSync('npx', ['playwright', 'install', '--with-deps', 'chromium'], {
      cwd: REPO_ROOT,
      stdio: 'inherit',
      env: process.env,
    });
    if (install.status !== 0) {
      throw new Error('no se pudo instalar Chromium para Playwright');
    }
    return chromium.launch({ args });
  }
}

async function main() {
  console.log(`E2E ${RUN_ID}`);
  mkdirSync(ARTIFACTS, { recursive: true });
  WEB_PORT = Number(process.env['E2E_WEB_PORT'] ?? (await freePort()));
  API_PORT = Number(process.env['E2E_API_PORT'] ?? (await freePort()));
  WEB_ORIGIN = `http://localhost:${WEB_PORT}`;

  const dist = path.join(REPO_ROOT, 'apps', 'web', 'dist', 'index.html');
  if (!existsSync(dist)) {
    throw new Error('falta apps/web/dist: ejecuta `npm run build` antes del E2E');
  }

  const migrationsDir = path.join(REPO_ROOT, 'db', 'migrations');
  const files = loadMigrations(migrationsDir);

  let server = null;
  let adminUrl = process.env['NEMESIS_TEST_PG_URL'] ?? '';
  if (adminUrl === '') {
    server = await startPostgres({ database: `e2e_admin_${RUN_ID}` });
    adminUrl = connectionString(server, 'postgres');
  }
  console.log(`PostgreSQL: ${server?.version ?? adminUrl.replace(/:[^:@/]+@/, ':***@')}`);

  const databaseName = `e2e_${RUN_ID}`;
  const databaseUrl = await freshDatabase(adminUrl, databaseName);
  const pool = createPgPool({ connectionString: databaseUrl, maxConnections: 2 });
  const client = await pool.connect();
  try {
    await runMigrations(sqlClientFrom(client), files);
  } finally {
    client.release();
  }
  await pool.end();

  const seed = spawnSync(
    process.execPath,
    ['--experimental-strip-types', 'tools/content/seed-editorial.ts'],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: databaseUrl },
    },
  );
  if (seed.status !== 0) {
    throw new Error(`no se pudo sembrar el CMS editorial: ${seed.stderr}`);
  }
  console.log(seed.stdout.trim());

  const apiLog = path.join(ARTIFACTS, 'api.log');
  const api = spawn('node', ['services/api/dist/server.js'], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(API_PORT),
      DATABASE_URL: databaseUrl,
      APP_ORIGIN: WEB_ORIGIN,
      MAIL_TRANSPORT: 'capture',
      MIGRATIONS_DIR: migrationsDir,
      SESSION_TTL_MS: String(60 * 60 * 1_000),
    },
  });
  let apiOutput = '';
  api.stdout.on('data', (chunk) => {
    apiOutput += String(chunk);
  });
  api.stderr.on('data', (chunk) => {
    apiOutput += String(chunk);
  });

  let web = null;
  let browser = null;
  try {
    await waitForHttp(`http://127.0.0.1:${API_PORT}/health`);
    const kernel = await fetch(`http://127.0.0.1:${API_PORT}/health/kernel`).then((response) =>
      response.json(),
    );
    if (kernel.state !== 'READY') {
      throw new Error(`kernel no listo: ${JSON.stringify(kernel)}`);
    }
    const notReady = kernel.modules.filter((module) => module.status !== 'READY');
    if (notReady.length > 0) {
      throw new Error(`módulos no listos: ${JSON.stringify(notReady)}`);
    }
    // El servidor estático debe arrancar después de la API para poder proxear.
    web = await serveStaticWithApi(path.join(REPO_ROOT, 'apps', 'web', 'dist'), API_PORT, WEB_PORT);
    await waitForHttp(`${WEB_ORIGIN}/`);
    writeFileSync(apiLog, apiOutput);

    browser = await launchBrowser();
    for (const viewport of VIEWPORTS) {
      console.log(`\n▶ ${viewport.name}`);
      await runViewport(browser, viewport, databaseUrl, WEB_ORIGIN);
    }

    writeFileSync(
      path.join(ARTIFACTS, 'summary.json'),
      JSON.stringify({ runId: RUN_ID, viewports: VIEWPORTS.map((v) => v.name) }, null, 2),
    );
    console.log(`\nArtefactos: ${ARTIFACTS}`);
    console.log('RESULTADO: E2E OK');
    process.exitCode = 0;
  } catch (error) {
    writeFileSync(apiLog, apiOutput);
    console.error(`\nRESULTADO: E2E FALLÓ — ${error.message}`);
    console.error(`Artefactos y log de API: ${ARTIFACTS}`);
    process.exitCode = 1;
  } finally {
    if (browser !== null) {
      await browser.close().catch(() => undefined);
    }
    if (web !== null) {
      await new Promise((resolve) => web.close(resolve));
    }
    if (api.exitCode === null) {
      const exited = new Promise((resolve) => api.once('exit', resolve));
      api.kill('SIGTERM');
      await Promise.race([exited, sleep(5_000)]);
      if (api.exitCode === null) {
        api.kill('SIGKILL');
      }
    }
    if (server !== null) {
      await server.stop().catch(() => undefined);
    }
  }
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exitCode = 2;
});
