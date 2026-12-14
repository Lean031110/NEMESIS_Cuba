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

/** Coordenada de un eje de una posición del HUD; 0 si aún no hay posición. */
function axisValue(position, axis) {
  if (position === null) return 0;
  return axis === 'x' ? position.x : position.y;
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

/**
 * Camina hasta el lugar con los controles existentes: baja por la calle oeste
 * del edificio, corrige la altura y entra desde el oeste hasta que la acción
 * contextual se habilita. No se escribe ninguna coordenada del jugador.
 */
async function walkToPlace(page, target) {
  // El paso confirmado es de unos 400–600 miliunidades, así que la corrección
  // vertical usa una banda más ancha que el paso. La banda nunca queda por
  // encima del borde sur del edificio: a esa altura la calle lateral está
  // libre y el avance horizontal no choca con la pared.
  await holdKey(page, 's', HUD_BELOW, target.y, 20_000);
  let previous = null;
  let unchanged = 0;
  let last = null;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (await page.getByTestId('place-action').isEnabled()) {
      // El servidor puede confirmar un último paso después de soltar la tecla:
      // se espera a que la posición quede quieta y la acción siga habilitada.
      const settled = hudPosition(await page.getByTestId('hud-metrics').textContent());
      await sleep(450);
      const later = hudPosition(await page.getByTestId('hud-metrics').textContent());
      const stable =
        settled !== null && later !== null && settled.x === later.x && settled.y === later.y;
      if (stable && (await page.getByTestId('place-action').isEnabled())) return;
      continue;
    }
    const position = hudPosition(await page.getByTestId('hud-metrics').textContent());
    if (position === null) throw new Error('sin posición confirmada al acercarse al lugar');
    last = position;
    // Si el servidor rechaza los pasos, el HUD no cambia: se corta pronto y se
    // informa la posición, en vez de esperar ochenta veces cinco segundos.
    unchanged =
      previous !== null && position.x === previous.x && position.y === previous.y
        ? unchanged + 1
        : 0;
    if (unchanged >= 6) {
      throw new Error(
        `el personaje no avanza hacia el lugar: (${position.x}, ${position.y}) → (${target.x}, ${target.y})`,
      );
    }
    previous = position;
    // Primero la altura; después el avance lateral hacia el lugar.
    if (position.y < target.y - 100) {
      await stepKey(page, 's', 1_500);
      continue;
    }
    if (position.y > target.y + 700) {
      await stepKey(page, 'w', 1_500);
      continue;
    }
    await stepKey(page, position.x < target.x ? 'd' : 'a', 1_500);
  }
  throw new Error(`la acción contextual no se habilitó cerca de (${last?.x}, ${last?.y})`);
}

/** Caja visible del canvas; `null` si aún no está montado. */
async function sceneCanvasBox(canvas) {
  return canvas.boundingBox();
}

/**
 * Desplazamiento interno del canvas para un punto del mundo a zoom 1.
 * La escena mide 960 × 640 px internos y cada unidad usa 0,04 px.
 */
function scenePointOffset(box, point) {
  // Phaser usa FIT: la escena 960 × 640 se centra dentro del canvas y deja
  // franjas si la relación de aspecto del elemento no es 3:2. Ignorar esas
  // franjas desplaza el toque y hace que el destino no sea el punto pedido.
  const scale = Math.min(box.width / 960, box.height / 640);
  const drawWidth = 960 * scale;
  const drawHeight = 640 * scale;
  return {
    x: (box.width - drawWidth) / 2 + point.x * 0.04 * scale,
    y: (box.height - drawHeight) / 2 + point.y * 0.04 * scale,
  };
}

/** Mantiene una tecla un tiempo corto para pedir un paso confirmado. */
async function stepKey(page, key, ms) {
  await page.keyboard.down(key);
  await sleep(ms);
  await page.keyboard.up(key);
}

/**
 * Pulsa un marcador de la escena Phaser. La posición del mundo se convierte a
 * coordenadas del canvas tal como lo ve el jugador.
 */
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

/**
 * Pulsa un punto de la escena con toque real en móvil y con clic en escritorio.
 * El toque del localizador usa coordenadas relativas al canvas.
 */
async function pressScenePoint(page, canvas, point) {
  if ((page.viewportSize()?.width ?? 1024) < 768) {
    await tapScenePoint(canvas, point);
    return;
  }
  await clickScenePoint(page, canvas, point);
}

/**
 * Puntos de calle candidatos alrededor de una posición confirmada. Un destino
 * dentro de un edificio se rechaza; probar varios evita depender del mapa.
 */
function destinationCandidates(position, extra = []) {
  // Lejos suficiente para que el recorrido use varias intenciones: un punto a
  // 2 500 unidades puede llegar en un solo paso del servidor.
  const offsets = [
    [6_000, 0],
    [-6_000, 0],
    [0, 6_000],
    [0, -6_000],
    [7_000, 7_000],
    [-7_000, -7_000],
    [7_000, -7_000],
    [-7_000, 7_000],
  ];
  const clamp = (value, max) => Math.min(max - 800, Math.max(800, value));
  const around =
    position === null
      ? []
      : offsets.map(([dx, dy]) => ({
          x: clamp(position.x + dx, 24_000),
          y: clamp(position.y + dy, 16_000),
        }));
  return [...around, ...extra];
}

/**
 * Inicia un destino real desde la escena. Cancela antes cualquier recorrido
 * activo y confirma que la barra muestra **ese** punto: así una respuesta
 * anterior no se confunde con el destino nuevo.
 */
async function startDestination(page, canvas, point) {
  const cancel = page.getByTestId('destination-cancel');
  if ((await cancel.count()) > 0 && (await cancel.isEnabled())) {
    await cancel.click();
    await page
      .waitForFunction(
        () =>
          (
            document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
          ).includes('cancelado'),
        undefined,
        { timeout: 5_000 },
      )
      .catch(() => undefined);
  }
  await pressScenePoint(page, canvas, point);
  const label = `(${Math.round(point.x)}, ${Math.round(point.y)})`;
  return page
    .waitForFunction(
      (expected) => {
        const text =
          document.querySelector('[data-testid="destination-status"]')?.textContent ?? '';
        return text.includes('Caminando') && text.includes(expected);
      },
      label,
      { timeout: 6_000 },
    )
    .then(() => true)
    .catch(() => false);
}

/** Lee la posición confirmada del HUD, en unidades de mundo. */
function hudPoint(text) {
  return hudPosition(text);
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
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    baseURL: WEB_ORIGIN,
    // Los tamaños de móvil simulan pantalla táctil: el recorrido usa toques
    // reales de Playwright, no clics sintéticos.
    hasTouch: viewport.width < 768,
  });
  const page = await context.newPage();
  // Un solo canvas para todo el recorrido: todas las acciones de la escena
  // comparten el mismo elemento y su caja visible.
  const canvas = page.locator('.game-canvas canvas').first();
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
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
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
    // Una captura de página completa puede agotar el tiempo con el canvas del
    // mundo animándose. Se reintenta sin página completa y, si tampoco sale,
    // se avisa en el registro: la prueba del paso ya pasó.
    try {
      await page.screenshot({
        path: path.join(dir, `${name}.png`),
        fullPage: name !== 'portada' && name !== 'navegacion-cabecera',
        timeout: 20_000,
      });
    } catch {
      process.stdout.write(`    aviso: captura completa de ${name} agotó el tiempo; se repite\n`);
      await page
        .screenshot({ path: path.join(dir, `${name}.png`), timeout: 20_000 })
        .catch(() => process.stdout.write(`    aviso: sin captura para ${name}\n`));
    }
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
      await canvas.waitFor({ state: 'visible', timeout: 20_000 });
      await sleep(600);
      const shot = await canvas.screenshot();
      const stats = pixels(shot);
      assert.ok(stats.colors > 5, `el canvas debe tener una escena real (${stats.colors} colores)`);
      assert.ok(stats.orange > 20, 'debe verse el personaje naranja de la escena');
    });

    await step('npc-autonomia', async () => {
      await page.getByTestId('npcs-panel').waitFor({ timeout: 20_000 });
      await page.waitForFunction(
        () => {
          const text = document.querySelector('[data-testid="npcs-count"]')?.textContent ?? '0';
          return Number(text) >= 5;
        },
        undefined,
        { timeout: 20_000 },
      );
      const npcState = await page.evaluate(async () => {
        const world = (await (await fetch('/auth/session')).json()).character.worldId;
        const response = await fetch(`/worlds/${world}/npcs`);
        return { status: response.status, body: await response.json() };
      });
      assert.equal(npcState.status, 200);
      assert.ok(npcState.body.items.length >= 5, 'el barrio debe tener al menos cinco NPC');
      for (const npc of npcState.body.items) {
        assert.ok(npc.displayName.length > 0);
        assert.ok(npc.activityLabel.length > 0);
        assert.ok(npc.positionX > 0 && npc.positionY > 0);
        assert.ok(npc.routineId.length > 0);
      }
      const first = npcState.body.items[0];
      await page.getByTestId(`npc-${first.npcId}`).click();
      await page.getByTestId('npc-detail').waitFor({ timeout: 10_000 });
      assert.ok(
        (await page.getByTestId('npc-detail').textContent())?.includes(first.displayName),
        'la selección debe mostrar el NPC elegido',
      );
      await page.getByTestId('hud-player').waitFor({ timeout: 10_000 });
      await page.getByTestId('hud-havana').waitFor({ timeout: 10_000 });
      await page.getByTestId('hud-location').waitFor({ timeout: 10_000 });
      assert.equal(
        await page.locator('.game-canvas canvas').count(),
        1,
        'el contenedor de la escena debe tener un solo elemento canvas en el DOM',
      );
      const canvas = page.locator('.game-canvas canvas');
      await sleep(800);
      const shot = await canvas.screenshot();
      const stats = pixels(shot);
      assert.ok(stats.colors > 12, `la escena debe mostrar el barrio (${stats.colors} colores)`);
      await page.screenshot({ path: path.join(ARTIFACTS, `${viewport.name}-barrio.png`) });
    });

    let bodega = null;
    await step('lugar-fuera-de-alcance', async () => {
      await page.getByTestId('place-panel').waitFor({ timeout: 20_000 });
      assert.equal(
        await page.locator('[data-testid^="place-item-"]').count(),
        7,
        'el barrio debe ofrecer los siete lugares',
      );
      assert.equal(
        await page.getByTestId('place-hint').count(),
        1,
        'sin lugar seleccionado no debe existir una acción contextual',
      );
      await canvas.waitFor({ state: 'visible', timeout: 20_000 });
      const neighborhood = await page.evaluate(async () => {
        const world = (await (await fetch('/auth/session')).json()).character.worldId;
        return (await fetch(`/worlds/${world}/neighborhood`)).json();
      });
      bodega = neighborhood.places.find((place) => place.id === 'bodega-la-esquina');
      assert.ok(bodega !== undefined, 'el contrato del barrio debe incluir la bodega');

      // Selección real desde la escena Phaser: se pulsa su marcador.
      await clickScenePoint(page, canvas, bodega);
      await page.getByTestId('place-selected-name').waitFor({ timeout: 10_000 });
      assert.equal(await page.getByTestId('place-selected-name').textContent(), bodega.name);
      const action = page.getByTestId('place-action');
      assert.equal(
        await action.isEnabled(),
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
      // Solo las filas de vecinos, no el detalle ya abierto.
      const firstNpc = page.locator('button.npc-row').first();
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
    await step('destino-toque', async () => {
      // Tocar la calle fija un destino. Se prueban puntos caminables hasta que
      // uno arranque y llegue de verdad, sin declarar verde con un destino que
      // el servidor rechazó.
      const start = hudPoint(await page.getByTestId('hud-metrics').textContent());
      assert.ok(start !== null, 'debe existir posición confirmada antes del destino');
      const from = network.length;
      const candidates = destinationCandidates(start);
      let target = null;
      let afterTap = null;
      for (const candidate of candidates) {
        if (!(await startDestination(page, canvas, candidate))) continue;
        const tapped = hudPoint(await page.getByTestId('hud-metrics').textContent());
        const arrived = await page
          .waitForFunction(
            () =>
              (
                document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
              ).includes('Llegaste'),
            undefined,
            { timeout: 45_000 },
          )
          .then(() => true)
          .catch(() => false);
        // La llegada debe dejar al personaje junto al punto pedido, no solo
        // mostrar la etiqueta: un destino anterior puede haber quedado activo.
        const reached = hudPoint(await page.getByTestId('hud-metrics').textContent());
        const near =
          reached !== null && Math.hypot(reached.x - candidate.x, reached.y - candidate.y) <= 3_200;
        if (arrived && near) {
          target = candidate;
          afterTap = tapped;
          break;
        }
      }
      assert.ok(
        target !== null && afterTap !== null,
        'al menos un destino de la calle debe llegar de verdad',
      );
      // Tocar fija un destino, no teletransporta: el primer movimiento es una
      // intención confirmada, con el salto máximo del servidor (3 000).
      assert.ok(
        Math.abs(afterTap.x - start.x) + Math.abs(afterTap.y - start.y) <= 3_000,
        'tocar la calle no debe teletransportar al personaje',
      );
      const end = hudPoint(await page.getByTestId('hud-metrics').textContent());
      assert.ok(end !== null, 'debe existir posición confirmada al llegar');
      const remaining = Math.hypot(end.x - target.x, end.y - target.y);
      assert.ok(
        remaining <= 3_200,
        `el personaje debe terminar junto al destino (quedan ${Math.round(remaining)})`,
      );
      const moves = network
        .slice(from)
        .filter((entry) => entry.url.includes('/movement') && entry.method === 'POST');
      assert.ok(moves.length >= 2, 'el recorrido debe confirmarse paso a paso, no de una vez');
      assert.ok(
        moves.filter((move) => move.status === 200).length >= 1,
        'el servidor debe confirmar los pasos del recorrido',
      );
      await page.locator('.game-panel').screenshot({ path: path.join(dir, 'destino-llegada.png') });
    });

    await step('destino-cancelado', async () => {
      const candidates = destinationCandidates(
        hudPoint(await page.getByTestId('hud-metrics').textContent()),
        [
          { x: 8_600, y: 7_600 },
          { x: 12_500, y: 6_500 },
          { x: 3_500, y: 9_500 },
          { x: 14_500, y: 12_000 },
        ],
      );
      let walking = false;
      for (const candidate of candidates) {
        if (await startDestination(page, canvas, candidate)) {
          walking = true;
          break;
        }
      }
      assert.equal(walking, true, 'un destino caminable debe iniciar el recorrido');
      // Un control manual cancela el desplazamiento automático.
      await page.keyboard.down('ArrowRight');
      await sleep(200);
      await page.keyboard.up('ArrowRight');
      await page.waitForFunction(
        () =>
          (
            document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
          ).includes('cancelado'),
        undefined,
        { timeout: 10_000 },
      );
      assert.equal(await page.getByTestId('destination-cancel').isEnabled(), false);
    });

    await step('camara-zoom', async () => {
      assert.equal((await page.getByTestId('zoom-level').textContent())?.trim(), '1×');
      assert.equal(await page.getByTestId('zoom-out').isEnabled(), false);
      const levels = ['1,5×', '2×', '3×'];
      for (const level of levels) {
        await page.getByTestId('zoom-in').click();
        await page.waitForFunction(
          (expected) =>
            document.querySelector('[data-testid="zoom-level"]')?.textContent?.trim() === expected,
          level,
          { timeout: 10_000 },
        );
        // La cámara sigue al personaje en cada nivel: el naranja del personaje
        // queda visible y la escena se redibuja con el nuevo encuadre.
        await sleep(250);
        const stats = pixels(await canvas.screenshot());
        assert.ok(stats.colors > 5, `el canvas debe verse a ${level} (${stats.colors} colores)`);
        assert.ok(stats.orange > 20, `el personaje debe seguir visible a ${level}`);
        await page.locator('.game-panel').screenshot({
          path: path.join(dir, `camara-zoom-${level.replace(',', '_').replace('×', '')}.png`),
        });
      }
      assert.equal(await page.getByTestId('zoom-in').isEnabled(), false);
      // Abrir el teléfono y volver conserva el nivel y el encuadre del mundo.
      await page.getByTestId('hud-phone').click();
      await page.getByTestId('nav-world').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByTestId('zoom-level').waitFor({ timeout: 20_000 });
      await page.waitForFunction(
        () => document.querySelector('[data-testid="zoom-level"]')?.textContent?.trim() === '3×',
        undefined,
        { timeout: 20_000 },
      );
      for (let level = 0; level < 3; level += 1) {
        await page.getByTestId('zoom-out').click();
      }
      await page.waitForFunction(
        () => document.querySelector('[data-testid="zoom-level"]')?.textContent?.trim() === '1×',
        undefined,
        { timeout: 10_000 },
      );
    });

    await step('ruta-obstaculo', async () => {
      // El mercado agropecuario ocupa x 5 000–8 800 e y 10 000–12 600. El primer
      // destino elige un punto al otro lado del edificio: la ruta se aleja del
      // destino durante varios pasos. Esa ruta no puede cortarse como bloqueo.
      const start = hudPoint(await page.getByTestId('hud-metrics').textContent());
      assert.ok(start !== null, 'debe existir posición confirmada antes del rodeo');
      const from = network.length;
      const preferred = { x: 7_000, y: 13_400 };
      let target = null;
      let strict = false;
      if (await startDestination(page, canvas, preferred)) {
        target = preferred;
        strict = true;
      } else {
        // Si el punto queda inalcanzable desde aquí, se busca otro destino real
        // que además deje al personaje junto al punto pedido.
        for (const candidate of destinationCandidates(start)) {
          if (!(await startDestination(page, canvas, candidate))) continue;
          const ok = await page
            .waitForFunction(
              () =>
                (
                  document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
                ).includes('Llegaste'),
              undefined,
              { timeout: 60_000 },
            )
            .then(() => true)
            .catch(() => false);
          const reached = hudPoint(await page.getByTestId('hud-metrics').textContent());
          if (
            ok &&
            reached !== null &&
            Math.hypot(reached.x - candidate.x, reached.y - candidate.y) <= 3_200
          ) {
            target = candidate;
            break;
          }
        }
      }
      assert.ok(target !== null, 'un destino caminable debe iniciar el recorrido');
      if (strict) {
        const arrived = await page
          .waitForFunction(
            () => {
              const text =
                document.querySelector('[data-testid="destination-status"]')?.textContent ?? '';
              if (text.includes('No se puede caminar')) {
                throw new Error(`el rodeo válido se cortó como bloqueado: ${text}`);
              }
              return text.includes('Llegaste');
            },
            undefined,
            { timeout: 120_000 },
          )
          .then(() => true)
          .catch((error) => {
            throw error;
          });
        if (!arrived) throw new Error('el rodeo válido no llegó al destino');
      }
      const end = hudPoint(await page.getByTestId('hud-metrics').textContent());
      assert.ok(end !== null, 'debe existir posición confirmada al final del rodeo');
      const remaining = Math.hypot(end.x - target.x, end.y - target.y);
      // El servidor decide el tamaño del último paso (hasta 3 000 unidades).
      assert.ok(
        remaining <= 3_200,
        `el rodeo debe terminar junto al destino (quedan ${Math.round(remaining)})`,
      );
      const moves = network
        .slice(from)
        .filter((entry) => entry.url.includes('/movement') && entry.method === 'POST');
      assert.ok(moves.length >= 3, `el rodeo debe ser paso a paso (${moves.length} pasos)`);
      assert.ok(
        moves.filter((move) => move.status === 200).length >= 2,
        'el servidor debe confirmar los tramos del rodeo',
      );
      await page.locator('.game-panel').screenshot({ path: path.join(dir, 'ruta-obstaculo.png') });
    });

    await step('lugar-lista-accesible', async () => {
      const bodegaId = 'bodega-la-esquina';
      if ((await page.getByTestId('place-clear').count()) > 0) {
        await page.getByTestId('place-clear').click();
      }
      const select = page.getByTestId(`place-select-${bodegaId}`);
      // Alternativa DOM al canvas: se elige el lugar con el teclado.
      await select.focus();
      await page.keyboard.press('Enter');
      await page.getByTestId('place-selected-name').waitFor({ timeout: 10_000 });
      assert.equal(
        await page.getByTestId('place-selected-name').textContent(),
        'Bodega La Esquina',
      );
      assert.equal(await select.getAttribute('aria-pressed'), 'true');

      const walk = page.getByTestId('place-walk');
      if ((await walk.count()) > 0) {
        await walk.click();
        await page.waitForFunction(
          () =>
            (
              document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
            ).includes('Caminando'),
          undefined,
          { timeout: 10_000 },
        );
        await page.getByTestId('destination-cancel').click();
        await page.waitForFunction(
          () =>
            (
              document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
            ).includes('cancelado'),
          undefined,
          { timeout: 10_000 },
        );
      }
      await page
        .getByTestId('place-panel')
        .screenshot({ path: path.join(dir, 'lugar-lista-accesible.png') });
    });

    await step('objetivos-tactiles', async () => {
      const minimum = viewport.width < 640 ? 60 : 44;
      for (const id of ['touch-north', 'touch-south', 'touch-east', 'touch-west']) {
        const box = await page.getByTestId(id).boundingBox();
        assert.ok(box !== null, `${id} debe estar visible`);
        assert.ok(
          box.height + 0.5 >= minimum && box.width + 0.5 >= minimum,
          `${id} debe medir al menos ${minimum} px (${box.width}×${box.height})`,
        );
      }
      for (const id of ['place-select-bodega-la-esquina', 'place-open-bodega-la-esquina']) {
        const box = await page.getByTestId(id).boundingBox();
        assert.ok(box !== null, `${id} debe estar visible`);
        assert.ok(
          box.height + 0.5 >= 44,
          `${id} debe medir al menos 44 px de alto y mide ${box.height}`,
        );
      }
    });

    await step('destino-con-zoom-maximo', async () => {
      // Con el zoom al máximo, el destino desde la lista accesible sigue siendo
      // una intención cardinal confirmada y el objetivo táctil no se deforma.
      const bodegaId = 'bodega-la-esquina';
      await page.getByTestId(`place-select-${bodegaId}`).click();
      await page.getByTestId('place-selected-name').waitFor({ timeout: 10_000 });
      for (let level = 0; level < 3; level += 1) {
        await page.getByTestId('zoom-in').click();
      }
      await page.waitForFunction(
        () => document.querySelector('[data-testid="zoom-level"]')?.textContent?.trim() === '3×',
        undefined,
        { timeout: 10_000 },
      );
      const walk = page.getByTestId('place-walk');
      if ((await walk.count()) > 0) {
        await walk.click();
        await page.waitForFunction(
          () =>
            (
              document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
            ).includes('Caminando'),
          undefined,
          { timeout: 10_000 },
        );
        await page.getByTestId('destination-cancel').click();
        await page.waitForFunction(
          () =>
            (
              document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
            ).includes('cancelado'),
          undefined,
          { timeout: 10_000 },
        );
      }
      for (let level = 0; level < 3; level += 1) {
        await page.getByTestId('zoom-out').click();
      }
      await page.waitForFunction(
        () => document.querySelector('[data-testid="zoom-level"]')?.textContent?.trim() === '1×',
        undefined,
        { timeout: 10_000 },
      );
    });

    // Dirección confirmada por el teclado en este recorrido. El personaje puede
    // quedar junto a un edificio, así que se prueban las cuatro direcciones en
    // vez de dar por libre la primera: un 422 de choque es una respuesta válida
    // del servidor, no un fallo del cliente.
    let keyboardMove = { key: 'd', axis: 'x', sign: 1 };
    await step('teclado-movimiento', async () => {
      const candidates = [
        { key: 'd', axis: 'x', sign: 1 },
        { key: 'a', axis: 'x', sign: -1 },
        { key: 's', axis: 'y', sign: 1 },
        { key: 'w', axis: 'y', sign: -1 },
      ];
      let lastStatus = null;
      for (const candidate of candidates) {
        const before = hudPosition(await page.getByTestId('hud-metrics').textContent());
        const from = network.length;
        await page.keyboard.down(candidate.key);
        const response = await waitForMovement(network, from);
        await page.keyboard.up(candidate.key);
        lastStatus = response.status;
        if (response.status !== 200) {
          await sleep(300);
          continue;
        }
        keyboardMove = candidate;
        await page.waitForFunction(
          ({ axis, sign, previous }) => {
            const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
            const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
            if (match === null) return false;
            const value = Number(axis === 'x' ? match[1] : match[2]);
            return sign > 0 ? value > previous : value < previous;
          },
          {
            axis: candidate.axis,
            sign: candidate.sign,
            previous: axisValue(before, candidate.axis),
          },
          { timeout: 20_000 },
        );
        return;
      }
      throw new Error(`ninguna tecla cardinal fue confirmada (última respuesta ${lastStatus})`);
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
      // El control táctil recorre en sentido contrario la casilla que el
      // teclado acaba de confirmar: no genera choques ni respuestas 422.
      const opposite = {
        d: 'touch-west',
        a: 'touch-east',
        s: 'touch-north',
        w: 'touch-south',
      };
      const from = network.length;
      await page.getByTestId(opposite[keyboardMove.key]).click();
      const response = await waitForMovement(network, from);
      assert.equal(response.status, 200);
      await page.waitForFunction(
        ({ axis, sign, previous }) => {
          const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
          const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
          if (match === null) return false;
          const value = Number(axis === 'x' ? match[1] : match[2]);
          return sign > 0 ? value > previous : value < previous;
        },
        {
          axis: keyboardMove.axis,
          sign: -keyboardMove.sign,
          previous: axisValue(beforeTouch, keyboardMove.axis),
        },
        { timeout: 20_000 },
      );
    });

    await step('movimiento-reducido', async () => {
      // El sistema pide menos animación: el mundo sigue y la cámara sigue al
      // personaje, pero sin transiciones añadidas.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.reload();
      await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-testid="movement-status"]')
            ?.textContent?.includes('conectado'),
        undefined,
        { timeout: 20_000 },
      );
      const before = hudPoint(await page.getByTestId('hud-metrics').textContent());
      const beforeShot = pixels(await canvas.screenshot());
      assert.ok(beforeShot.orange > 20, 'el personaje debe verse con movimiento reducido');
      // El zoom se aplica de inmediato y sigue funcionando.
      await page.getByTestId('zoom-in').click();
      await page.waitForFunction(
        () => document.querySelector('[data-testid="zoom-level"]')?.textContent?.trim() === '1,5×',
        undefined,
        { timeout: 10_000 },
      );
      await page.getByTestId('zoom-out').click();
      await page.waitForFunction(
        () => document.querySelector('[data-testid="zoom-level"]')?.textContent?.trim() === '1×',
        undefined,
        { timeout: 10_000 },
      );
      // El movimiento manual sigue confirmándose con el servidor. Un 422 es una
      // pared, no un fallo: se prueban las cuatro direcciones hasta confirmar.
      const directions = ['d', 'a', 's', 'w'];
      let confirmed = 0;
      for (const key of directions) {
        const from = network.length;
        await page.keyboard.down(key);
        const response = await waitForMovement(network, from);
        await page.keyboard.up(key);
        confirmed = response.status;
        if (confirmed === 200) break;
        await sleep(300);
      }
      assert.equal(confirmed, 200, 'el movimiento debe confirmarse con movimiento reducido');
      const started = hudPoint(await page.getByTestId('hud-metrics').textContent());
      assert.ok(
        started !== null && (started.x !== before?.x || started.y !== before?.y),
        'el personaje debe moverse con movimiento reducido',
      );
      await page
        .locator('.game-panel')
        .screenshot({ path: path.join(dir, 'movimiento-reducido.png') });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.reload();
      await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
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
      // La recarga no mueve al personaje: el HUD muestra la posición que el
      // servidor guardó, no una posición local del cliente.
      assert.deepEqual(
        hud,
        { x: authoritative.body.x, y: authoritative.body.y },
        'la posición confirmada sobrevive a la recarga',
      );
    });

    await step('notificaciones', async () => {
      await page.getByTestId('phone-bell').click();
      await page.getByTestId('notifications-app').waitFor({ timeout: 10_000 });
      await page.getByTestId('nav-home').click();
      await page.getByTestId('quick-inventory').click();
      await page.getByTestId('inventory-app').waitFor({ timeout: 10_000 });
      await page.getByTestId('nav-home').click();
      await page.getByTestId('quick-missions').click();
      await page.getByTestId('missions-app').waitFor({ timeout: 10_000 });
      await page.getByTestId('nav-home').click();
      await page.getByTestId('quick-chat').click();
      await page.getByTestId('chat-app').waitFor({ timeout: 10_000 });
      await page.getByTestId('nav-home').click();
      await page.getByTestId('nav-economy').click();
      await page.getByTestId('economy-app').waitFor({ timeout: 10_000 });
      await page.getByTestId('nav-home').click();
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
    // Los 401 de `GET /auth/session` antes de entrar y tras el cierre son
    // esperados. También lo es un 422 de movimiento explicado por el propio
    // servidor: chocar contra un edificio devuelve `invalid_move` y el cliente
    // lo muestra sin mover al personaje. Cualquier otro error es un fallo real.
    const blockedMoves = network.filter(
      (entry) => entry.url.includes('/movement') && entry.status === 422,
    ).length;
    let blockedConsoleErrors = 0;
    const unexpected = consoleErrors.filter((message) => {
      if (/status of 401/.test(message)) return false;
      if (blockedConsoleErrors < blockedMoves && /status of 422/.test(message)) {
        blockedConsoleErrors += 1;
        return false;
      }
      return true;
    });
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
