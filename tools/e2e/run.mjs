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
/* global Element, document, navigator, window */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
import { FIRST_NEIGHBORHOOD, moveWithinZone } from '../../packages/domain/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const ARTIFACTS = path.join(REPO_ROOT, 'artifacts', 'e2e', RUN_ID);
// La escena descarta intenciones dentro de 180 ms de la anterior. El arnés
// espera ese intervalo antes de pulsar para que una confirmación rezagada del
// paso previo no haga que la pulsación nueva se pierda.
const INTENT_INTERVAL_MS = 200;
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

// Solo demora el envío para observar la carga; la respuesta siempre viene de Fastify.
async function holdNextRequest(page, pattern) {
  const { promise, resolve } = Promise.withResolvers();
  await page.route(
    pattern,
    async (route) => {
      await promise;
      await route.continue();
    },
    { times: 1 },
  );
  return resolve;
}

/** Mismo formato que `formatMinor` del cliente, para comparar el saldo visible. */
function formatMinorCup(value) {
  return `${new Intl.NumberFormat('es-CU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value / 100)} CUP`;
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

/** Mantiene la tecla hasta salir del radio y exige confirmación del servidor. */
async function leavePlace(page, network, expectedWalls) {
  const action = page.getByTestId('place-action');
  const from = network.length;
  const deadline = Date.now() + 15_000;
  try {
    // Una tecla mantenida en Playwright no genera repetición del sistema.
    // Repetir keydown con la tecla aún pulsada conserva KeyboardEvent.repeat.
    do {
      await page.keyboard.down('a');
      await sleep(100);
    } while ((await action.isEnabled()) && Date.now() < deadline);
  } finally {
    await page.keyboard.up('a');
  }
  await settleMovement(page);
  const moves = await inspectMovements(network, from);
  const { confirmed } = validateMovements(moves, 'lugar-al-alejarse', { expectedWalls });
  assert.ok(confirmed > 0, 'alejarse requiere un movimiento confirmado por el servidor');
}

/** Posición confirmada actual del HUD. */
async function readConfirmedPosition(page) {
  return hudPosition(await page.getByTestId('hud-metrics').textContent());
}

/**
 * Espera a que la cola de movimiento se vacíe: el estado debe estar conectado
 * y la posición confirmada no debe cambiar durante `stableMs`. Así cada paso
 * del arnés parte de una posición que el servidor ya confirmó y ninguna
 * confirmación pendiente se confunde con el paso siguiente.
 */
async function settleMovement(page, stableMs = 25, maxMs = 12_000) {
  const start = Date.now();
  let last = null;
  let since = start;
  while (Date.now() - start < maxMs) {
    const position = hudPosition(await page.getByTestId('hud-metrics').textContent());
    const status = (await page.getByTestId('movement-status').textContent()) ?? '';
    const now = Date.now();
    if (position !== null) {
      if (last === null || position.x !== last.x || position.y !== last.y) {
        last = position;
        since = now;
      } else if (now - since >= stableMs && status.includes('conectado')) {
        // Si la escena publica la cola pendiente, no se da el paso por
        // terminado hasta que el servidor confirmó también lo último en vuelo.
        const pending = await page.evaluate(
          () => document.querySelector('canvas')?.dataset['movementPending'] ?? '0',
        );
        if (pending === '0') return position;
      }
    }
    await sleep(10);
  }
  return hudPosition(await page.getByTestId('hud-metrics').textContent());
}

function movementEntries(network, fromIndex) {
  return network
    .slice(fromIndex)
    .filter((entry) => entry.url.includes('/movement') && entry.method === 'POST');
}

/** Espera el cuerpo de cada respuesta de movimiento y las devuelve en orden. */
async function inspectMovements(network, fromIndex) {
  const moves = movementEntries(network, fromIndex);
  await Promise.all(moves.map((entry) => entry.ready ?? Promise.resolve()));
  return moves;
}

/** Un 422 solo es válido como rechazo documentado (pared o borde). */
function wallRejection(entry) {
  if (entry.status !== 422) return null;
  try {
    const body = JSON.parse(entry.body ?? '{}');
    if (
      body.error === 'invalid_move' &&
      (body.reason === 'blocked' || body.reason === 'out_of_bounds')
    ) {
      return body.reason;
    }
  } catch {
    // cuerpo no JSON: se rechaza abajo
  }
  return null;
}

/**
 * Valida **cada** respuesta de movimiento de un lote. Todas deben ser 200;
 * un único 422 solo se admite cuando el arnés lo declaró como rechazo
 * esperado de una sonda contra una pared.
 */
function validateMovements(moves, label, { allowWall = false, expectedWalls = null } = {}) {
  assert.ok(moves.length > 0, `${label}: debe haber al menos una respuesta de movimiento`);
  for (const move of moves) {
    if (move.status === 200) continue;
    if (move.status === 422) {
      assert.notEqual(
        wallRejection(move),
        null,
        `${label}: 422 solo admisible como invalid_move documentado (${move.body ?? 'sin cuerpo'})`,
      );
      continue;
    }
    throw new Error(
      `${label}: respuesta de movimiento inesperada ${move.status} ${move.body ?? ''}`,
    );
  }
  const walls = moves.filter((move) => move.status === 422);
  if (walls.length > 0) {
    assert.ok(
      allowWall,
      `${label}: un 422 no esperado no puede acompañar al recorrido (${moves.map((m) => m.status).join(',')})`,
    );
    if (expectedWalls !== null) {
      for (const wall of walls) expectedWalls.add(wall);
    }
  }
  return {
    confirmed: moves.filter((move) => move.status === 200).length,
    walls: walls.length,
  };
}

/**
 * Sonda manual de una tecla dirección: un 422 es un choque contra una pared
 * documentado por el servidor y la posición no debe cambiar. Cualquier otra
 * respuesta se valida y la confirmación 200 debe mover al personaje.
 */
async function probeKey(page, key, network, expectedWalls) {
  const before = await settleMovement(page);
  assert.ok(before !== null, `sin posición confirmada antes de la tecla ${key}`);
  await sleep(INTENT_INTERVAL_MS);
  await page.evaluate(() => {
    globalThis.__probeKeys = [];
    globalThis.__probeKeysHandler = (event) => {
      const node = document.activeElement;
      globalThis.__probeKeys.push({
        key: event.key,
        target:
          event.target instanceof Element
            ? `${event.target.tagName.toLowerCase()}${event.target.getAttribute('data-testid') ? `[${event.target.getAttribute('data-testid')}]` : ''}`
            : null,
        active:
          node instanceof Element
            ? `${node.tagName.toLowerCase()}${node.getAttribute('data-testid') ? `[${node.getAttribute('data-testid')}]` : ''}`
            : null,
        prevented: event.defaultPrevented,
      });
    };
    window.addEventListener('keydown', globalThis.__probeKeysHandler, true);
  });
  let from = network.length;
  let entries = [];
  try {
    // Pulsaciones breves con reintento: una tecla mantenida puede perderse o
    // llenar la cola si la primera respuesta tarda. Cada intento sigue
    // exigiendo una petición real y su respuesta del servidor.
    for (let attempt = 0; attempt < 4 && entries.length === 0; attempt += 1) {
      from = network.length;
      await page.keyboard.press(key, { delay: 90 });
      const start = Date.now();
      while (Date.now() - start < 1_000 && entries.length === 0) {
        entries = movementEntries(network, from);
        if (entries.length === 0) await sleep(20);
      }
    }
    if (entries.length === 0) {
      const diag = await page.evaluate(() => {
        const text = (id) =>
          document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null;
        const canvas = document.querySelector('canvas');
        return {
          keys: globalThis.__probeKeys,
          hud: text('hud-metrics'),
          movement: text('movement-status'),
          destination: text('destination-status'),
          dataset: canvas ? { ...canvas.dataset } : null,
        };
      });
      throw new Error(
        `la tecla ${key} no generó ninguna petición de movimiento: ${JSON.stringify(diag)}`,
      );
    }
  } finally {
    // Un solo handler registrado: se elimina el mismo aunque el probe falle.
    await page.evaluate(() => {
      window.removeEventListener('keydown', globalThis.__probeKeysHandler, true);
      delete globalThis.__probeKeysHandler;
    });
  }
  await sleep(60);
  const after = await settleMovement(page);
  assert.ok(after !== null, `sin posición confirmada después de la tecla ${key}`);
  const moves = await inspectMovements(network, from);
  assert.ok(moves.length > 0, `la tecla ${key} no generó ninguna petición de movimiento`);
  const wall = moves.some((move) => move.status === 422);
  if (wall) {
    validateMovements(moves, `sonda de tecla ${key} (pared esperada)`, {
      allowWall: true,
      expectedWalls,
    });
    assert.ok(
      before.x === after.x && before.y === after.y,
      `un rechazo de pared no debe mover al personaje (${JSON.stringify(
        moves.map((move) => ({ status: move.status, body: move.body ?? null })),
      )})`,
    );
    return { status: 422, before, after, moves };
  }
  validateMovements(moves, `sonda de tecla ${key}`, { expectedWalls });
  assert.ok(
    after.x !== before.x || after.y !== before.y,
    `una confirmación 200 debe mover al personaje (${key})`,
  );
  return { status: 200, before, after, moves };
}

/**
 * Pulsa una tecla hasta recibir la primera confirmación del servidor, la
 * suelta y espera a que la cola se vacíe. Cada llamada produce un paso basado
 * en la posición confirmada, nunca en una coordenada escrita por el arnés.
 */
/**
 * Comprueba que Phaser ya no considera pulsada ninguna dirección después de
 * soltar una tecla. Si sigue ocupada, repite el keyup de todas las direcciones
 * y espera al vaciado; si no se libera, falla con diagnóstico en vez de dejar
 * que la siguiente tecla herede un movimiento antiguo.
 */
const MOVEMENT_KEYS = ['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

async function ensureMovementKeysReleased(page, releasedKey) {
  const readPressed = () =>
    page.evaluate(() => document.querySelector('canvas')?.dataset['movementPressed'] ?? '');
  if ((await readPressed()) === '') return;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    // Si el foco quedó en un campo, el juego deja de leer teclas; se retira el
    // foco y se reenvían keyups reales de todas las direcciones para que
    // Phaser reciba la liberación aunque el primer keyup se hubiera perdido.
    await page.evaluate(() => {
      const active = document.activeElement;
      if (
        active instanceof window.HTMLElement &&
        active.matches('input, textarea, select, [contenteditable]')
      ) {
        active.blur();
      }
    });
    for (const key of MOVEMENT_KEYS) {
      await page.keyboard.up(key);
    }
    await page.keyboard.up(releasedKey);
    try {
      await page.waitForFunction(
        () => (document.querySelector('canvas')?.dataset['movementPressed'] ?? '') === '',
        undefined,
        { timeout: 1_000, polling: 10 },
      );
      return;
    } catch {
      // Reintenta la liberación; al agotar los intentos se informa del estado.
    }
  }
  const pressed = await readPressed();
  throw new Error(
    `la tecla de movimiento "${releasedKey}" no se liberó; dirección pulsada: ${JSON.stringify(pressed)}`,
  );
}

async function pressConfirmedStep(page, key, network, trace, context, expectedWalls) {
  const before = await settleMovement(page);
  assert.ok(before !== null, `${context.label}: sin posición confirmada antes del paso`);
  await sleep(INTENT_INTERVAL_MS);
  const from = network.length;
  await page.keyboard.down(key);
  try {
    // Se suelta en cuanto llega la primera respuesta de movimiento (o cambia
    // el HUD) para no encadenar otra intención mientras la tecla sigue
    // pulsada. Un segundo intento puede chocar con una pared si el primer
    // paso ya dejó al personaje junto a ella.
    const hudChanged = page
      .waitForFunction(
        (previous) => {
          const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
          const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
          return (
            match !== null && (Number(match[1]) !== previous.x || Number(match[2]) !== previous.y)
          );
        },
        before,
        { timeout: 8_000, polling: 10 },
      )
      .then(() => true)
      .catch(() => false);
    const firstResponse = waitForMovement(network, from, 8_000)
      .then(() => true)
      .catch(() => false);
    await Promise.race([hudChanged, firstResponse]);
  } finally {
    await page.keyboard.up(key);
  }
  await ensureMovementKeysReleased(page, key);
  const releasedAt = Date.now();
  const after = await settleMovement(page);
  const moves = await inspectMovements(network, from);
  const lastConfirmed = moves.map((move) => move.status).lastIndexOf(200);
  const productive = lastConfirmed === -1 ? moves : moves.slice(0, lastConfirmed + 1);
  const trailing = lastConfirmed === -1 ? [] : moves.slice(lastConfirmed + 1);
  if (moves.length === 0) {
    // Diagnóstico del navegador cuando una tecla no llega a producir ninguna
    // petición real: foco, estado del HUD, escena y dataset del lienzo.
    const diag = await page.evaluate(() => {
      const text = (id) =>
        document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null;
      const canvas = document.querySelector('canvas');
      const active = document.activeElement;
      return {
        activeElement:
          active instanceof Element
            ? `${active.tagName.toLowerCase()}${active.getAttribute('data-testid') ? `[${active.getAttribute('data-testid')}]` : ''}`
            : null,
        hud: text('hud-metrics'),
        movement: text('movement-status'),
        destination: text('destination-status'),
        dataset: canvas ? { ...canvas.dataset } : null,
      };
    });
    throw new Error(
      `${context.label} (${key}): la tecla no generó ninguna petición de movimiento: ${JSON.stringify(diag)}`,
    );
  }
  validateMovements(productive, `${context.label} (${key})`, { expectedWalls });
  if (trailing.length > 0) {
    // Solo se admite un choque posterior a la confirmación, sin mover la
    // posición: es la tecla aún pulsada contra la pared. Un lote que empiece
    // con 422 sigue siendo un fallo.
    validateMovements(trailing, `${context.label} (${key}) tras confirmar`, {
      allowWall: true,
      expectedWalls,
    });
    const confirmed = JSON.parse(productive.at(-1).body ?? '{}');
    assert.ok(
      after !== null && after.x === confirmed.x && after.y === confirmed.y,
      `${context.label}: un rechazo posterior no debe mover la posición (${JSON.stringify(
        trailing.map((move) => ({ status: move.status, body: move.body ?? null })),
      )})`,
    );
  }
  assert.ok(
    after !== null && (after.x !== before.x || after.y !== before.y),
    `${context.label}: la tecla ${key} no produjo una posición confirmada nueva (${JSON.stringify(
      moves.map((move) => ({ status: move.status, body: move.body ?? null })),
    )})`,
  );
  const record = {
    key,
    from: before,
    to: after,
    distanceToTarget:
      context.target === undefined
        ? null
        : Math.round(Math.hypot(after.x - context.target.x, after.y - context.target.y)),
    interactionRadius: context.radius ?? null,
    actionEnabled:
      context.actionTestId === undefined
        ? null
        : await page.getByTestId(context.actionTestId).isEnabled(),
    http: moves.map((move) => ({ status: move.status, body: move.body ?? null })),
    confirmationsAfterRelease: moves.filter((move) => move.at > releasedAt).length,
  };
  trace.push(record);
  process.stdout.write(`    paso ${context.label}: ${JSON.stringify(record)}\n`);
  return { before, after, moves };
}

/**
 * Camina hasta un lugar con controles existentes, paso a paso confirmado.
 * Si un paso sobrepasa el objetivo, la vuelta siguiente corrige la dirección
 * con la nueva posición del servidor. No se escribe ninguna coordenada.
 */
async function walkToPlace(page, place, network, tracePath, expectedWalls) {
  const target = { x: place.x, y: place.y };
  const trace = [];
  const writeTrace = () =>
    writeFileSync(
      tracePath,
      JSON.stringify({ target, radius: place.radius, steps: trace }, null, 2),
    );
  const initial = await settleMovement(page);
  assert.ok(initial !== null, 'sin posición confirmada antes de caminar al lugar');
  const initialRecord = {
    event: 'inicio',
    confirmed: initial,
    target,
    distance: Math.round(Math.hypot(initial.x - target.x, initial.y - target.y)),
    interactionRadius: place.radius,
    actionEnabled: await page.getByTestId('place-action').isEnabled(),
  };
  trace.push(initialRecord);
  process.stdout.write(`    lugar-caminata inicio: ${JSON.stringify(initialRecord)}\n`);
  writeTrace();
  let previous = initial;
  let unchanged = 0;
  try {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (await page.getByTestId('place-action').isEnabled()) {
        const stable = await settleMovement(page);
        if (await page.getByTestId('place-action').isEnabled()) {
          const finalRecord = {
            event: 'fin',
            confirmed: stable,
            target,
            distance: Math.round(Math.hypot(stable.x - target.x, stable.y - target.y)),
            interactionRadius: place.radius,
            actionEnabled: true,
          };
          trace.push(finalRecord);
          process.stdout.write(`    lugar-caminata fin: ${JSON.stringify(finalRecord)}\n`);
          writeTrace();
          return trace;
        }
      }
      const position = await readConfirmedPosition(page);
      assert.ok(position !== null, 'sin posición confirmada al acercarse al lugar');
      let key;
      // La banda vertical queda por debajo del borde sur del edificio; la
      // calle lateral está libre a esa altura. Cerca del objetivo se corrige
      // la altura antes de entrar en el radio.
      if (position.y < target.y - 250) {
        key = 's';
      } else if (position.y > target.y + 700) {
        key = 'w';
      } else if (position.x < target.x - 100) {
        key = 'd';
      } else if (position.x > target.x + 100) {
        key = 'a';
      } else {
        key = position.y < target.y ? 's' : 'w';
      }
      // Tras una pausa, el servidor concede hasta `maxStepMs` en un solo paso.
      // Si la tecla preferida cruzaría un edificio con ese paso máximo, se da
      // un único paso perpendicular seguro y confirmado; la vuelta siguiente
      // recalcula la dirección con la posición nueva.
      const directionByKey = { w: 'north', s: 'south', a: 'west', d: 'east' };
      const safeEndpoint = (candidate) => {
        const result = moveWithinZone(
          FIRST_NEIGHBORHOOD,
          position,
          directionByKey[candidate],
          FIRST_NEIGHBORHOOD.maxStepMs,
        );
        return result.ok ? result.position : null;
      };
      if (safeEndpoint(key) === null) {
        const candidates = (key === 'w' || key === 's' ? ['a', 'd'] : ['w', 's'])
          .map((candidate) => ({ candidate, endpoint: safeEndpoint(candidate) }))
          .filter((entry) => entry.endpoint !== null)
          .sort(
            (a, b) =>
              Math.hypot(a.endpoint.x - target.x, a.endpoint.y - target.y) -
              Math.hypot(b.endpoint.x - target.x, b.endpoint.y - target.y),
          );
        const prime = candidates[0];
        assert.ok(prime !== undefined, `sin tecla segura desde (${position.x}, ${position.y})`);
        // El paso preferido cruzaría el edificio con el paso máximo tras una
        // pausa. Se da primero un paso perpendicular seguro y confirmado; el
        // paso preferido llega después del intervalo de intención, así que el
        // servidor lo aplica pequeño y también se valida.
        await pressConfirmedStep(
          page,
          prime.candidate,
          network,
          trace,
          {
            label: `lugar-caminata (${prime.candidate})`,
            target,
            radius: place.radius,
            actionTestId: 'place-action',
          },
          expectedWalls,
        );
        const step = await pressConfirmedStep(
          page,
          key,
          network,
          trace,
          {
            label: `lugar-caminata (${prime.candidate}+${key})`,
            target,
            radius: place.radius,
            actionTestId: 'place-action',
          },
          expectedWalls,
        );
        if (step.after.x === previous.x && step.after.y === previous.y) unchanged += 1;
        else unchanged = 0;
        previous = step.after;
        assert.ok(
          unchanged < 4,
          `el personaje no avanza hacia el lugar: (${previous.x}, ${previous.y}) → (${target.x}, ${target.y})`,
        );
        continue;
      }
      const step = await pressConfirmedStep(
        page,
        key,
        network,
        trace,
        { label: 'lugar-caminata', target, radius: place.radius, actionTestId: 'place-action' },
        expectedWalls,
      );
      if (step.after.x === previous.x && step.after.y === previous.y) unchanged += 1;
      else unchanged = 0;
      previous = step.after;
      assert.ok(
        unchanged < 4,
        `el personaje no avanza hacia el lugar: (${previous.x}, ${previous.y}) → (${target.x}, ${target.y})`,
      );
    }
  } catch (error) {
    writeTrace();
    throw error;
  }
  writeTrace();
  throw new Error(`la acción contextual no se habilitó cerca de (${previous.x}, ${previous.y})`);
}

/**
 * Lleva al personaje a un punto confirmado al norte del mercado agropecuario
 * (dentro de su franja horizontal) para que el destino al sur exija rodearlo
 * de verdad. Camina paso a paso confirmado y solo acepta respuestas 200.
 */
async function stageNorthOfMarket(page, network, tracePath, expectedWalls) {
  const trace = [];
  const writeTrace = () =>
    writeFileSync(tracePath, JSON.stringify({ stage: 'north-of-market', steps: trace }, null, 2));
  const initial = await settleMovement(page);
  assert.ok(initial !== null, 'sin posición confirmada antes de preparar el rodeo');
  const initialRecord = { event: 'inicio', confirmed: initial };
  trace.push(initialRecord);
  process.stdout.write(`    ruta-obstaculo preparación: ${JSON.stringify(initialRecord)}\n`);
  writeTrace();
  let previous = initial;
  let unchanged = 0;
  try {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const position = await readConfirmedPosition(page);
      assert.ok(position !== null, 'sin posición confirmada durante la preparación del rodeo');
      if (
        position.y >= 7_500 &&
        position.y <= 9_900 &&
        position.x >= 5_200 &&
        position.x <= 8_600
      ) {
        const finalRecord = { event: 'norte-del-mercado', confirmed: position };
        trace.push(finalRecord);
        process.stdout.write(`    ruta-obstaculo norte: ${JSON.stringify(finalRecord)}\n`);
        writeTrace();
        return { initial, position, trace };
      }
      let key;
      if (position.y < 7_500) key = 's';
      else if (position.y > 9_900) key = 'w';
      else if (position.x < 5_200) key = 'd';
      else key = 'a';
      const step = await pressConfirmedStep(
        page,
        key,
        network,
        trace,
        { label: 'ruta-obstaculo-preparacion', target: { x: 6_900, y: 8_800 } },
        expectedWalls,
      );
      if (step.after.x === previous.x && step.after.y === previous.y) unchanged += 1;
      else unchanged = 0;
      previous = step.after;
      assert.ok(unchanged < 4, 'el personaje no avanza a la posición de partida del rodeo');
    }
  } catch (error) {
    writeTrace();
    throw error;
  }
  writeTrace();
  throw new Error(`no se alcanzó el norte del mercado: (${previous.x}, ${previous.y})`);
}

/** Registra en el navegador cada posición confirmada que pasa por el HUD. */
async function startHudTrajectory(page) {
  await page.evaluate(() => {
    const read = () => {
      const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
      const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
      if (match === null) return;
      const point = { x: Number(match[1]), y: Number(match[2]) };
      const list = Array.isArray(globalThis.__hudTrajectory) ? globalThis.__hudTrajectory : [];
      const last = list[list.length - 1];
      if (last === undefined || last.x !== point.x || last.y !== point.y) list.push(point);
      globalThis.__hudTrajectory = list;
    };
    globalThis.__hudTrajectory = [];
    read();
    globalThis.__hudTrajectoryTimer = setInterval(read, 25);
  });
}

async function stopHudTrajectory(page) {
  return page.evaluate(() => {
    clearInterval(globalThis.__hudTrajectoryTimer);
    return Array.isArray(globalThis.__hudTrajectory) ? globalThis.__hudTrajectory : [];
  });
}

/** Lee el texto visible del estado del destino. */
async function destinationStatusText(page) {
  return (await page.getByTestId('destination-status').textContent()) ?? '';
}

/**
 * Pulsa el botón con toque o ratón, sin forzar el gesto.
 */
async function pressCancel(page) {
  const button = page.getByTestId('destination-cancel');
  // El HUD se redibuja mientras la ruta avanza y Playwright puede esperar
  // indefinidamente a que el botón quede «estable». Se fuerza el gesto real
  // (mismo puntero, mismos eventos) y la prueba sigue exigiendo la petición y
  // la respuesta del servidor.
  if (page.viewportSize().width < 768) await button.tap({ timeout: 3000, force: true });
  else await button.click({ timeout: 3000, force: true });
}

async function stopDestination(page) {
  const cancel = page.getByTestId('destination-cancel');
  if (await cancel.isEnabled()) {
    try {
      await pressCancel(page);
    } catch (error) {
      if (!(await destinationStatusText(page)).includes('Llegaste')) throw error;
    }
  }
  await page
    .getByTestId('destination-status')
    .filter({ hasText: /cancelado|Llegaste/ })
    .waitFor({ timeout: 10000 });
  assert.equal(await cancel.isEnabled(), false);
  return destinationStatusText(page);
}

/** Espera un final de destino real: llegada, bloqueo o tiempo agotado. */
async function waitForDestinationOutcome(page, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const text = await destinationStatusText(page);
    if (text.includes('Llegaste')) return { outcome: 'arrived', text };
    if (text.includes('No se puede caminar')) return { outcome: 'unreachable', text };
    await sleep(100);
  }
  return { outcome: 'timeout', text: await destinationStatusText(page) };
}

/** Espera a que el HUD muestre una posición distinta de la anterior. */
async function waitForHudChange(page, previous, timeoutMs = 8_000) {
  try {
    await page.waitForFunction(
      (prev) => {
        const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
        const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
        return match !== null && (Number(match[1]) !== prev.x || Number(match[2]) !== prev.y);
      },
      previous,
      { timeout: timeoutMs, polling: 25 },
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Primera posición confirmada distinta de `previous`, tomada en la misma
 * evaluación del navegador que detecta el cambio. Así la aserción no depende
 * de una lectura posterior: en un runner lento otra actualización del HUD
 * podía llegar entre `waitForHudChange` y `readConfirmedPosition`.
 */
async function waitForFirstHudPosition(page, previous, timeoutMs = 8_000) {
  const handle = await page
    .waitForFunction(
      (prev) => {
        const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
        const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
        if (match === null) return null;
        const x = Number(match[1]);
        const y = Number(match[2]);
        if (x === prev.x && y === prev.y) return null;
        return { x, y, at: Date.now() };
      },
      previous,
      { timeout: timeoutMs, polling: 25 },
    )
    .catch(() => null);
  if (handle === null) return null;
  return await handle.jsonValue();
}

/** Avance recorrido sobre la polilínea canónica hasta el punto más cercano. */
function routeProgressOf(path, point) {
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestTravelled = 0;
  let accumulated = 0;
  for (let index = 1; index < path.length; index += 1) {
    const from = path[index - 1];
    const to = path[index];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    const t =
      length === 0
        ? 0
        : Math.max(
            0,
            Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy)),
          );
    const px = from.x + dx * t;
    const py = from.y + dy * t;
    const distance = Math.hypot(point.x - px, point.y - py);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestTravelled = accumulated + length * t;
    }
    accumulated += length;
  }
  return { distance: bestDistance, travelled: bestTravelled };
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

// Los controles DOM pueden desplazar el teléfono entre la rueda y cada
// arrastre. Un gesto sobre el panel no prueba la cámara aunque no haya POST.
async function dragScene(page, canvas, dx, dy, steps) {
  const box = await sceneCanvasBox(canvas);
  assert.ok(box, 'canvas disponible para arrastrar');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const onCanvas = await canvas.evaluate(
    (element, points) => points.every(([px, py]) => document.elementFromPoint(px, py) === element),
    [
      [x, y],
      [x + dx, y + dy],
    ],
  );
  assert.ok(onCanvas, 'el inicio y el final del arrastre deben alcanzar el canvas');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps });
  await page.mouse.up();
}

function scenePointOffset(box, point) {
  // El canvas se estira al tamaño real del elemento (960 × 640 de escena):
  // cada eje se escala por su propio ancho o alto. Suponer franjas FIT
  // desplazaba el toque en móvil y el destino caía lejos del punto pedido.
  return {
    x: (point.x * 0.04 * box.width) / 960,
    y: (point.y * 0.04 * box.height) / 640,
  };
}

async function clickScenePoint(page, canvas, point) {
  const box = await sceneCanvasBox(canvas);
  assert.ok(box !== null, 'el canvas de la escena debe tener caja visible');
  await canvas.click({ position: scenePointOffset(box, point) });
}

/** Igual que `clickScenePoint`, pero con un toque real de pantalla táctil. */
async function tapScenePoint(page, canvas, point) {
  const box = await sceneCanvasBox(canvas);
  assert.ok(box !== null, 'el canvas de la escena debe tener caja visible');
  const offset = scenePointOffset(box, point);
  // Toque absoluto con la caja ya visible: `locator.tap` puede volver a
  // desplazar la página y el evento llega a la escena en (0, 0).
  await page.touchscreen.tap(box.x + offset.x, box.y + offset.y);
}

/** Pulsa el marcador hasta que la selección muestra el lugar esperado. */
async function selectPlaceInScene(page, canvas, place) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await clickScenePoint(page, canvas, place);
    // Un clic que no cae en el marcador fija un destino de calle. Se cancela
    // al instante para que el personaje no se aleje mientras se reintenta.
    for (let poll = 0; poll < 40; poll += 1) {
      const selected = await page.getByTestId('place-selected-name').allTextContents();
      const state = { selected: selected.includes(place.name) };
      if (state.selected) return;
      if (await page.getByTestId('destination-cancel').isEnabled()) {
        await stopDestination(page);
        break;
      }
      await sleep(10);
    }
    await sleep(80);
  }
  throw new Error(`no se pudo seleccionar ${place.name} en la escena`);
}

/** Pulsa un punto de la escena con toque real en móvil y con clic en escritorio. */
async function pressScenePoint(page, canvas, point) {
  if ((page.viewportSize()?.width ?? 1024) < 768) {
    await tapScenePoint(page, canvas, point);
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
  if (await page.getByTestId('destination-cancel').isEnabled()) await stopDestination(page);
  await pressScenePoint(page, canvas, point);
  const started = await page
    .waitForFunction(
      () =>
        (document.querySelector('[data-testid="destination-status"]')?.textContent ?? '').includes(
          'Caminando',
        ),
      undefined,
      { timeout: 6_000 },
    )
    .then(() => true)
    .catch(() => false);
  if (!started) {
    const status =
      (await page
        .getByTestId('destination-status')
        .textContent()
        .catch(() => '?')) ?? '?';
    process.stdout.write(
      `    aviso: destino (${Math.round(point.x)}, ${Math.round(point.y)}) no inició (estado="${status}")\n`,
    );
    return null;
  }
  const text = await destinationStatusText(page);
  const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
  if (match === null) {
    process.stdout.write(`    aviso: el destino no muestra coordenadas ("${text}")\n`);
    return null;
  }
  return { x: Number(match[1]), y: Number(match[2]), text };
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
  const movementRequests = [];
  const consoleErrors = [];
  /** 422 concretos que el arnés aceptó como pared o borde esperado. */
  const expectedWalls = new Set();
  // Durante las interrupciones simuladas, el navegador registra errores de red
  // esperados; fuera de esa ventana cualquier error de consola es un fallo.
  let outageConsoleWindow = false;
  // Los rechazos 503/409 que la propia prueba provoca también aparecen como
  // error de consola; solo se toleran mientras dura esa comprobación.
  // Admitir una sola emisión de consola por respuesta simulada y URL exacta.
  const simulatedErrors = new Map();
  function simulateFailure(route, status, error) {
    simulatedErrors.set(route.request().url(), status);
    return route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify({ error }),
    });
  }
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
      const entry = {
        method: response.request().method(),
        url,
        status: response.status(),
        at: Date.now(),
      };
      network.push(entry);
      if (url.includes('/movement')) {
        // Cada movimiento tiene su cuerpo disponible antes de validar el lote.
        Object.defineProperty(entry, 'ready', {
          enumerable: false,
          value: response
            .text()
            .then((body) => {
              // La respuesta de destino incluye la ruta canónica completa.
              entry.body = body.slice(0, 50_000);
            })
            .catch(() => undefined),
        });
      }
    }
  });
  // Diagnóstico: una petición enviada sin respuesta no aparece en `network`.
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/movement')) {
      movementRequests.push({ at: Date.now(), url: request.url() });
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
    const url = message.location().url;
    const failure =
      /^Failed to load resource: the server responded with a status of (503|409)\b/.exec(text);
    if (failure && simulatedErrors.get(url) === Number(failure[1])) {
      simulatedErrors.delete(url);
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
      // Una captura desplaza automáticamente la página. Medir antes para
      // detectar la entrada desde un dock situado por debajo del viewport.
      const visible = await canvas.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= window.innerHeight;
      });
      assert.ok(visible, 'el barrio debe abrirse dentro de la pantalla');
      const shot = await canvas.screenshot();
      const stats = pixels(shot);
      assert.ok(stats.colors > 5, `el canvas debe tener una escena real (${stats.colors} colores)`);
      assert.ok(stats.orange > 20, 'debe verse el personaje naranja de la escena');
      const assets = await canvas.evaluate((element) => ({
        loaded: Number(element.dataset.assetsLoaded ?? 0),
        failed: element.dataset.assetsFailed ?? '',
        doors: Number(element.dataset.doors ?? 0),
      }));
      assert.equal(
        assets.loaded,
        7,
        `deben cargar los 7 recursos Phaser del mundo; cargaron ${assets.loaded}`,
      );
      assert.equal(assets.failed, 'none', `no debe fallar ningún recurso: ${assets.failed}`);
      assert.equal(assets.doors, 5, 'el piloto debe marcar las 5 puertas con interior');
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
      await walkToPlace(
        page,
        bodega,
        network,
        path.join(dir, 'lugar-caminata-en-alcance-trace.json'),
        expectedWalls,
      );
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

    await step('interior-bodega', async () => {
      const trace = { viewport: viewport.name, steps: [] };
      const writeTrace = () =>
        writeFileSync(path.join(dir, 'interior-bodega-trace.json'), JSON.stringify(trace, null, 2));
      try {
        const readInterior = () =>
          canvas.evaluate((element) => ({
            interior: element.dataset.interior ?? '',
            loaded: Number(element.dataset.interiorAssetsLoaded ?? 0),
            failed: element.dataset.interiorAssetsFailed ?? '',
            x: Number(element.dataset.interiorX ?? Number.NaN),
            y: Number(element.dataset.interiorY ?? Number.NaN),
          }));
        const readDoor = async () => ({
          position: await readConfirmedPosition(page),
          place: await page.getByTestId('place-selected-name').textContent(),
          actionEnabled: await page.getByTestId('place-action').isEnabled(),
          location: (await page.getByTestId('hud-location').textContent()) ?? '',
        });
        const holdKeyUntil = async (key, check, timeoutMs = 8_000) => {
          await page.keyboard.down(key);
          const start = Date.now();
          let done = false;
          try {
            while (Date.now() - start < timeoutMs) {
              if (await check()) {
                done = true;
                break;
              }
              await sleep(25);
            }
          } finally {
            await page.keyboard.up(key);
          }
          await ensureMovementKeysReleased(page, key);
          return done;
        };

        // Estar dentro del radio del lugar no garantiza estar a ≤ 30 px de la
        // puerta (el radio del lugar es mayor). Si la puerta aún no se ofrece,
        // se camina con pasos confirmados hasta el vano real del edificio.
        const doorVisible = () =>
          page
            .getByTestId('door-prompt')
            .isVisible()
            .catch(() => false);
        if (!(await doorVisible())) {
          const scenes = JSON.parse(
            readFileSync(
              path.join(REPO_ROOT, 'apps/web/src/game/territory/data/playable-scenes.json'),
              'utf8',
            ),
          ).scenes;
          const pilot = scenes.find((entry) => entry.sceneId === 'barrio-primer-encuentro');
          const building = pilot?.buildings.find((entry) => entry.archetype === 'bodega');
          assert.ok(building !== undefined, 'la escena del piloto debe incluir la bodega');
          // El centro del lugar está dentro del radio de la puerta. Si el
          // paseo por teclado terminó en el borde del radio del lugar, se sale
          // un paso y se usa "Caminar hasta aquí": el servidor lleva al centro
          // exacto sin depender del tamaño de paso del teclado.
          const walk = page.getByTestId('place-walk');
          if (!(await walk.isVisible())) {
            await holdKeyUntil('s', () => walk.isVisible(), 8_000);
          }
          assert.ok(await walk.isVisible(), 'el botón Caminar hasta aquí debe estar disponible');
          await walk.click();
          // El estado anterior (p. ej. «No se puede caminar hasta ahí» de un
          // toque previo) sigue en el DOM hasta que React pinta esta intención.
          // Se espera el estado nuevo antes de leer el desenlace.
          const started = await page
            .waitForFunction(
              () =>
                (
                  document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
                ).includes('Caminando'),
              undefined,
              { timeout: 8_000 },
            )
            .then(() => true)
            .catch(() => false);
          assert.ok(started, 'caminar al lugar debe iniciar el destino');
          const outcome = await waitForDestinationOutcome(page, 20_000);
          assert.equal(outcome.outcome, 'arrived', `caminar al lugar no llegó: ${outcome.text}`);
          assert.ok(await doorVisible(), 'la puerta debe ofrecerse tras caminar al lugar');
        }
        // El jugador sigue dentro del radio de la bodega: la puerta se ofrece.
        await page.getByTestId('door-prompt').waitFor({ state: 'visible', timeout: 10_000 });
        const before = await readDoor();
        trace.steps.push({ event: 'antes-de-entrar', ...before });
        await page.getByTestId('door-action').click();
        // El HUD debe aparecer en cuanto se entra, sin moverse ni acercarse a
        // ningún mueble: la regresión de create() emite el estado inicial.
        await page.getByTestId('interior-hud').waitFor({ state: 'visible', timeout: 10_000 });
        assert.equal(await page.getByTestId('interior-label').textContent(), 'Bodega');
        assert.equal(
          await page.getByTestId('interior-exit').isVisible(),
          true,
          'el botón táctil de salida debe estar disponible sin acercarse a muebles',
        );
        assert.equal(
          await page.getByTestId('interior-action').count(),
          0,
          'sin acercarse a un mueble no debe haber acción de interacción',
        );
        const inside = await readInterior();
        assert.equal(inside.interior, 'bodega', 'la escena interior debe declarar su plantilla');
        assert.equal(inside.loaded, 1, 'el atlas de muebles debe cargarse al entrar');
        assert.equal(
          inside.failed,
          'none',
          `no debe fallar ningún recurso interior: ${inside.failed}`,
        );
        assert.deepEqual(
          { x: inside.x, y: inside.y },
          { x: 320, y: 406 },
          'el jugador aparece en la entrada de la bodega',
        );
        trace.steps.push({ event: 'dentro', ...inside });
        await sleep(350);
        await canvas.screenshot({ path: path.join(dir, 'interior-bodega.png') });
        // Salir devuelve al barrio con la misma posición y el mismo contexto.
        await page.getByTestId('interior-exit').click();
        await page.getByTestId('interior-hud').waitFor({ state: 'hidden', timeout: 10_000 });
        const exited = await readInterior();
        assert.equal(
          exited.interior,
          '',
          'al salir se limpia el diagnóstico de la escena interior',
        );
        assert.equal(exited.loaded, 0, 'al salir se libera el atlas interior');
        await page.getByTestId('door-prompt').waitFor({ state: 'visible', timeout: 10_000 });
        // La salida del interior devuelve el foco al HUD del barrio; se espera a
        // que el botón del lugar termine de reactivarse antes de leerlo.
        await page
          .waitForFunction(
            () => {
              const button = document.querySelector('[data-testid="place-action"]');
              return button instanceof globalThis.HTMLButtonElement && !button.disabled;
            },
            undefined,
            { timeout: 2_000 },
          )
          .catch(() => undefined);
        const after = await readDoor();
        assert.equal(after.place, before.place);
        assert.equal(after.actionEnabled, true);
        assert.match(after.location, /Bodega/);
        assert.deepEqual(
          after.position,
          before.position,
          'salir del interior conserva la posición confirmada del barrio',
        );
        trace.steps.push({ event: 'tras-salir', ...after, ...exited });
        // Reentrar y caminar hasta el mostrador: la acción reutiliza Economía.
        await page.getByTestId('door-action').click();
        await page.getByTestId('interior-hud').waitFor({ state: 'visible', timeout: 10_000 });
        const reentered = await readInterior();
        assert.equal(reentered.interior, 'bodega');
        assert.equal(reentered.loaded, 1, 'al reentrar se vuelve a cargar el atlas interior');
        assert.equal(reentered.failed, 'none');
        const reachedX = await holdKeyUntil('ArrowRight', async () => {
          const state = await readInterior();
          return Number.isFinite(state.x) && state.x >= 420;
        });
        assert.equal(reachedX, true, 'la bodega debe permitir caminar hasta el mostrador');
        const reachedAction = await holdKeyUntil('ArrowUp', async () =>
          page
            .getByTestId('interior-action')
            .isVisible()
            .catch(() => false),
        );
        assert.equal(reachedAction, true, 'la acción del mostrador debe aparecer al acercarse');
        assert.match(
          (await page.getByTestId('interior-action').textContent()) ?? '',
          /Atender el mostrador/,
        );
        const atCounter = await readInterior();
        trace.steps.push({ event: 'mostrador', ...atCounter });
        // Abrir otra app con el interior detrás (suspensión por `active=false`):
        // E, WASD y un clic no deben ejecutar acciones ni mover al jugador.
        await page.getByTestId('hud-phone').click();
        await page.getByTestId('nav-chat').waitFor({ state: 'visible', timeout: 20_000 });
        await page.getByTestId('nav-chat').click();
        await page.getByTestId('chat-app').waitFor({ state: 'visible', timeout: 20_000 });
        const hiddenBefore = await readInterior();
        await page.keyboard.press('e');
        await page.keyboard.down('w');
        await sleep(120);
        await page.keyboard.up('w');
        await page.keyboard.down('d');
        await sleep(120);
        await page.keyboard.up('d');
        if (await canvas.isVisible().catch(() => false)) {
          const box = await sceneCanvasBox(canvas);
          if (box !== null) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        } else {
          await page.getByTestId('chat-app').click({ position: { x: 4, y: 4 } });
        }
        await sleep(450);
        const hiddenAfter = await readInterior();
        assert.equal(
          await page.getByTestId('economy-app').count(),
          0,
          'la tecla E con la app abierta no debe abrir Economía de forma oculta',
        );
        assert.equal(hiddenAfter.interior, 'bodega', 'la escena interior debe seguir detrás');
        assert.deepEqual(
          { x: hiddenAfter.x, y: hiddenAfter.y },
          { x: hiddenBefore.x, y: hiddenBefore.y },
          'el interior no debe moverse con entrada oculta',
        );
        trace.steps.push({
          event: 'app-oculta',
          before: { x: hiddenBefore.x, y: hiddenBefore.y },
          after: { x: hiddenAfter.x, y: hiddenAfter.y },
        });
        // Volver a Mundo: mismo interior, misma posición y la acción sigue viva.
        await page.getByTestId('nav-world').click();
        await page.getByTestId('world-app').waitFor({ state: 'visible', timeout: 20_000 });
        await page.getByTestId('interior-hud').waitFor({ state: 'visible', timeout: 10_000 });
        const afterApp = await readInterior();
        assert.equal(afterApp.interior, 'bodega');
        assert.deepEqual(
          { x: afterApp.x, y: afterApp.y },
          { x: atCounter.x, y: atCounter.y },
          'volver a Mundo conserva la posición interior',
        );
        assert.match(
          (await page.getByTestId('interior-action').textContent()) ?? '',
          /Atender el mostrador/,
          'la interacción del mostrador sigue disponible al volver a Mundo',
        );
        await page.getByTestId('interior-action').click();
        await page.getByTestId('economy-app').waitFor({ state: 'visible', timeout: 20_000 });
        await page.getByTestId('nav-world').click();
        await page.getByTestId('world-app').waitFor({ state: 'visible', timeout: 20_000 });
        await canvas.waitFor({ state: 'visible', timeout: 20_000 });
        // Continuidad de la sesión al volver al mundo desde Economía: el
        // interior sigue abierto (no se pierde el estado local) y la posición
        // confirmada del barrio no cambió.
        await page.getByTestId('interior-hud').waitFor({ state: 'visible', timeout: 10_000 });
        assert.equal(await page.getByTestId('interior-label').textContent(), 'Bodega');
        const back = await readDoor();
        const backCanvas = await readInterior();
        assert.equal(backCanvas.interior, 'bodega', 'volver al mundo conserva la escena interior');
        assert.equal(backCanvas.loaded, 1, 'volver al mundo conserva el atlas interior cargado');
        assert.equal(back.place, before.place, 'volver al mundo conserva el lugar seleccionado');
        assert.match(back.location, /Bodega/);
        assert.deepEqual(
          back.position,
          before.position,
          'volver al mundo conserva la posición confirmada del servidor',
        );
        trace.steps.push({ event: 'vuelta-al-mundo', ...back, ...backCanvas });
        // Salir del interior devuelve al barrio con posición y contexto.
        await page.getByTestId('interior-exit').click();
        await page.getByTestId('interior-hud').waitFor({ state: 'hidden', timeout: 10_000 });
        const exitedFinal = await readInterior();
        assert.equal(exitedFinal.interior, '');
        assert.equal(exitedFinal.loaded, 0, 'al salir se libera el atlas interior');
        await page.getByTestId('door-prompt').waitFor({ state: 'visible', timeout: 10_000 });
        await page
          .waitForFunction(
            () => {
              const button = document.querySelector('[data-testid="place-action"]');
              return button instanceof globalThis.HTMLButtonElement && !button.disabled;
            },
            undefined,
            { timeout: 2_000 },
          )
          .catch(() => undefined);
        const backAfterExit = await readDoor();
        assert.equal(backAfterExit.place, before.place);
        assert.equal(backAfterExit.actionEnabled, true);
        assert.match(backAfterExit.location, /Bodega/);
        assert.deepEqual(
          backAfterExit.position,
          before.position,
          'salir tras volver de Economía conserva la posición confirmada',
        );
        trace.steps.push({ event: 'vuelta-al-barrio', ...backAfterExit, ...exitedFinal });
        writeTrace();
      } catch (error) {
        writeTrace();
        throw error;
      }
    });

    await step('lugar-al-alejarse', async () => {
      await leavePlace(page, network, expectedWalls);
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
      await walkToPlace(
        page,
        bodega,
        network,
        path.join(dir, 'lugar-caminata-abre-app-trace.json'),
        expectedWalls,
      );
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
      for (let attempt = 0; attempt < 6 && !touched; attempt += 1) {
        await tapScenePoint(page, canvas, bodega);
        // Se sondea cada 10 ms: si el toque no cae en el marcador fija un
        // destino de calle y se cancela en el mismo instante, antes de que la
        // escena envíe un paso y aleje al personaje del lugar.
        for (let poll = 0; poll < 40 && !touched; poll += 1) {
          const selected = await page.getByTestId('place-selected-name').allTextContents();
          const state = { selected: selected.includes(bodega.name) };
          if (state.selected) {
            touched = true;
            break;
          }
          if (await page.getByTestId('destination-cancel').isEnabled()) {
            await stopDestination(page);
            break;
          }
          await sleep(10);
        }
        if (!touched) await sleep(80);
      }
      assert.equal(touched, true, 'el toque en el marcador debe seleccionar el lugar');
      assert.equal(await page.getByTestId('place-selected-name').textContent(), bodega.name);
      // Si quedó un destino de un toque anterior, se cancela antes de probar
      // el control táctil para medir solo su paso.
      if (await page.getByTestId('destination-cancel').isEnabled()) await stopDestination(page);
      // Un vecino seleccionado no debe borrar el lugar elegido.
      // `npc-selection` y `npc-detail` comparten prefijo con las filas: se
      // apunta al botón de la lista, no al panel de selección.
      const npcRows = page.locator('ul.npc-list button[data-testid^="npc-"]');
      assert.ok((await npcRows.count()) > 0, 'la lista de vecinos debe tener filas');
      const firstNpc = npcRows.first();
      await firstNpc.click();
      await page.getByTestId('npc-detail').waitFor({ timeout: 10_000 });
      assert.equal(await page.getByTestId('place-selected-name').textContent(), bodega.name);
      assert.ok(
        (await page.locator('[data-testid^="npc-"]').count()) > 0,
        'los vecinos deben seguir listados después del toque en el marcador',
      );
      assert.equal(
        await page.locator('.touch-controls').count(),
        0,
        'no debe existir cruceta táctil',
      );
    });
    await step('ruta-obstaculo', async () => {
      // Escenario independiente del destino genérico: prepara al personaje al
      // norte del mercado agropecuario (x 5 000–8 800, y 10 000–12 600) y fija
      // un destino al sur. Como la salida está dentro de la franja horizontal
      // del edificio, la única ruta posible rodea el mercado por un costado.
      const staged = await stageNorthOfMarket(
        page,
        network,
        path.join(dir, 'ruta-obstaculo-preparacion-trace.json'),
        expectedWalls,
      );
      assert.ok(
        staged.position.y < 10_000 && staged.position.x > 5_000 && staged.position.x < 8_800,
        `la salida del rodeo debe estar al norte del mercado: (${staged.position.x}, ${staged.position.y})`,
      );
      const start = await readConfirmedPosition(page);
      // Un punto de calle al sureste: lejos del marcador táctil del mercado
      // (6 900, 13 100) para que el toque fije un destino y no elija el lugar.
      await startHudTrajectory(page);
      const from = network.length;
      // Varios puntos de calle al sur del mercado: un toque puede caer junto a
      // un vecino (la escena entonces no fija destino) o fuera de la vista.
      let chosen = null;
      for (const point of [
        { x: 10_000, y: 13_400 },
        { x: 10_400, y: 13_800 },
        { x: 4_200, y: 13_400 },
        { x: 11_600, y: 13_400 },
        { x: 9_500, y: 12_900 },
      ]) {
        const candidate = await startDestination(page, canvas, point);
        if (candidate !== null && candidate.y > 12_600) {
          chosen = candidate;
          break;
        }
      }
      assert.ok(chosen !== null, 'el destino al sur del mercado debe aceptar el recorrido');
      const target = { x: chosen.x, y: chosen.y };
      assert.ok(
        target.y > 12_600,
        `el destino debe quedar al sur del mercado: (${target.x}, ${target.y})`,
      );
      const outcome = await waitForDestinationOutcome(page, 120_000);
      const trajectory = await stopHudTrajectory(page);
      assert.equal(
        outcome.outcome,
        'arrived',
        `el rodeo alrededor del mercado debe llegar (estado: ${outcome.text})`,
      );
      const end = await settleMovement(page);
      assert.ok(end !== null, 'debe existir posición confirmada al final del rodeo');
      const remaining = Math.hypot(end.x - target.x, end.y - target.y);
      assert.ok(
        remaining <= 3_200,
        `el rodeo debe terminar junto al destino (quedan ${Math.round(remaining)})`,
      );
      const moves = await inspectMovements(network, from);
      validateMovements(moves, 'ruta-obstaculo', { expectedWalls });
      assert.ok(
        moves.some((move) => {
          if (move.status !== 200) return false;
          try {
            const body = JSON.parse(move.body ?? '{}');
            return body.route?.status === 'active' || body.route?.status === 'arrived';
          } catch {
            return false;
          }
        }),
        'el servidor debe aceptar la ruta de destino y devolver su identificador',
      );
      // Rodeo real: la ruta canónica devuelta por el servidor atraviesa la
      // franja vertical del mercado por fuera de su huella horizontal. Si el
      // sondeo del HUD saltó ese tramo, se comprueba la ruta autoritativa.
      const aroundMarket = trajectory.filter(
        (point) => point.y > 10_100 && point.y < 12_500 && (point.x <= 5_000 || point.x >= 8_800),
      );
      const routePaths = moves.flatMap((move) => {
        try {
          const body = JSON.parse(move.body ?? '{}');
          return Array.isArray(body.route?.path) ? [body.route.path] : [];
        } catch {
          return [];
        }
      });
      const insideFootprint = (point) =>
        point.x > 5_000 && point.x < 8_800 && point.y > 10_000 && point.y < 12_600;
      const pathGoesAround = routePaths.some((routePath) =>
        routePath.some(
          (point) => point.y > 10_100 && point.y < 12_500 && (point.x <= 5_000 || point.x >= 8_800),
        ),
      );
      assert.ok(
        aroundMarket.length > 0 || pathGoesAround,
        `el recorrido debe rodear el mercado; trayectoria: ${JSON.stringify(trajectory)}`,
      );
      const insideMarket = trajectory.filter(insideFootprint);
      assert.equal(
        insideMarket.length,
        0,
        'ninguna posición confirmada puede quedar dentro del mercado',
      );
      assert.equal(
        routePaths.some((routePath) => routePath.some(insideFootprint)),
        false,
        'la ruta canónica del servidor no puede entrar en el mercado',
      );
      writeFileSync(
        path.join(dir, 'ruta-obstaculo-trace.json'),
        JSON.stringify(
          {
            start,
            target,
            end,
            remaining: Math.round(remaining),
            moves: moves.map((move) => ({ status: move.status, body: move.body ?? null })),
            trajectory,
          },
          null,
          2,
        ),
      );
      await page.locator('.game-panel').screenshot({ path: path.join(dir, 'ruta-obstaculo.png') });
    });

    await step('destino-toque', async () => {
      // Prueba independiente del rodeo: tocar la calle fija un destino que no
      // está bloqueado y el servidor confirma cada paso hasta llegar.
      const start = await settleMovement(page);
      assert.ok(start !== null, 'debe existir posición confirmada antes del destino');
      const candidates = destinationCandidates(start);
      let target = null;
      let afterFirst = null;
      let end = null;
      let chosenMoves = null;
      for (const candidate of candidates) {
        const from = network.length;
        const actual = await startDestination(page, canvas, candidate);
        if (actual === null) continue;
        const first = await waitForFirstHudPosition(page, start, 8_000);
        assert.ok(first !== null, 'el destino debe confirmar al menos un paso');
        const outcome = await waitForDestinationOutcome(page, 45_000);
        assert.equal(
          outcome.outcome,
          'arrived',
          `el destino elegido (${actual.x}, ${actual.y}) debe llegar (estado: ${outcome.text})`,
        );
        const reached = await settleMovement(page);
        assert.ok(reached !== null, 'debe existir posición confirmada al llegar');
        const moves = await inspectMovements(network, from);
        validateMovements(moves, `destino-toque (${actual.x},${actual.y})`, {
          expectedWalls,
        });
        assert.ok(
          moves.length >= 1,
          'tocar el terreno debe enviar una intención de destino y el servidor confirmar la ruta',
        );
        const remaining = Math.hypot(reached.x - actual.x, reached.y - actual.y);
        assert.ok(
          remaining <= 3_200,
          `el personaje debe terminar junto al destino (quedan ${Math.round(remaining)})`,
        );
        target = { x: actual.x, y: actual.y };
        afterFirst = first;
        end = reached;
        chosenMoves = moves;
        break;
      }
      assert.ok(
        target !== null && afterFirst !== null && end !== null && chosenMoves !== null,
        'al menos un destino de la calle debe llegar de verdad',
      );
      // Tocar fija un destino, no teletransporta. La ruta la avanza el reloj
      // continuo del servidor: la primera posición confirmada debe estar sobre
      // la ruta canónica, no haber alcanzado el destino y no adelantar el
      // avance que corresponde al tiempo transcurrido desde `startedAtMs`.
      const destinationMove = chosenMoves.find(
        (move) =>
          move.method === 'POST' &&
          move.url.includes('/movement/destination') &&
          move.status === 200,
      );
      assert.ok(destinationMove?.body, 'debe existir la respuesta de destino con su ruta canónica');
      const destinationBody = JSON.parse(destinationMove.body);
      const route = destinationBody.route;
      assert.ok(
        route?.status === 'active' && Array.isArray(route.path) && route.path.length >= 2,
        'la respuesta de destino debe incluir la ruta activa',
      );
      const progress = routeProgressOf(route.path, afterFirst);
      assert.ok(
        progress.distance <= 2,
        `la primera posición confirmada debe estar sobre la ruta (distancia ${progress.distance})`,
      );
      assert.ok(
        progress.travelled > 0 && progress.travelled < route.routeLength,
        'tocar la calle no debe llevar al personaje al destino de golpe',
      );
      const elapsedMs = Math.max(0, afterFirst.at - route.startedAtMs);
      const expectedAdvance = Math.floor((3_000 * elapsedMs) / 1_000);
      assert.ok(
        progress.travelled <= expectedAdvance + 100,
        `el avance (${Math.round(progress.travelled)}) no puede superar el del reloj del servidor (${expectedAdvance})`,
      );
      writeFileSync(
        path.join(dir, 'destino-toque-trace.json'),
        JSON.stringify(
          {
            start,
            target,
            afterFirst,
            end,
            moves: chosenMoves.map((move) => ({ status: move.status, body: move.body ?? null })),
          },
          null,
          2,
        ),
      );
      await page.locator('.game-panel').screenshot({ path: path.join(dir, 'destino-llegada.png') });
    });

    await step('destino-cancelado', async () => {
      const current = await settleMovement(page);
      // Primero las esquinas opuestas: la ruta dura varios segundos aunque el
      // HUD tarde en confirmar el primer tramo, y sigue activa al pulsar la
      // tecla de cancelación.
      const candidates = [
        { x: 800, y: 800 },
        { x: 23_000, y: 15_000 },
        { x: 800, y: 15_000 },
        { x: 23_000, y: 800 },
        ...destinationCandidates(current, [
          { x: 8_600, y: 7_600 },
          { x: 12_500, y: 6_500 },
          { x: 3_500, y: 9_500 },
          { x: 14_500, y: 12_000 },
        ]),
      ];
      let walking = false;
      let from = network.length;
      for (const candidate of candidates) {
        from = network.length;
        if ((await startDestination(page, canvas, candidate)) !== null) {
          walking = true;
          break;
        }
      }
      assert.equal(walking, true, 'un destino caminable debe iniciar el recorrido');
      const moved = await waitForHudChange(page, current, 8_000);
      assert.equal(moved, true, 'el destino debe confirmar al menos un paso antes de cancelar');
      const destinationMoves = await inspectMovements(network, from);
      validateMovements(destinationMoves, 'destino-cancelado (tramo automático)', {
        expectedWalls,
      });
      assert.equal(
        await page.getByTestId('destination-cancel').isEnabled(),
        true,
        'la ruta debe seguir activa al pulsar la tecla de cancelación',
      );
      const cancelFrom = network.length;
      // La pulsación puede perderse si coincide con un repintado o un cambio
      // de foco: se mantiene la tecla hasta que el servidor recibe la
      // intención y se reintenta la pulsación como máximo dos veces. La
      // aserción sigue exigiendo la cancelación real de la ruta.
      await page.evaluate(() => {
        globalThis.__cancelKeys = [];
        globalThis.__cancelKeyProbe = (event) => {
          const describe = (node) =>
            node instanceof Element
              ? `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}${
                  node.getAttribute('data-testid') ? `[${node.getAttribute('data-testid')}]` : ''
                }`
              : 'ninguno';
          globalThis.__cancelKeys.push({
            key: event.key,
            target: describe(event.target),
            active: describe(document.activeElement),
          });
        };
        window.addEventListener('keydown', globalThis.__cancelKeyProbe, true);
      });
      const requestsBefore = movementRequests.length;
      let command = null;
      // Pulsaciones breves (una intención cada una) en vez de mantener la tecla:
      // mantenerla durante segundos llena la cola del cliente (queue_full) si
      // la primera petición tarda, y oculta el motivo real.
      for (let attempt = 0; attempt < 5 && command === null; attempt += 1) {
        await page.keyboard.press('ArrowRight', { delay: 60 });
        try {
          command = await waitForMovement(network, cancelFrom, 1500);
        } catch {
          await sleep(250);
        }
      }
      const browserDiagnostics = await page.evaluate(() => {
        window.removeEventListener('keydown', globalThis.__cancelKeyProbe, true);
        const text = (id) =>
          document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null;
        const canvas = document.querySelector('canvas');
        return {
          keys: globalThis.__cancelKeys,
          activeElement:
            document.activeElement instanceof Element
              ? `${document.activeElement.tagName.toLowerCase()}[${document.activeElement.getAttribute('data-testid') ?? ''}]`
              : null,
          destination: text('destination-status'),
          movement: text('movement-status'),
          hud: text('hud-metrics'),
          dataset: canvas ? { ...canvas.dataset } : null,
        };
      });
      const diagnostics = {
        ...browserDiagnostics,
        sent: movementRequests
          .slice(requestsBefore)
          .map((request) => request.url.replace(/^https?:\/\/[^/]+/, '')),
      };
      assert.ok(
        command !== null,
        `la tecla de cancelación debe llegar al servidor: ${JSON.stringify(diagnostics)}`,
      );
      await command.ready;
      assert.equal(command.status, 200);
      assert.equal(JSON.parse(command.body).route.status, 'cancelled');
      await page
        .getByTestId('destination-status')
        .filter({ hasText: 'cancelado' })
        .waitFor({ timeout: 5000 });
      assert.equal(await page.getByTestId('destination-cancel').isEnabled(), false);
      await settleMovement(page);
      validateMovements(
        await inspectMovements(network, cancelFrom),
        'destino-cancelado (control manual)',
        {
          allowWall: true,
          expectedWalls,
        },
      );
    });

    await step('destino-cancelado-puntero-real', async () => {
      // El gesto debe alcanzar el control y cerrar la ruta en el servidor.
      const current = await settleMovement(page);
      assert.ok(
        current !== null,
        'se requiere una posición confirmada antes de la prueba de puntero',
      );
      const candidates = destinationCandidates(current, [
        { x: 14_500, y: 12_000 },
        { x: 12_500, y: 6_500 },
        { x: 8_600, y: 7_600 },
        { x: 3_500, y: 9_500 },
      ]);
      let started = false;
      for (const candidate of candidates) {
        if ((await startDestination(page, canvas, candidate)) !== null) {
          started = true;
          break;
        }
      }
      assert.equal(started, true, 'debe existir un destino caminable para probar el botón');
      assert.equal(
        await waitForHudChange(page, current, 8_000),
        true,
        'el servidor debe confirmar movimiento antes de pulsar cancelar',
      );

      const cancel = page.getByTestId('destination-cancel');
      await page.waitForFunction(
        () => {
          const button = document.querySelector('[data-testid="destination-cancel"]');
          return button instanceof globalThis.HTMLButtonElement && !button.disabled;
        },
        undefined,
        { timeout: 5_000 },
      );
      const bounds = await cancel.boundingBox();
      assert.ok(bounds !== null, 'el botón de cancelar debe tener un área visible');
      assert.ok(
        bounds.width >= 32 && bounds.height >= 24,
        'el objetivo de puntero debe tener tamaño usable',
      );

      const [response] = await Promise.all([
        page.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            new URL(res.url()).pathname.endsWith('/players/me/movement/destination/cancel') &&
            res.status() === 200,
          { timeout: 5_000 },
        ),
        pressCancel(page),
      ]);
      assert.equal((await response.json()).route.status, 'cancelled');
      await page.waitForFunction(
        () =>
          (document.querySelector('[data-testid="destination-status"]')?.textContent ?? '')
            .toLowerCase()
            .includes('cancelado'),
        undefined,
        { timeout: 5_000 },
      );
      assert.equal(
        await cancel.isEnabled(),
        false,
        'tras el clic real el control debe quedar deshabilitado',
      );
      await settleMovement(page);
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

    await step('camara-libre-y-rueda', async () => {
      // NC-105: seguimiento predeterminado, modo libre con arrastre y vuelta a
      // seguimiento. La cámara no mueve al personaje ni fija destinos.
      assert.match((await page.getByTestId('camera-mode').textContent()) ?? '', /Cámara libre/);
      const before = await settleMovement(page);
      assert.ok(before !== null, 'sin posición confirmada antes de la cámara');
      assert.equal((await page.getByTestId('zoom-level').textContent())?.trim(), '1×');
      const box = await sceneCanvasBox(canvas);
      assert.ok(box !== null, 'canvas visible para rueda y arrastre');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, -300);
      await page.waitForFunction(
        () => document.querySelector('[data-testid="zoom-level"]')?.textContent?.trim() !== '1×',
        undefined,
        { timeout: 5_000 },
      );
      const wheelZoom = (await page.getByTestId('zoom-level').textContent())?.trim() ?? '';
      assert.notEqual(wheelZoom, '1×', 'la rueda debe cambiar el zoom');
      const wheelFrom = network.length;
      await page.getByTestId('camera-mode').click();
      await page.getByTestId('camera-follow').waitFor({ timeout: 5_000 });
      await dragScene(page, canvas, 90, 40, 6);
      await sleep(400);
      const afterDrag = await settleMovement(page);
      assert.deepEqual(afterDrag, before, 'arrastrar la cámara no mueve al personaje');
      const dragMoves = await inspectMovements(network, wheelFrom);
      assert.equal(dragMoves.length, 0, 'arrastrar la cámara no genera destino ni movimiento');
      assert.equal(
        await page.getByTestId('destination-cancel').isEnabled(),
        false,
        'arrastrar en cámara libre no inicia un destino',
      );
      await page.getByTestId('camera-follow').click();
      await page.waitForFunction(
        () =>
          (document.querySelector('[data-testid="camera-mode"]')?.textContent ?? '').includes(
            'Cámara libre',
          ),
        undefined,
        { timeout: 5_000 },
      );
      // Se restaura el zoom 1× con los botones accesibles.
      for (let attempt = 0; attempt < 6; attempt += 1) {
        if ((await page.getByTestId('zoom-level').textContent())?.trim() === '1×') break;
        if (await page.getByTestId('zoom-out').isEnabled())
          await page.getByTestId('zoom-out').click();
        else break;
        await sleep(250);
      }
      assert.equal((await page.getByTestId('zoom-level').textContent())?.trim(), '1×');

      // NC-105: arrastrar en modo seguimiento tampoco mueve al personaje ni
      // fija un destino. El gesto pasa a cámara libre y el HUD lo refleja.
      assert.match((await page.getByTestId('camera-mode').textContent()) ?? '', /Cámara libre/);
      const followBefore = await settleMovement(page);
      const followFrom = network.length;
      await dragScene(page, canvas, 80, 30, 5);
      await sleep(400);
      assert.deepEqual(
        await settleMovement(page),
        followBefore,
        'arrastrar en modo seguimiento no mueve al personaje',
      );
      assert.equal(
        (await inspectMovements(network, followFrom)).length,
        0,
        'arrastrar en modo seguimiento no genera destino ni movimiento',
      );
      await page.getByTestId('camera-follow').waitFor({ timeout: 5_000 });
      await page.getByTestId('camera-follow').click();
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
      assert.ok(
        (await walk.count()) > 0,
        'debe existir la alternativa accesible Caminar hasta aquí',
      );
      const current = await settleMovement(page);
      const from = network.length;
      await walk.click();
      await page.waitForFunction(
        () =>
          (
            document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
          ).includes('Caminando'),
        undefined,
        { timeout: 10_000 },
      );
      const moved = await waitForHudChange(page, current, 8_000);
      assert.equal(moved, true, 'caminar desde la lista debe confirmar al menos un paso');
      const moves = await inspectMovements(network, from);
      validateMovements(moves, 'lugar-lista-accesible (caminar)', { expectedWalls });
      await pressCancel(page);
      await page.waitForFunction(
        () =>
          (
            document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
          ).includes('cancelado'),
        undefined,
        { timeout: 10_000 },
      );
      await settleMovement(page);
      await page
        .getByTestId('place-panel')
        .screenshot({ path: path.join(dir, 'lugar-lista-accesible.png') });
    });

    await step('objetivos-tactiles', async () => {
      const minimum = viewport.width < 640 ? 60 : 44;
      assert.equal(
        await page.locator('.touch-controls').count(),
        0,
        'NC-103: no debe existir cruceta ni joystick permanente',
      );
      for (const id of ['touch-north', 'touch-south', 'touch-east', 'touch-west']) {
        assert.equal(await page.getByTestId(id).count(), 0, `${id} no debe existir`);
      }
      for (const id of ['camera-mode', 'zoom-in', 'zoom-out']) {
        const box = await page.getByTestId(id).boundingBox();
        assert.ok(box !== null, `${id} debe estar visible`);
        assert.ok(
          box.height + 0.5 >= minimum,
          `${id} debe medir al menos ${minimum} px de alto y mide ${box.height}`,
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
      assert.ok((await walk.count()) > 0, 'desde lejos debe ofrecerse caminar hasta el lugar');
      const current = await settleMovement(page);
      const from = network.length;
      await walk.click();
      await page.waitForFunction(
        () =>
          (
            document.querySelector('[data-testid="destination-status"]')?.textContent ?? ''
          ).includes('Caminando'),
        undefined,
        { timeout: 10_000 },
      );
      const moved = await waitForHudChange(page, current, 8_000);
      assert.equal(moved, true, 'con zoom 3× el destino debe confirmar al menos un paso');
      const moves = await inspectMovements(network, from);
      validateMovements(moves, 'destino-con-zoom-maximo', { expectedWalls });
      await stopDestination(page);
      await settleMovement(page);
      for (let level = 0; level < 3; level += 1) {
        await page.getByTestId('zoom-out').click();
      }
      await page.waitForFunction(
        () => document.querySelector('[data-testid="zoom-level"]')?.textContent?.trim() === '1×',
        undefined,
        { timeout: 10_000 },
      );
      // El zoom es continuo: se espera a que la cámara termine de volver a 1×
      // para que los toques de escena usen la misma proyección que el mapa.
      await sleep(800);
    });

    // WASD y flechas se conservan como alternativa accesible. Cada sonda
    // valida todas las respuestas: 200 confirmado o 422 documentado de pared.
    await step('teclado-movimiento', async () => {
      const candidates = [
        { key: 'd', axis: 'x', sign: 1 },
        { key: 'a', axis: 'x', sign: -1 },
        { key: 's', axis: 'y', sign: 1 },
        { key: 'w', axis: 'y', sign: -1 },
      ];
      let lastStatus = null;
      for (const candidate of candidates) {
        const probe = await probeKey(page, candidate.key, network, expectedWalls);
        lastStatus = probe.status;
        if (probe.status !== 200) continue;
        const travelled =
          candidate.axis === 'x'
            ? (probe.after.x - probe.before.x) * candidate.sign
            : (probe.after.y - probe.before.y) * candidate.sign;
        if (travelled > 0) return;
      }
      throw new Error(`ninguna tecla cardinal fue confirmada (última respuesta ${lastStatus})`);
    });

    await step('tactil-movimiento', async () => {
      // NC-103: el movimiento táctil principal es tocar el terreno, no una
      // cruceta. Se toca la calle y se exige intención de destino confirmada.
      const beforeTouch = await settleMovement(page);
      assert.ok(beforeTouch !== null, 'sin posición confirmada antes del toque en el terreno');
      assert.equal(await page.locator('.touch-controls').count(), 0, 'sin cruceta táctil');
      let started = null;
      let from = network.length;
      for (const candidate of destinationCandidates(beforeTouch)) {
        from = network.length;
        if ((await startDestination(page, canvas, candidate)) !== null) {
          started = candidate;
          break;
        }
      }
      assert.ok(started !== null, 'tocar la calle debe fijar un destino caminable');
      const moved = await waitForHudChange(page, beforeTouch, 10_000);
      assert.equal(moved, true, 'el destino táctil debe confirmar avance del servidor');
      const moves = await inspectMovements(network, from);
      validateMovements(moves, 'tactil-movimiento (destino)', { expectedWalls });
      // Un destino corto puede llegar antes de cancelar: la llegada también
      // confirma que el toque generó una ruta real controlada por el servidor.
      await stopDestination(page);
      await settleMovement(page);
      // Pulsar controles HTML no debe convertirse en orden de movimiento.
      const htmlFrom = network.length;
      await page.getByTestId('zoom-in').click();
      await page.getByTestId('zoom-out').click();
      await sleep(300);
      const htmlMoves = await inspectMovements(network, htmlFrom);
      assert.equal(
        htmlMoves.length,
        0,
        'los botones HTML no deben generar peticiones de movimiento hacia el terreno',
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
      const before = await settleMovement(page);
      assert.ok(before !== null, 'sin posición confirmada con movimiento reducido');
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
      // pared documentada: se prueban las cuatro direcciones hasta confirmar.
      let confirmed = null;
      for (const key of ['d', 'a', 's', 'w']) {
        const probe = await probeKey(page, key, network, expectedWalls);
        if (probe.status === 200) {
          confirmed = probe.after;
          break;
        }
      }
      assert.ok(confirmed !== null, 'el movimiento debe confirmarse con movimiento reducido');
      assert.ok(
        confirmed.x !== before.x || confirmed.y !== before.y,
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

    const beforeReload = await settleMovement(page);
    assert.ok(beforeReload !== null, 'sin posición confirmada antes de la recarga');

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
      const hud = await settleMovement(page);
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
    });

    await step('misiones-carga-vacia', async () => {
      assert.equal(new URL(page.url()).pathname, '/juego');
      const list = '**/players/me/missions';
      const release = await holdNextRequest(page, list);
      const empty = page.waitForResponse(list);
      const missions = page.getByRole('region', { name: 'Misiones', exact: true });
      try {
        await page.getByTestId('quick-missions').click();
        await missions
          .getByRole('status')
          .filter({ hasText: 'Cargando misiones…' })
          .waitFor({ timeout: 5000 });
        assert.equal(await missions.getAttribute('aria-busy'), 'true');
        assert.equal(await missions.getByText('No hay misiones activas todavía.').count(), 0);
        await page.screenshot({ path: path.join(dir, 'misiones-cargando.png'), fullPage: true });
      } finally {
        release();
      }
      const initial = await empty;
      assert.equal(initial.status(), 200);
      assert.deepEqual((await initial.json()).items, []);
      await missions.getByText('No hay misiones activas todavía.').waitFor();
      assert.notEqual(await missions.getAttribute('aria-busy'), 'true');
      await page.screenshot({ path: path.join(dir, 'misiones-vacia.png'), fullPage: true });
      await missions.focus();
      assert.equal(await missions.and(page.locator(':focus[tabindex="0"]')).count(), 1);
      await auditAccessibility(page, 'misiones');
      await page.getByTestId('nav-home').click();
    });

    await step('misiones-error-y-reintento', async () => {
      const list = '**/players/me/missions';
      const missions = page.getByRole('region', { name: 'Misiones', exact: true });
      // Simular una sola respuesta 503; el reintento sí llega a la API.
      await page.route(list, (route) => simulateFailure(route, 503, 'service_unavailable'), {
        times: 1,
      });
      await page.getByTestId('quick-missions').click();
      const alert = missions.getByRole('alert');
      await alert.waitFor({ timeout: 10_000 });
      const message = (await alert.innerText()).trim();
      assert.ok(message.length > 0, 'el error debe anunciarse con texto');
      assert.match(message, /servicio|servidor|service/i);
      assert.equal(await missions.getByText('No hay misiones activas todavía.').count(), 0);
      await page.screenshot({ path: path.join(dir, 'misiones-error.png'), fullPage: true });
      await auditAccessibility(page, 'misiones con error');
      await page.getByTestId('nav-home').click();

      simulatedErrors.clear();
      // Reintento contra el servidor real: el catálogo vuelve y el error desaparece.
      const retried = page.waitForResponse(list);
      await page.getByTestId('quick-missions').click();
      assert.equal((await retried).status(), 200);
      await missions.getByText('No hay misiones activas todavía.').waitFor();
      assert.equal(await missions.getByRole('alert').count(), 0);
      await page.getByTestId('nav-home').click();
    });

    await step('misiones-reclamacion-autenticada', async () => {
      const session = await page.evaluate(async () => {
        const response = await fetch('/auth/session');
        return { status: response.status, body: await response.json() };
      });
      assert.equal(session.status, 200);
      const { worldId, characterId } = session.body.character;
      // El aviso de recuperación del paso anterior es informativo y descartable.
      const recovery = page.getByRole('button', { name: 'Entendido' });
      if ((await recovery.count()) > 0) {
        await recovery.click();
        await page.getByTestId('connectivity-banner').waitFor({ state: 'detached' });
      }
      const id = 'paseo-' + viewport.width;
      const list = '**/players/me/missions';
      const claim = list + '/' + id + '/claim';
      const pool = createPgPool({ connectionString: databaseUrl, maxConnections: 1 });
      const walletPath = `/worlds/${encodeURIComponent(worldId)}/economy/me`;
      const balance = async () =>
        page.evaluate(async (path) => (await (await fetch(path)).json()).balances.CUP, walletPath);
      const before = await balance();
      try {
        // Solo se define la misión. El progreso procede de la caminata anterior.
        await pool.query(
          `INSERT INTO game_mission (world_id, mission_id, title, condition, reward_cup_minor)
           VALUES ($1,$2,'Primer paseo','{"type":"movement_count","min":1}',100)
           ON CONFLICT (world_id, mission_id) DO UPDATE
             SET title = EXCLUDED.title, condition = EXCLUDED.condition,
                 reward_cup_minor = EXCLUDED.reward_cup_minor, active = true`,
          [worldId, id],
        );
        const loaded = page.waitForResponse(list);
        await page.getByTestId('quick-missions').click();
        const region = page.getByRole('region', { name: 'Misiones', exact: true });
        const response = await loaded;
        assert.equal(response.status(), 200);
        const [mission] = (await response.json()).items;
        assert.equal(mission.missionId, id);
        assert.equal(mission.completed, true);
        assert.equal(mission.claimStatus, 'none');
        const card = region.getByRole('article', { name: 'Primer paseo' });
        const progress = card.getByRole('progressbar', { name: 'Progreso de Primer paseo' });
        assert.match(
          await progress.getAttribute('aria-valuetext'),
          /^\d+ de 1$/,
          'el progreso anunciado sale del servidor',
        );
        assert.equal(await progress.getAttribute('value'), '100');
        const button = card.getByRole('button', { name: 'Reclamar' });
        await button.waitFor();
        await auditAccessibility(page, 'misiones disponibles');

        // Un rechazo del servidor no paga, se anuncia y devuelve el control.
        await page.route(claim, (route) => simulateFailure(route, 409, 'mission_not_completed'), {
          times: 1,
        });
        const rejected = page.waitForResponse(claim);
        await button.press('Enter');
        assert.equal((await rejected).status(), 409);
        await region
          .getByRole('alert')
          .filter({ hasText: /mission not completed/i })
          .waitFor();
        simulatedErrors.clear();
        assert.equal(await button.isEnabled(), true);
        const noClaim = await pool.query(
          `SELECT count(*)::int AS n FROM game_mission_claim
            WHERE world_id=$1 AND character_id=$2 AND mission_id=$3`,
          [worldId, characterId, id],
        );
        assert.equal(noClaim.rows[0].n, 0, 'un rechazo no crea reclamo');

        // Teclado real: foco en la región, Tab hasta el botón y Enter para pagar.
        await region.focus();
        await page.keyboard.press('Tab');
        assert.equal(
          await page.evaluate(() => document.activeElement?.textContent?.trim()),
          'Reclamar',
          'Tab debe llevar el foco al botón de reclamar',
        );
        const release = await holdNextRequest(page, claim);
        const result = page.waitForResponse(claim);
        const refreshed = page.waitForResponse(list);
        try {
          await page.keyboard.press('Enter');
          await region.and(page.locator('[aria-busy="true"]')).waitFor({ timeout: 5000 });
          assert.ok(await region.getByRole('button', { name: 'Pagando…' }).isDisabled());
        } finally {
          release();
        }
        const paid = await result;
        assert.equal(paid.request().method(), 'POST');
        assert.equal(paid.status(), 200);
        const receipt = await paid.json();
        assert.equal(receipt.missionId, id);
        assert.equal(receipt.status, 'paid');
        assert.equal(receipt.rewardCupMinor, 100);
        assert.equal(receipt.replayed, false);
        assert.ok(receipt.journalId);
        assert.equal(
          receipt.balances.CUP,
          before + 100,
          'el saldo autoritativo sube exactamente la recompensa',
        );
        const reloaded = await refreshed;
        assert.equal(reloaded.status(), 200);
        const [updated] = (await reloaded.json()).items;
        assert.equal(updated.missionId, id);
        assert.equal(updated.claimStatus, 'paid');
        assert.equal(updated.journalId, receipt.journalId);
        assert.ok(updated.current >= 1, 'el progreso cuenta movimientos reales');
        assert.equal(updated.target, 1);
        const confirmation = region
          .getByRole('status')
          .filter({ hasText: /Recompensa pagada: 1[.,]00 CUP/ });
        await confirmation.waitFor();
        assert.equal(await confirmation.getAttribute('role'), 'status');
        await card.getByText('pagada', { exact: true }).waitFor();
        assert.equal(await progress.getAttribute('value'), '100');
        assert.equal(await button.count(), 0);
        await page.screenshot({ path: path.join(dir, 'misiones-pagada.png'), fullPage: true });

        // Repetir el reclamo contra la API real no duplica el pago.
        const replay = await page.evaluate(
          async ({ path, missionId }) => {
            const csrf = document.cookie
              .split(';')
              .map((part) => part.trim())
              .find((part) => part.startsWith('__Host-nemesis_csrf='));
            const token =
              csrf === undefined
                ? ''
                : decodeURIComponent(csrf.slice('__Host-nemesis_csrf='.length));
            const answer = await fetch(`${path}/${missionId}/claim`, {
              method: 'POST',
              headers: { accept: 'application/json', 'x-csrf-token': token },
            });
            return { status: answer.status, body: await answer.json() };
          },
          { path: `/worlds/${encodeURIComponent(worldId)}/players/me/missions`, missionId: id },
        );
        assert.equal(replay.status, 200);
        assert.equal(replay.body.replayed, true);
        assert.equal(replay.body.journalId, receipt.journalId);
        assert.equal(replay.body.balances.CUP, before + 100, 'repetir no vuelve a pagar');
        assert.equal(await balance(), before + 100, 'el saldo real no cambia al repetir');

        const stored = await pool.query(
          `SELECT journal_id FROM game_mission_claim WHERE world_id=$1 AND character_id=$2
            AND mission_id=$3 AND status='paid'`,
          [worldId, characterId, id],
        );
        assert.deepEqual(stored.rows, [{ journal_id: receipt.journalId }]);
        const journals = await pool.query(
          `SELECT count(*)::int AS n FROM economy_journal
            WHERE world_id=$1 AND actor_id=$2 AND idempotency_key=$3`,
          [worldId, characterId, `mission:${worldId}:${characterId}:${id}:journal`],
        );
        assert.equal(journals.rows[0].n, 1, 'un solo asiento por misión y personaje');
        await auditAccessibility(page, 'misiones pagadas');
        await assertNoHorizontalOverflow(page, 'misiones pagadas');
      } finally {
        // La base se comparte entre resoluciones. Conservar el recibo y retirar la definición.
        await pool.query(
          'UPDATE game_mission SET active=false WHERE world_id=$1 AND mission_id=$2',
          [worldId, id],
        );
        await pool.end();
      }

      // El saldo visible refleja la respuesta del servidor, no un cálculo local.
      await page.getByTestId('nav-home').click();
      await page.getByTestId('nav-economy').click();
      await page.getByTestId('economy-app').waitFor({ timeout: 10_000 });
      await page.waitForFunction(
        (expected) =>
          (document.querySelector('.wallet-hero h2')?.textContent ?? '')
            .replace(/\s+/g, ' ')
            .includes(expected),
        formatMinorCup(before + 100),
        { timeout: 20_000 },
      );
      await page.getByTestId('nav-home').click();
      await page.getByTestId('quick-chat').click();
      await page.getByTestId('chat-app').waitFor({ timeout: 10_000 });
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
      // Sin servidor, un saldo cacheado no aparenta estar confirmado.
      assert.equal(await page.locator('.wallet-hero h2').textContent(), '—');
      await page.getByTestId('wallet-unconfirmed').waitFor({ timeout: 10_000 });
      assert.equal(
        await page.getByRole('button', { name: 'Comprar' }).first().isDisabled(),
        true,
        'sin conexión no se puede iniciar una compra',
      );
      assert.equal(await page.locator('.inline-notice').count(), 0);
    });

    await step('conectividad-navegacion-degradada', async () => {
      await page.getByTestId('nav-home').click();
      await page.getByTestId('quick-missions').click();
      const alert = page.getByTestId('missions-app').getByRole('alert');
      await alert.waitFor({ timeout: 10000 });
      assert.match(
        (await alert.innerText()).trim(),
        /No se pudo contactar con el servidor\./,
        'sin red, Misiones explica que no hay contacto con el servidor',
      );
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
      // El saldo vuelve a mostrarse solo cuando el servidor lo confirma.
      await page.getByTestId('nav-economy').click();
      await page.getByTestId('economy-app').waitFor({ timeout: 10_000 });
      await page.waitForFunction(
        () => {
          const text = document.querySelector('.wallet-hero h2')?.textContent?.trim() ?? '';
          return text !== '' && text !== '—';
        },
        undefined,
        { timeout: 20_000 },
      );
      // Reintento real tras recuperar: el mismo catálogo vuelve a cargar.
      const missionsRetry = page.waitForResponse('**/players/me/missions');
      await page.getByTestId('nav-home').click();
      await page.getByTestId('quick-missions').click();
      assert.equal((await missionsRetry).status(), 200);
      await page.getByText('No hay misiones activas todavía.').waitFor({ timeout: 10_000 });
      await page.getByTestId('nav-home').click();
      outageConsoleWindow = false;
    });

    await step('conectividad-servidor-no-disponible', async () => {
      const readyTimes = [];
      const abortReady = (route) => {
        readyTimes.push(Date.now());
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

      // Varios intentos con backoff, sin ráfaga de sondeos. Se espera a que
      // existan al menos tres intentos en vez de fijar una ventana: el
      // calendario exacto del backoff puede variar con la carga del runner.
      const deadline = Date.now() + 15_000;
      while (readyTimes.length < 3 && Date.now() < deadline) await sleep(100);
      assert.ok(
        readyTimes.length >= 3 && readyTimes.length <= 6,
        `se esperaban entre 3 y 6 intentos de /ready, hubo ${readyTimes.length}`,
      );
      const gaps = readyTimes.slice(1).map((at, index) => at - readyTimes[index]);
      assert.ok(
        gaps.every((gap) => gap >= 400),
        `los sondeos no deben ir en ráfaga (intervalos: ${gaps.join(', ')})`,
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

    // Auditoría final de red: cada POST de movimiento es 200 o un 422 de pared
    // documentado. Ningún otro estado es admisible.
    const movementPosts = network.filter(
      (entry) => entry.url.includes('/movement') && entry.method === 'POST',
    );
    for (const move of movementPosts) {
      if (move.status === 422) {
        assert.notEqual(
          wallRejection(move),
          null,
          `422 no documentado como pared: ${move.body ?? 'sin cuerpo'}`,
        );
        assert.ok(
          expectedWalls.has(move),
          `422 no declarado por el escenario que lo provocó: ${move.body ?? ''}`,
        );
      } else {
        assert.equal(
          move.status,
          200,
          `respuesta de movimiento inesperada ${move.status}: ${move.body ?? ''}`,
        );
      }
    }
    writeFileSync(
      path.join(dir, 'network.json'),
      JSON.stringify({ viewport, username, network, consoleErrors }, null, 2),
    );
    // Los 401 de `GET /auth/session` antes de entrar y tras el cierre son
    // esperados. También lo es un 422 de movimiento ya validado como rechazo
    // de pared. Cualquier otro error de consola es un fallo real.
    const blockedMoves = movementPosts.filter((move) => move.status === 422).length;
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
