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
/* global document */
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IdentityStore, hashPassword } from '../../services/api/dist/auth.js';
import { PNG } from 'pngjs';
import { runTwoPlayer } from './two-player.mjs';
import { chromium } from 'playwright';
import {
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import {
  labDatabaseUrl as connectionString,
  startPostgres,
} from '../runtime-hardening-pg17/lib/pg.mjs';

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

/** Phaser lee el teclado por fotograma y limita las intenciones a una cada
 * 180 ms. No soltar la tecla hasta observar el POST de esa dirección. */
async function stepKey(page, key, timeoutMs = 5_000) {
  const direction = { w: 'north', s: 'south', a: 'west', d: 'east' }[key];
  let request;
  try {
    [request] = await Promise.all([
      page.waitForRequest(
        (req) =>
          req.method() === 'POST' &&
          req.url().endsWith('/players/me/movement') &&
          req.postDataJSON().direction === direction,
        { timeout: timeoutMs },
      ),
      page.keyboard.down(key),
    ]);
  } finally {
    await page.keyboard.up(key);
  }
  const response = await request.response();
  assert.equal(response?.status(), 200, `movimiento ${direction} no confirmado`);
  const { sequence } = request.postDataJSON();
  await page.waitForFunction(
    (expected) => {
      const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
      const match = /seq (\d+)/.exec(text);
      return match !== null && Number(match[1]) >= expected;
    },
    sequence,
    { timeout: timeoutMs },
  );
}

/** Aproximación con el teclado real, sin escribir coordenadas. Al volver a la
 * bodega no hay que bajar otra vez si ya estamos a la altura de su entrada. */
async function walkToPlace(page, target) {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if (await page.getByTestId('place-action').isEnabled()) return;
    const position = hudPosition(await page.getByTestId('hud-metrics').textContent());
    if (position === null) throw new Error('sin posición confirmada al acercarse al lugar');
    const dx = target.x - position.x;
    const dy = target.y - position.y;
    // La fachada termina 500 unidades al norte de la entrada. Bajar primero
    // por la calle oeste y dejar margen antes de avanzar hacia el este.
    const vertical = dy > 400 || Math.abs(dy) >= Math.abs(dx);
    const key = vertical ? (dy > 0 ? 's' : 'w') : dx > 0 ? 'd' : 'a';
    await stepKey(page, key);
  }
  assert.equal(
    await page.getByTestId('place-action').isEnabled(),
    true,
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

async function seedFoodForCharacter(databaseUrl, worldId, characterId, productId, units) {
  const pool = createPgPool({
    connectionString: databaseUrl,
    maxConnections: 1,
    applicationName: 'e2e-food-seed',
  });
  try {
    await pool.query(
      `INSERT INTO economy_inventory (world_id, owner_kind, owner_id, product_id, units)
       VALUES ($1, 'character', $2, $3, $4)
       ON CONFLICT (world_id, owner_kind, owner_id, product_id)
       DO UPDATE SET units = $4, version = economy_inventory.version + 1, updated_at = now()`,
      [worldId, characterId, productId, units],
    );
    // Deja la saciedad a la mitad para observar el efecto del alimento.
    await pool.query(
      `INSERT INTO game_character_life (world_id, character_id, energy, hunger, last_applied_ms)
       VALUES ($1, $2, 50, 50, $3)
       ON CONFLICT (world_id, character_id)
       DO UPDATE SET energy = 50, hunger = 50, last_applied_ms = $3`,
      [worldId, characterId, Date.now()],
    );
  } finally {
    await pool.end();
  }
}

async function runViewport(browser, viewport, databaseUrl, mailboxBase, senderSession, peerId) {
  const dir = path.join(ARTIFACTS, viewport.name);
  mkdirSync(dir, { recursive: true });
  const network = [];
  const consoleErrors = [];
  let testingOutage = false;
  const outageGetUrls = new Set();
  const expectedOutageUrl = (url) => outageGetUrls.has(url) || outageGetUrls.has(url.split('?')[0]);
  const outageGets = new Map(),
    outageConsole = new Map();
  let anonymous = true;
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    baseURL: WEB_ORIGIN,
    // Los tamaños de móvil del recorrido tienen pantalla táctil real.
    hasTouch: viewport.width < 768,
  });
  const page = await context.newPage();
  const guestProbes = new WeakSet();
  let guest401 = 0;
  page.on('request', (request) => {
    if (anonymous && request.method() === 'GET' && request.url() === WEB_ORIGIN + '/auth/session')
      guestProbes.add(request);
  });
  page.on('response', (response) => {
    if (response.url() === WEB_ORIGIN + '/auth/session' && response.status() === 401) {
      if (guestProbes.has(response.request())) guest401++;
      else consoleErrors.push('401 en una lectura de sesión iniciada con autenticación');
    }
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
    if (request.failure()?.errorText === 'net::ERR_INTERNET_DISCONNECTED') {
      const url = request.url();
      if (testingOutage && request.method() === 'GET' && expectedOutageUrl(url)) {
        outageGets.set(url, (outageGets.get(url) ?? 0) + 1);
      } else {
        consoleErrors.push(`Desconexión imprevista: ${request.method()} ${url}`);
      }
    }
    if (request.url().includes('/auth/') || request.url().includes('/worlds/')) {
      network.push({
        method: request.method(),
        url: request.url(),
        failed: request.failure()?.errorText ?? 'failed',
      });
    }
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      const url = message.location().url;
      if (
        guest401 > 0 &&
        url === WEB_ORIGIN + '/auth/session' &&
        /^Failed to load resource: the server responded with a status of 401\b/.test(message.text())
      ) {
        guest401--;
        return;
      }
      if (testingOutage && message.text().includes('net::ERR_INTERNET_DISCONNECTED')) {
        const ws = /^WebSocket connection to '([^']+)' failed:/.exec(message.text());
        if (ws?.[1]) {
          const target = new URL(ws[1]);
          if (
            target.origin === WEB_ORIGIN.replace(/^http/, 'ws') &&
            target.pathname === '/ws/presence'
          ) {
            network.push({ url: target.href, failed: 'expected presence outage' });
            return;
          }
        }
      }
      if (
        testingOutage &&
        message.text() === 'Failed to load resource: net::ERR_INTERNET_DISCONNECTED' &&
        expectedOutageUrl(url)
      ) {
        outageConsole.set(url, (outageConsole.get(url) ?? 0) + 1);
        network.push({ url, failed: 'expected test outage' });
      } else {
        consoleErrors.push(`${message.text()} (${url})`);
      }
    }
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
      anonymous = false;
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
      const sessionStatus = await page.evaluate(async () => (await fetch('/auth/session')).status);
      assert.equal(sessionStatus, 200, 'la sesión debe servir tras el login');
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
    });

    await step('alimentacion', async () => {
      const readPercent = async (testId) => {
        await page.waitForFunction(
          (id) => /^\d+%$/.test(document.querySelector(`[data-testid="${id}"]`)?.textContent ?? ''),
          testId,
          { timeout: 20_000 },
        );
        const text = (await page.getByTestId(testId).textContent()) ?? '';
        return Number(text.replace('%', ''));
      };

      const session = await page.evaluate(async () => (await fetch('/auth/session')).json());
      const worldId = session.character.worldId;
      const characterId = session.character.characterId;
      await seedFoodForCharacter(databaseUrl, worldId, characterId, 'pan', 3);

      await page.getByTestId('nav-home').click();
      await page.getByTestId('home-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.waitForFunction(
        () => document.querySelector('[data-testid=home-satiety]')?.textContent === '50%',
        undefined,
        { timeout: 20000 },
      );
      const homeSatiety = await readPercent('home-satiety');
      assert.ok(Number.isFinite(homeSatiety), 'el HUD debe mostrar la saciedad');

      await page.getByTestId('quick-inventory').click();
      await page.getByTestId('inventory-app').waitFor({ state: 'visible', timeout: 20_000 });
      const item = page.getByTestId('inventory-item-pan');
      await item.waitFor({ state: 'visible', timeout: 20_000 });
      const itemText = (await item.textContent()) ?? '';
      assert.match(itemText, /\+12 saciedad/, 'debe explicar el efecto del alimento');
      assert.equal(
        await item.getByText('3 u', { exact: true }).isVisible(),
        true,
        'debe mostrar las unidades poseídas',
      );

      const [mealResponse] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().endsWith('/players/me/eat') && r.request().method() === 'POST',
        ),
        page.getByTestId('eat-pan').click(),
      ]);
      assert.ok(mealResponse.ok());
      const meal = await mealResponse.json();
      await page.getByTestId('inventory-notice').waitFor({ state: 'visible', timeout: 20_000 });
      const notice = (await page.getByTestId('inventory-notice').textContent()) ?? '';
      assert.match(notice, /Comiste/, 'debe confirmar el consumo');
      assert.match(notice, /\+12 saciedad/, 'la saciedad sube según el catálogo');
      const satietyAfter = await readPercent('inventory-satiety');
      assert.equal(satietyAfter, Math.round(meal.life.hunger));
      assert.ok(
        satietyAfter > homeSatiety,
        `la saciedad debe subir (${homeSatiety}→${satietyAfter})`,
      );
      assert.equal(
        await item.getByText('2 u', { exact: true }).isVisible(),
        true,
        'el inventario baja exactamente una unidad',
      );

      await page.getByTestId('nav-home').click();
      await page.getByTestId('home-app').waitFor({ state: 'visible', timeout: 20_000 });
      const homeAfter = await readPercent('home-satiety');
      assert.ok(
        Math.abs(homeAfter - satietyAfter) <= 1,
        `el HUD del barrio refleja el estado actualizado (${satietyAfter}→${homeAfter})`,
      );
      assert.ok(
        network.some(
          (entry) =>
            entry.method === 'POST' &&
            entry.url.includes('/players/me/eat') &&
            entry.status === 200,
        ),
        'el teléfono debe llamar a la API real de alimentación',
      );
    });

    const peerHeaders = {
      cookie: `__Host-nemesis_session=${senderSession.token}; __Host-nemesis_csrf=${senderSession.csrfToken}`,
      origin: WEB_ORIGIN,
      'x-csrf-token': senderSession.csrfToken,
      'idempotency-key': crypto.randomUUID(),
    };
    await step('instituciones', async () => {
      await page.getByTestId('nav-home').click();
      await page.getByTestId('home-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByTestId('quick-institutions').click();
      await page.getByTestId('institutions-app').waitFor({ state: 'visible', timeout: 20_000 });

      const name = `Inst ${viewport.name}`;
      await page.getByTestId('institutions-create-toggle').click();
      await page.getByTestId('institution-kind').selectOption('community');
      await page.getByTestId('institution-name').fill(name);
      await page.getByTestId('institution-submit').click();
      await page.getByTestId('institution-detail').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByTestId('institution-members').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByText(name).first().waitFor({ timeout: 20_000 });

      const captureInstitution = async (file, target) => {
        await target.scrollIntoViewIfNeeded();
        await target.waitFor({ state: 'visible' });
        await page.screenshot({ path: path.join(dir, file + '.png') });
      };
      await captureInstitution(
        'instituciones-detalle',
        page.getByTestId('institution-detail').getByRole('heading', { name, exact: true }),
      );
      const p = '/worlds/nemesis-cuba/player-institutions';
      const peerGet = async (path) => {
        const r = await fetch(WEB_ORIGIN + path, { headers: peerHeaders });
        assert.equal(r.status, 200, path);
        return r.json();
      };
      const npc = await peerGet('/worlds/nemesis-cuba/institutions');
      assert.ok(npc.items.length > 0);
      await peerGet('/worlds/nemesis-cuba/institutions/' + npc.items[0].institutionId);
      await page.getByTestId('institution-invite-id').fill(peerId);
      await page.getByTestId('institution-invite-role').selectOption('member');
      await page.getByTestId('institution-invite-submit').click();
      await page.getByText(/Invitación enviada a/).waitFor();
      await captureInstitution('instituciones-invitacion', page.getByText(/Invitación enviada a/));
      const inbox = await peerGet(p + '/me/invitations');
      const invite = inbox.items.find((i) => i.institutionName === name);
      assert.ok(invite);
      const accepted = await fetch(
        WEB_ORIGIN + p + '/me/invitations/' + invite.invitationId + '/accept',
        { method: 'POST', headers: peerHeaders },
      );
      assert.equal(accepted.status, 200);
      assert.equal((await accepted.json()).membership.characterId, peerId);
      const roster = await peerGet(p + '/' + invite.institutionId + '/members');
      assert.equal(roster.items.length, 2);
      for (const [headers, expected] of [
        [{ ...peerHeaders, 'x-csrf-token': 'invalid' }, 'invalid_csrf'],
        [{ ...peerHeaders, origin: 'https://invalid.example' }, 'forbidden_origin'],
      ]) {
        const denied = await fetch(WEB_ORIGIN + p + '/' + invite.institutionId + '/archive', {
          method: 'POST',
          headers,
        });
        assert.equal(denied.status, 403);
        assert.equal((await denied.json()).error, expected);
      }
      await page.getByTestId('institutions-tab-directory').click();
      await page.getByTestId('institution-card').first().waitFor({ timeout: 20_000 });
      assert.ok(
        network.some(
          (entry) =>
            entry.method === 'POST' &&
            entry.url.endsWith('/player-institutions') &&
            entry.status === 201,
        ),
        'el teléfono debe fundar la institución contra la API real',
      );

      const card = page
        .getByTestId('institution-card')
        .filter({ has: page.getByText(name, { exact: true }) });
      await captureInstitution('instituciones-directorio', card);
      await card.click();
      const rosterView = page.getByTestId('institution-members');
      await rosterView.locator('li').nth(1).waitFor();
      assert.equal(await rosterView.locator('li').count(), 2);
      assert.equal(await page.getByTestId('institution-member-count').textContent(), '2');
      await captureInstitution('instituciones-aceptacion-padron', rosterView);
    });

    await page.getByTestId('nav-world').click();
    await page.getByTestId('world-app').waitFor({ state: 'visible', timeout: 20_000 });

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

    await step('notificacion-social', async () => {
      const target = await page.evaluate(async () => {
        const session = await (await fetch('/auth/session')).json();
        return { world: session.character.worldId, characterId: session.character.characterId };
      });
      const created = await fetch(
        `http://127.0.0.1:${API_PORT}/worlds/${target.world}/players/me/friend-requests`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            cookie: `__Host-nemesis_session=${senderSession.token}; __Host-nemesis_csrf=${senderSession.csrfToken}`,
            'x-csrf-token': senderSession.csrfToken,
            origin: WEB_ORIGIN,
          },
          body: JSON.stringify({
            targetId: target.characterId,
            message: 'Solicitud E2E de notificaciones',
          }),
        },
      );
      assert.equal(
        created.status,
        201,
        `la solicitud debe crearse: ${created.status} ${await created.text()}`,
      );

      await page.getByTestId('notification-badge').waitFor({ timeout: 30_000 });
      const badge = await page.getByTestId('notification-badge').textContent();
      assert.ok(Number(badge) >= 1, 'el badge debe mostrar no leídas');
      await page.getByTestId('phone-bell').click();
      await page.getByTestId('notifications-app').waitFor({ timeout: 10_000 });
      await page
        .getByRole('button', { name: /No leída: Nueva solicitud de amistad/ })
        .waitFor({ timeout: 10_000 });
      await page.getByRole('button', { name: /No leída: Nueva solicitud de amistad/ }).click();
      await page.getByRole('button', { name: 'Abrir elemento de origen' }).waitFor();
      await page.getByRole('button', { name: 'Abrir elemento de origen' }).click();
      await page.getByTestId('social-tab-solicitudes').click();
      const accept = page.getByRole('button', { name: 'Aceptar', exact: true });
      await accept.click();
      await accept.waitFor({ state: 'detached' });
      await page.getByTestId('phone-bell').click();
      await page.waitForFunction(
        () => document.querySelector('[data-testid="notification-badge"]') === null,
        undefined,
        { timeout: 10_000 },
      );
      await page.getByTestId('nav-home').click();

      const [unread] = await Promise.all([
        page.waitForResponse((r) => r.ok() && r.url().endsWith('/notifications/unread-count')),
        page.reload(),
      ]);
      assert.equal((await unread.json()).count, 0, 'el servidor debe conservar la lectura');
      await page.getByTestId('session-user').waitFor({ timeout: 20_000 });

      await page.getByTestId('phone-bell').click();
      await page
        .locator('[data-testid="notification-list"]')
        .getByText('Nueva solicitud de amistad')
        .waitFor({ timeout: 10_000 });
      assert.equal(
        await page.locator('[data-testid="notification-badge"]').count(),
        0,
        'la lectura persiste tras recargar',
      );
      const [archived] = await Promise.all([
        page.waitForResponse(
          (r) =>
            r.request().method() === 'POST' &&
            /\/notifications\/[^/]+\/archive$/.test(new URL(r.url()).pathname),
        ),
        page.getByRole('button', { name: /Descartar notificación: Nueva solicitud/ }).click(),
      ]);
      assert.ok(archived.ok());
      const { notificationId } = await archived.json();
      assert.equal(typeof notificationId, 'string');
      const listed = await page.evaluate(
        async (url) => {
          const response = await fetch(url, { cache: 'no-store' });
          if (!response.ok) throw new Error('No se pudo releer la bandeja');
          return response.json();
        },
        archived.url().replace(/\/[^/]+\/archive$/, ''),
      );
      assert.ok(!listed.items.some((item) => item.notificationId === notificationId));
      await page.waitForFunction(
        () => !document.body.textContent?.includes('Nueva solicitud de amistad'),
        undefined,
        { timeout: 10_000 },
      );
      await page.getByTestId('nav-home').click();
    });

    await step('chat-privado', async () => {
      const targetId = await page.evaluate(
        async () => (await (await fetch('/auth/session')).json()).character.characterId,
      );
      const opened = await fetch(WEB_ORIGIN + '/worlds/nemesis-cuba/chat/private', {
        method: 'POST',
        headers: { ...peerHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ targetId }),
      });
      assert.equal(opened.status, 200, 'abrir privado');
      const chat = await opened.json();
      const message = 'Mensaje de prueba ' + viewport.name;
      const sent = await fetch(
        WEB_ORIGIN + '/worlds/nemesis-cuba/chat/conversations/' + chat.conversationId + '/messages',
        {
          method: 'POST',
          headers: {
            ...peerHeaders,
            'content-type': 'application/json',
            'idempotency-key': crypto.randomUUID(),
          },
          body: JSON.stringify({ body: message }),
        },
      );
      assert.equal(sent.status, 201);
      const live = message + ' en vivo';
      let subscribed = false;
      let delivered = false;
      page.on('websocket', (socket) => {
        if (new URL(socket.url()).pathname !== '/ws/chat') return;
        socket.on('framereceived', ({ payload }) => {
          if (typeof payload !== 'string') return;
          const frame = JSON.parse(payload);
          if (
            frame.type === 'subscribed' &&
            frame.conversationId === chat.conversationId &&
            frame.hasMore === false
          )
            subscribed = true;
          if (
            frame.type === 'message' &&
            frame.message.conversationId === chat.conversationId &&
            frame.message.body === live
          )
            delivered = true;
        });
      });
      await page.getByTestId('quick-chat').click();
      await page.getByTestId('conversation-' + chat.conversationId).click();
      await page.getByTestId('chat-messages').getByText(message, { exact: true }).waitFor();
      const connection = page.locator('[data-testid=chat-socket-status][data-status=live]');
      await connection.waitFor({ state: 'visible' });
      assert.equal((await connection.innerText()).trim(), 'En línea');
      assert.ok(subscribed, 'el servidor confirmó la suscripción a este chat');
      const published = await fetch(
        WEB_ORIGIN + '/worlds/nemesis-cuba/chat/conversations/' + chat.conversationId + '/messages',
        {
          method: 'POST',
          headers: {
            ...peerHeaders,
            'content-type': 'application/json',
            'idempotency-key': crypto.randomUUID(),
          },
          body: JSON.stringify({ body: live }),
        },
      );
      assert.equal(published.status, 201);
      await page.getByTestId('chat-messages').getByText(live, { exact: true }).waitFor();
      assert.ok(delivered, 'el segundo mensaje llegó por WebSocket');
      await page.getByTestId('nav-home').click();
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

    await step('siesta-y-reconexion', async () => {
      await page.getByTestId('nav-world').click();
      const clockDisplay = page.getByTestId('world-clock-display');
      await clockDisplay.filter({ hasText: /\d/ }).waitFor();
      const originalDisplay = await clockDisplay.elementHandle();
      const beforeClock = await clockDisplay.textContent();
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().endsWith('/players/me/rest') && r.request().method() === 'POST',
        ),
        page.getByRole('button', { name: 'Descansar', exact: true }).click(),
      ]);
      assert.ok(response.ok(), 'el servidor confirmó la siesta');
      const started = await response.json();
      assert.ok(started.siesta.endsAtMs > started.siesta.startedAtMs);
      await page.getByRole('button', { name: 'En siesta' }).waitFor();
      const lifePath = '/worlds/' + encodeURIComponent(started.worldId) + '/players/me/life';
      const worldRoot = WEB_ORIGIN + '/worlds/' + encodeURIComponent(started.worldId);
      const polledUrls = [WEB_ORIGIN + lifePath, worldRoot + '/world-clock'];
      for (const url of [
        ...polledUrls,
        worldRoot + '/npcs',
        worldRoot + '/events?limit=12',
        worldRoot + '/chat/conversations',
        worldRoot + '/notifications/sync',
        worldRoot + '/notifications/unread-count',
        worldRoot + '/players/me/position',
      ])
        outageGetUrls.add(url);
      testingOutage = true;
      try {
        // Both GETs start in one World poll. Chromium delivers a separate failure and
        // console event for each; finish observing them before restoring the network.
        await Promise.all([
          ...polledUrls.flatMap((url) => [
            page.waitForEvent('requestfailed', {
              timeout: 15000,
              predicate: (req) =>
                req.method() === 'GET' &&
                req.url() === url &&
                req.failure()?.errorText === 'net::ERR_INTERNET_DISCONNECTED',
            }),
            page.waitForEvent('console', {
              timeout: 15000,
              predicate: (msg) =>
                msg.location().url === url &&
                msg.text() === 'Failed to load resource: net::ERR_INTERNET_DISCONNECTED',
            }),
          ]),
          context.setOffline(true),
        ]);
      } finally {
        await context.setOffline(false);
        testingOutage = false;
        outageGetUrls.clear();
      }
      // Console and network notifications may arrive in either order. Require a separate
      // failed GET in this outage for every exception, including concurrent position reads.
      for (const [url, count] of outageConsole)
        assert.ok(
          (outageGets.get(url) ?? 0) >= count,
          `Sin GET fallido durante la desconexión: ${url}`,
        );
      // Food fixture started at energy 50. A completed nap must visibly change the mounted HUD.
      assert.ok(started.energy < 74);
      const recovered = await (
        await page.waitForResponse(
          async (r) => {
            if (r.url() !== WEB_ORIGIN + lifePath || r.request().method() !== 'GET' || !r.ok())
              return false;
            const v = await r.json();
            return v.siesta === null && Math.round(v.energy) > Math.round(started.energy);
          },
          { timeout: 45000 },
        )
      ).json();
      assert.equal(recovered.characterId, started.characterId);
      await page
        .getByTestId('world-vitals')
        .getByText(`${Math.round(recovered.energy)} / ${Math.round(recovered.hunger)}`, {
          exact: true,
        })
        .waitFor();
      assert.equal(
        recovered.timeOffsetMs - started.timeOffsetMs,
        started.siesta.endsAtMs - started.siesta.startedAtMs,
      );
      assert.ok(recovered.worldTimeMs >= started.worldTimeMs);
      // A later successful server poll must drive the same mounted display before the next nap.
      const nextClock = await (
        await page.waitForResponse(
          async (r) => {
            if (r.url() !== polledUrls[1] || !r.ok() || r.request().method() !== 'GET')
              return false;
            const v = await r.json();
            return v.worldTimeMs > started.worldTimeMs;
          },
          { timeout: 20000 },
        )
      ).json();
      const clockText = await page.evaluate(
        (ms) => new Date(ms).toLocaleTimeString('es-CU'),
        nextClock.worldTimeMs,
      );
      assert.notEqual(clockText, beforeClock);
      await page.waitForFunction(
        ({ display, expected }) => {
          const shown = Number(display.dataset.worldMs);
          return (
            display.isConnected &&
            shown >= expected &&
            display.textContent === new Date(shown).toLocaleTimeString('es-CU')
          );
        },
        { display: originalDisplay, expected: nextClock.worldTimeMs },
      );
      assert.ok(await originalDisplay.evaluate((el) => el.isConnected));
      // A second nap independently exercises reloading with a still-pending interval.
      const [nextResponse] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().endsWith('/players/me/rest') && r.request().method() === 'POST',
        ),
        page.getByRole('button', { name: 'Descansar', exact: true }).click(),
      ]);
      assert.ok(nextResponse.ok());
      const nextRest = await nextResponse.json();
      assert.ok(nextRest.siesta.startedAtMs >= started.siesta.endsAtMs);
      assert.equal(nextRest.timeOffsetMs, recovered.timeOffsetMs);
      await page.reload();
      await page.getByTestId('nav-world').click();
      const resumed = await page.evaluate(async (worldId) => {
        const resp = await fetch('/worlds/' + encodeURIComponent(worldId) + '/players/me/life');
        if (!resp.ok) throw new Error('no se pudo recuperar la vida');
        return resp.json();
      }, nextRest.worldId);
      assert.equal(resumed.characterId, nextRest.characterId);
      if (resumed.siesta) {
        if (Date.now() < resumed.siesta.endsAtMs - 1500)
          await page.getByRole('button', { name: 'En siesta' }).waitFor();
        assert.deepEqual(resumed.siesta, nextRest.siesta);
        assert.equal(resumed.worldTimeMs, nextRest.worldTimeMs, 'el reloj personal sigue detenido');
      } else {
        await page.getByRole('button', { name: 'Descansar' }).waitFor();
        assert.ok(Date.now() >= nextRest.siesta.endsAtMs);
        assert.equal(
          resumed.timeOffsetMs - nextRest.timeOffsetMs,
          nextRest.siesta.endsAtMs - nextRest.siesta.startedAtMs,
        );
        assert.ok(resumed.worldTimeMs >= nextRest.worldTimeMs);
      }
    });

    await step('logout', async () => {
      anonymous = true;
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
      anonymous = false;
      await page.getByTestId('login-submit').click();
      await page.waitForURL(/\/juego/, { timeout: 20_000 });
      anonymous = true;
      await page.getByTestId('logout-button').click();
      await page.getByTestId('identifier').waitFor({ timeout: 20_000 });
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
    assert.equal(consoleErrors.length, 0, `errores de consola: ${consoleErrors.join(' | ')}`);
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
    return await chromium.launch({ args, executablePath: process.env['E2E_CHROMIUM_PATH'] });
  } catch (error) {
    if (process.env['E2E_CHROMIUM_PATH']) throw error;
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
  let sender, senderSession;
  try {
    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), files);
    } finally {
      client.release();
    }
    const identity = new IdentityStore(pool);
    sender = await identity.register(
      {
        username: `e2e_sender_${RUN_ID}`.replace(/[^A-Za-z0-9_]/g, '').slice(0, 32),
        email: `e2e_sender_${RUN_ID}@example.test`,
        password: await hashPassword(PASSWORD),
        worldId: 'nemesis-cuba',
      },
      new Date(),
    );
    assert.equal(sender.ok, true, 'el remitente E2E debe crearse');
    senderSession = await identity.createSession(
      sender.account.accountId,
      sender.character.characterId,
      new Date(),
      60 * 60 * 1_000,
      null,
    );
  } finally {
    await pool.end();
  }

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
  let apiOutput = '';
  function startApi() {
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
        CHAT_NEW_ACCOUNT_MIN_AGE_MS: '0',
        MIGRATIONS_DIR: migrationsDir,
        SESSION_TTL_MS: String(60 * 60 * 1_000),
      },
    });

    api.stdout.on('data', (chunk) => {
      apiOutput += String(chunk);
    });
    api.stderr.on('data', (chunk) => {
      apiOutput += String(chunk);
    });

    return api;
  }
  let api = startApi();
  async function restartApi() {
    const exited = new Promise((resolve) => api.once('exit', resolve));
    api.kill('SIGTERM');
    await Promise.race([exited, sleep(10_000)]);
    assert.ok(api.exitCode !== null || api.signalCode !== null, 'la API no se detuvo');
    api = startApi();
    await waitForHttp(`http://127.0.0.1:${API_PORT}/health`);
  }

  const worker = spawn(process.execPath, ['services/worker/dist/main.js'], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: databaseUrl,
      WORLD_ID: 'nemesis-cuba',
      WORKER_OWNER: 'e2e-worker',
      NOTIFICATIONS_ENABLED: 'true',
      WORKER_POLL_MS: '500',
    },
  });
  let workerOutput = '';
  const captureWorker = (chunk) => {
    workerOutput = (workerOutput + String(chunk)).slice(-64 * 1024);
  };
  worker.stdout.on('data', captureWorker);
  worker.stderr.on('data', captureWorker);
  const launched = new Promise((resolve, reject) => {
    worker.once('spawn', resolve);
    worker.once('error', reject);
  });
  const workerEnd = new Promise((resolve) =>
    worker.once('close', (code, signal) => resolve({ code, signal })),
  );
  let web = null;
  let browser = null;
  try {
    await launched;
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
    if (process.argv.includes('--two-player')) {
      await runTwoPlayer(browser, {
        webOrigin: WEB_ORIGIN,
        artifacts: ARTIFACTS,
        restartApi,
        password: PASSWORD,
      });
      console.log(`Artefactos: ${ARTIFACTS}`);
      return;
    }
    assert.ok(VIEWPORTS.length, 'E2E_VIEWPORTS no seleccionó ningún tamaño válido');
    for (const viewport of VIEWPORTS) {
      console.log(`\n▶ ${viewport.name}`);
      await runViewport(
        browser,
        viewport,
        databaseUrl,
        WEB_ORIGIN,
        senderSession,
        sender.character.characterId,
      );
    }

    writeFileSync(
      path.join(ARTIFACTS, 'summary.json'),
      JSON.stringify({ runId: RUN_ID, viewports: VIEWPORTS.map((v) => v.name) }, null, 2),
    );
    console.log(`\nArtefactos: ${ARTIFACTS}`);
    process.exitCode = 0;
  } catch (error) {
    writeFileSync(apiLog, apiOutput);
    console.error(`\nRESULTADO: E2E FALLÓ — ${error.message}`);
    console.error(`Artefactos y log de API: ${ARTIFACTS}`);
    process.exitCode = 1;
  } finally {
    if (worker.pid !== undefined && worker.exitCode === null && worker.signalCode === null) {
      const ended = workerEnd;
      worker.kill('SIGTERM');
      let timer;
      const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve('timeout'), 20000);
      });
      const outcome = await Promise.race([ended, timeout]);
      if (outcome === 'timeout') {
        process.exitCode = 1;
        console.error('worker no terminó dentro del plazo');
        worker.kill('SIGKILL');
        await ended;
      }
      clearTimeout(timer);
      if (outcome !== 'timeout' && (outcome.code !== 0 || outcome.signal !== null)) {
        process.exitCode = 1;
        console.error('Salida anormal del worker', outcome);
      }
    } else {
      process.exitCode = 1;
      console.error('El worker terminó antes de apagarlo', worker.exitCode, worker.signalCode);
    }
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
    if (process.exitCode === 0) console.log('RESULTADO: E2E OK');
    else {
      writeFileSync(path.join(ARTIFACTS, 'worker.log'), workerOutput);
      console.error('E2E worker', { code: worker.exitCode, signal: worker.signalCode });
    }
  }
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exitCode = 2;
});
