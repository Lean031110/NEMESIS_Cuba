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
import http from 'node:http';
import net from 'node:net';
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
import { IdentityStore, hashPassword } from '../../services/api/dist/auth.js';
import { runTwoPlayer } from './two-player.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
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
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws/chat') {
      socket.destroy();
      return;
    }
    const upstream = net.connect(apiPort, '127.0.0.1', () => {
      const lines = [`${request.method ?? 'GET'} ${request.url ?? '/'} HTTP/1.1`];
      for (let index = 0; index < request.rawHeaders.length; index += 2) {
        lines.push(`${request.rawHeaders[index]}: ${request.rawHeaders[index + 1]}`);
      }
      upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head.length > 0) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });
  return new Promise((resolve) => {
    server.listen(webPort, '127.0.0.1', () => resolve(server));
  });
}

async function mailboxToken(base, field) {
  const response = await fetch(`${base}/auth/test/mailbox`);
  const body = await response.json();
  const messages = body.messages ?? [];
  assert.ok(messages.length > 0, 'el transportista de captura debe tener mensajes');
  const match = new RegExp(`${field}=([A-Za-z0-9_-]+)`).exec(messages.at(-1).text);
  assert.ok(match, `el correo debe contener ${field}`);
  return match[1];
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

/** Altura confirmada del jugador. */
const HUD_Y_IN_RANGE = (args) => {
  const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
  const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
  return match !== null && Math.abs(Number(match[2]) - args.target) <= args.tolerance;
};

const HUD_BELOW = (limit) => {
  const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
  const match = /\((-?\d+),\s*(-?\d+)\)/.exec(text);
  return match !== null && Number(match[2]) >= limit;
};

const PLACE_ACTION_ENABLED = () =>
  document.querySelector('[data-testid="place-action"]')?.disabled === false;

/**
 * Camina hasta el lugar con los controles existentes: baja por la calle oeste
 * del edificio, corrige la altura y entra desde el oeste hasta que la acción
 * contextual se habilita. No se escribe ninguna coordenada del jugador.
 */
async function walkToPlace(page, target) {
  const tolerance = 300;
  await holdKey(page, 's', HUD_BELOW, target.y - 600, 20_000);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const position = hudPosition(await page.getByTestId('hud-metrics').textContent());
    if (position === null) throw new Error('sin posición confirmada al corregir la altura');
    const delta = target.y - position.y;
    if (Math.abs(delta) <= tolerance) break;
    await holdKey(
      page,
      delta > 0 ? 's' : 'w',
      HUD_Y_IN_RANGE,
      { target: target.y, tolerance },
      4_000,
    );
  }
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (await page.getByTestId('place-action').isEnabled()) return;
    const position = hudPosition(await page.getByTestId('hud-metrics').textContent());
    if (position === null) throw new Error('sin posición confirmada al acercarse al lugar');
    await holdKey(
      page,
      target.x - position.x >= 0 ? 'd' : 'a',
      PLACE_ACTION_ENABLED,
      undefined,
      5_000,
    );
  }
  throw new Error('la acción contextual no se habilitó al acercarse al lugar');
}

/**
 * Pulsa un marcador de la escena Phaser. El canvas se estira al contenedor, así
 * que la coordenada de la escena (unidades de mundo × 0,04 px) se escala al
 * tamaño real del elemento.
 */
async function clickScenePoint(page, canvas, point) {
  const box = await canvas.boundingBox();
  assert.ok(box !== null, 'el canvas de la escena debe tener caja visible');
  const sceneWidth = 960;
  const sceneHeight = 640;
  const pixelsPerUnit = 0.04;
  await canvas.click({
    position: {
      x: ((point.x * pixelsPerUnit) / sceneWidth) * box.width,
      y: ((point.y * pixelsPerUnit) / sceneHeight) * box.height,
    },
  });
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

async function runViewport(browser, viewport, databaseUrl, mailboxBase, senderSession) {
  const dir = path.join(ARTIFACTS, viewport.name);
  mkdirSync(dir, { recursive: true });
  const network = [];
  const consoleErrors = [];
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    baseURL: WEB_ORIGIN,
  });
  const page = await context.newPage();
  page.on('response', (response) => {
    const url = response.url();
    if (url.includes('/auth/') || url.includes('/worlds/')) {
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
  page.on('pageerror', (error) => consoleErrors.push(error.stack ?? String(error)));

  const suffix = `${viewport.width}`;
  const username = `e2e_${suffix}_${RUN_ID}`.replace(/[^A-Za-z0-9_]/g, '').slice(0, 32);
  const email = `${username}@example.test`;

  const step = async (name, fn) => {
    process.stdout.write(`  · ${viewport.name} — ${name}\n`);
    await fn();
    await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true });
  };

  try {
    await step('registro', async () => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Crear una cuenta' }).click();
      await page.getByTestId('username').fill(username);
      await page.getByTestId('email').fill(email);
      await page.getByTestId('new-password').fill(PASSWORD);
      await page.getByTestId('register-submit').click();
      await page.getByTestId('auth-notice').waitFor({ timeout: 20_000 });
    });

    const token = await mailboxToken(mailboxBase, 'verify');

    await step('verificacion', async () => {
      await page.goto(`/?verify=${encodeURIComponent(token)}`);
      await page.getByTestId('verify-button').click();
      await page.getByTestId('identifier').waitFor({ timeout: 20_000 });
    });

    await step('login', async () => {
      await page.getByTestId('identifier').fill(email);
      await page.getByTestId('password').fill(PASSWORD);
      await page.getByTestId('login-submit').click();
      // Doc 47: el origen se elige al crear el personaje, antes de entrar al
      // mundo. Sin origen no se monta la escena.
      await page.getByTestId('origin-onboarding').waitFor({ timeout: 20_000 });
      assert.equal(
        await page.getByTestId('nav-world').count(),
        0,
        'no se puede entrar al mundo antes de confirmar el origen',
      );
      await page.getByTestId('origin-select').selectOption('cu-camaguey');
      if (viewport.name === '360x640') {
        // Un fallo del servidor no puede perder la selección: el jugador
        // reintenta con el mismo valor y el segundo intento sí se guarda.
        let failed = false;
        await page.route('**/auth/character/origin', async (route) => {
          if (!failed && route.request().method() === 'PUT') {
            failed = true;
            await route.fulfill({
              status: 503,
              contentType: 'application/json',
              body: JSON.stringify({ error: 'service_unavailable' }),
            });
            return;
          }
          await route.continue();
        });
        await page.getByRole('button', { name: 'Confirmar origen' }).click();
        await page.getByTestId('origin-error').waitFor({ timeout: 20_000 });
        assert.equal(
          await page.getByTestId('origin-select').inputValue(),
          'cu-camaguey',
          'la selección debe conservarse tras el error',
        );
        await page.unroute('**/auth/character/origin');
      }
      await page.getByRole('button', { name: 'Confirmar origen' }).click();
      await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
      await page.getByTestId('nav-world').click();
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
    });

    await step('apps', async () => {
      const canvas = page.locator('.game-canvas canvas').first();
      await canvas.evaluate((element) => {
        element.setAttribute('data-e2e-engine', 'same');
      });
      const apps = [
        ['nav-social', 'social-app'],
        ['nav-economy', 'economy-app'],
        ['nav-profile', 'profile-app'],
      ];
      for (const [nav, panel] of apps) {
        await page.getByTestId(nav).click();
        await page.getByTestId(panel).waitFor({ state: 'visible', timeout: 20_000 });
      }
      const worldFrom = network.length;
      await page.getByTestId('nav-social').click();
      await page.getByTestId('social-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.keyboard.press('d');
      await sleep(700);
      assert.equal(
        network.slice(worldFrom).some((entry) => entry.url.includes('/movement')),
        false,
        'la escena oculta no debe aceptar movimiento del teclado',
      );
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByTestId('nav-home').click();
      await page.getByTestId('home-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByTestId('quick-missions').click();
      await page.getByTestId('missions-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByTestId('nav-home').click();
      await page.getByTestId('quick-inventory').click();
      await page.getByTestId('inventory-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByTestId('neighborhood-places').waitFor({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Abrir la bodega' }).click();
      await page.getByTestId('economy-app').waitFor({ state: 'visible', timeout: 20_000 });
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-app').waitFor({ state: 'visible', timeout: 20_000 });
      assert.equal(
        await page.locator('.game-canvas canvas').count(),
        1,
        'el contenedor de la escena debe tener un solo elemento canvas en el DOM',
      );
      assert.equal(
        await page.locator('.game-canvas canvas').first().getAttribute('data-e2e-engine'),
        'same',
        'la escena debe conservarse al cambiar de aplicación',
      );
    });

    await step('territorio-nacional', async () => {
      await page.getByTestId('nav-territory').click();
      await page.getByTestId('territory-national').waitFor({ timeout: 20_000 });
      assert.equal(
        await page.getByTestId('province-count').textContent(),
        '15 provincias',
        'la sección de provincias no debe contar el municipio especial',
      );
      assert.equal(
        await page.locator('[data-testid^="province-cu-"]').count(),
        15,
        'debe haber 15 tarjetas de provincia',
      );
      await page.getByTestId('province-cu-camaguey').click();
      await page.getByTestId('territory-province').waitFor({ timeout: 10_000 });
      assert.equal(
        await page.getByTestId('municipality-count').textContent(),
        '13',
        'Camagüey debe listar 13 municipios',
      );
      const first = await page
        .locator('[data-testid^="municipality-cu-"]')
        .first()
        .getAttribute('data-testid');
      assert.ok(first !== null, 'debe existir al menos un municipio');
      await page.getByTestId(first).click();
      await page.getByTestId('territory-municipality').waitFor({ timeout: 10_000 });
      await page.getByTestId('territory-back').click();
      await page.getByTestId('territory-province').waitFor({ timeout: 10_000 });
      await page.getByTestId('territory-back').click();
      await page.getByTestId('territory-national').waitFor({ timeout: 10_000 });
    });

    await step('territorio-municipio-especial', async () => {
      await page.getByTestId('special-cu-isla-de-la-juventud').click();
      const special = page.getByTestId('territory-special');
      await special.waitFor({ timeout: 10_000 });
      const text = (await special.textContent()) ?? '';
      assert.ok(text.includes('No es una provincia'), 'debe negar que sea provincia');
      assert.ok(text.includes('168 municipios'), 'debe explicar el total de municipios');
      assert.equal(
        await page.getByTestId('municipality-count').count(),
        0,
        'el municipio especial no debe mostrar una lista de municipios subordinados',
      );
      await page.getByTestId('territory-back').click();
      await page.getByTestId('territory-national').waitFor({ timeout: 10_000 });
    });

    await step('origen-inmutable', async () => {
      await page.getByTestId('nav-territory').click();
      await page.getByTestId('territory-national').waitFor({ timeout: 20_000 });
      await page.getByText('Territorio de origen del personaje').click();
      await page.getByTestId('origin-saved').waitFor({ timeout: 10_000 });
      const ficha = (await page.getByTestId('origin-saved').textContent()) ?? '';
      assert.ok(ficha.includes('Camagüey'), 'la ficha debe mostrar el origen guardado');
      // La ficha no ofrece ningún botón para cambiarlo.
      assert.equal(
        await page.getByRole('button', { name: 'Confirmar origen' }).count(),
        0,
        'el explorador no puede ser una segunda forma de cambiar el origen',
      );
      const cookies = await context.cookies();
      const cookieHeader = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
      const csrf = cookies.find((cookie) => cookie.name === '__Host-nemesis_csrf');
      assert.ok(csrf !== undefined, 'debe existir la cookie CSRF');
      const rejected = await fetch(`http://127.0.0.1:${API_PORT}/auth/character/origin`, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          cookie: cookieHeader,
          'x-csrf-token': csrf.value,
          origin: WEB_ORIGIN,
        },
        body: JSON.stringify({ originTerritoryId: 'cu-la-habana' }),
      });
      assert.equal(rejected.status, 409, 'el origen ya establecido no se puede cambiar');
      await page.getByTestId('nav-home').click();
    });

    await step('onboarding-personaje-antiguo', async () => {
      // Simula un personaje creado antes de 0023: la cuenta, la posición y el
      // inventario siguen intactos y solo falta el origen. Se escribe NULL
      // directamente en la base como haría un procedimiento administrativo.
      const characterId = await page.evaluate(async () => {
        const session = await (await fetch('/auth/session')).json();
        return session.character.characterId;
      });
      const pool = createPgPool({ connectionString: databaseUrl, maxConnections: 1 });
      try {
        await pool.query(
          'UPDATE character SET origin_territory_id = NULL WHERE character_id = $1',
          [characterId],
        );
      } finally {
        await pool.end();
      }
      await page.reload();
      await page.getByTestId('origin-onboarding').waitFor({ timeout: 20_000 });
      await page.getByTestId('origin-select').selectOption('cu-isla-de-la-juventud');
      await page.getByRole('button', { name: 'Confirmar origen' }).click();
      await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
      const saved = await page.evaluate(async () => (await fetch('/auth/character/origin')).json());
      assert.equal(
        saved.originTerritoryId,
        'cu-isla-de-la-juventud',
        'el personaje antiguo conserva su cuenta y recibe el origen elegido',
      );
      assert.equal(
        await page.getByTestId('nav-world').count(),
        1,
        'tras completar el origen se entra al mundo',
      );
    });

    await step('origen-conflicto-dos-contextos', async () => {
      // Dos contextos de navegador con la misma sesión eligen orígenes
      // distintos. El servidor solo puede guardar uno; el otro debe recibir
      // 409, consultar el origen real y continuar únicamente con ese valor.
      const characterId = await page.evaluate(async () => {
        const session = await (await fetch('/auth/session')).json();
        return session.character.characterId;
      });
      const pool = createPgPool({ connectionString: databaseUrl, maxConnections: 1 });
      try {
        await pool.query(
          'UPDATE character SET origin_territory_id = NULL WHERE character_id = $1',
          [characterId],
        );
      } finally {
        await pool.end();
      }

      await page.reload();
      await page.getByTestId('origin-onboarding').waitFor({ timeout: 20_000 });
      await page.getByTestId('origin-select').selectOption('cu-la-habana');

      const otherContext = await browser.newContext({
        viewport,
        ignoreHTTPSErrors: true,
        baseURL: WEB_ORIGIN,
      });
      try {
        await otherContext.addCookies(await context.cookies());
        const other = await otherContext.newPage();
        await other.goto('/');
        await other.getByTestId('origin-onboarding').waitFor({ timeout: 20_000 });
        await other.getByTestId('origin-select').selectOption('cu-holguin');

        await page.getByRole('button', { name: 'Confirmar origen' }).click();
        await page.getByTestId('session-user').waitFor({ timeout: 20_000 });

        // El segundo contexto pierde la carrera: 409 por código, no por texto.
        await other.getByRole('button', { name: 'Confirmar origen' }).click();
        await other.getByTestId('origin-conflict').waitFor({ timeout: 20_000 });
        const saved = (await other.getByTestId('origin-saved-value').textContent()) ?? '';
        assert.ok(saved.includes('La Habana'), 'el conflicto debe mostrar el origen guardado');
        assert.equal(
          await other.getByTestId('origin-select').count(),
          0,
          'en conflicto no se puede elegir otro valor',
        );
        await other.getByTestId('origin-use-saved').click();
        await other.getByTestId('session-user').waitFor({ timeout: 20_000 });
      } finally {
        await otherContext.close();
      }
    });

    await step('identidad-privada', async () => {
      await page.getByTestId('nav-profile').click();
      await page.getByTestId('private-profile').waitFor({ timeout: 20_000 });
      await page.getByTestId('private-full-name').fill('Ana María Pérez');
      await page.getByTestId('private-phone').fill('+53 5555 1234');
      await page.getByRole('button', { name: 'Guardar datos privados' }).click();
      await page.getByText('Datos privados guardados.').waitFor({ timeout: 20_000 });
      const stored = await page.evaluate(async () => {
        const [privateResponse, sessionResponse] = await Promise.all([
          fetch('/auth/account/private'),
          fetch('/auth/session'),
        ]);
        return {
          privateStatus: privateResponse.status,
          private: await privateResponse.json(),
          session: await sessionResponse.json(),
        };
      });
      assert.equal(stored.privateStatus, 200);
      assert.equal(stored.private.fullName, 'Ana María Pérez');
      assert.equal(stored.private.phone, '+53 5555 1234');
      assert.equal(Object.hasOwn(stored.session.account, 'phone'), false);
      assert.equal(Object.hasOwn(stored.session.account, 'fullName'), false);
      await page.getByTestId('nav-world').click();
      await page.getByTestId('world-app').waitFor({ timeout: 20_000 });
    });

    await step('escena-phaser', async () => {
      // Phaser crea el canvas en el primer fotograma tras montar GameView; se
      // espera a que exista antes de contar, para no medir una carrera.
      const canvas = page.locator('.game-canvas canvas');
      await canvas.first().waitFor({ state: 'attached', timeout: 20_000 });
      assert.equal(
        await canvas.count(),
        1,
        'el contenedor de la escena debe tener un solo elemento canvas en el DOM',
      );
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
      const canvas = page.locator('.game-canvas canvas').first();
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
      const from = network.length;
      await page.getByTestId('touch-east').click();
      const response = await waitForMovement(network, from);
      assert.equal(response.status, 200, `movimiento táctil rechazado: ${response.body ?? ''}`);
      await page.waitForFunction(
        (x) => {
          const text = document.querySelector('[data-testid="hud-metrics"]')?.textContent ?? '';
          const match = /\((-?\d+),/.exec(text);
          return match !== null && Number(match[1]) > x;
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
      await page.getByTestId('social-tab-solicitudes').waitFor({ timeout: 10_000 });
      await page.getByTestId('phone-bell').click();
      await page.waitForFunction(
        () => document.querySelector('[data-testid="notification-badge"]') === null,
        undefined,
        { timeout: 10_000 },
      );
      await page.getByTestId('nav-home').click();

      await page.reload();
      await page.getByTestId('session-user').waitFor({ timeout: 20_000 });
      assert.equal(
        await page.locator('[data-testid="notification-badge"]').count(),
        0,
        'la lectura persiste tras recargar',
      );
      await page.getByTestId('phone-bell').click();
      await page
        .locator('[data-testid="notification-list"]')
        .getByText('Nueva solicitud de amistad')
        .waitFor({ timeout: 10_000 });
      await page.getByRole('button', { name: /Descartar notificación: Nueva solicitud/ }).click();
      await page.waitForFunction(
        () => !document.body.textContent?.includes('Nueva solicitud de amistad'),
        undefined,
        { timeout: 10_000 },
      );
      await page.getByTestId('nav-home').click();
    });

    await step('logout', async () => {
      await page.getByTestId('logout-button').click();
      await page.getByTestId('auth-panel').waitFor({ timeout: 20_000 });
      const after = await page.evaluate(async () => (await fetch('/auth/session')).status);
      assert.equal(after, 401, 'la sesión revocada ya no es válida');
    });

    writeFileSync(
      path.join(dir, 'network.json'),
      JSON.stringify({ viewport, username, network, consoleErrors }, null, 2),
    );
    // Los 401 de `GET /auth/session` antes de entrar y tras el cierre son
    // esperados, igual que el 503 provocado para probar el reintento del
    // onboarding; cualquier otro error de consola es un fallo real.
    const unexpected = consoleErrors.filter((message) => !/status of (401|503)/.test(message));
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
  const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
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
  const identity = new IdentityStore(pool);
  const sender = await identity.register(
    {
      username: `e2e_sender_${RUN_ID}`.replace(/[^A-Za-z0-9_]/g, '').slice(0, 32),
      email: `e2e_sender_${RUN_ID}@example.test`,
      password: await hashPassword(PASSWORD),
      worldId: 'nemesis-cuba',
    },
    new Date(),
  );
  assert.equal(sender.ok, true, 'el remitente E2E debe crearse');
  const senderSession = await identity.createSession(
    sender.account.accountId,
    sender.character.characterId,
    new Date(),
    60 * 60 * 1_000,
    null,
  );
  await pool.end();

  const apiLog = path.join(ARTIFACTS, 'api.log');
  let api = null;
  let apiOutput = '';
  const startApi = () => {
    api = spawn('node', ['services/api/dist/server.js'], {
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
        // El escenario siembra >50 mensajes para probar la paginación.
        CHAT_RATE_LIMIT_PER_MINUTE: '120',
      },
    });
    api.stdout.on('data', (chunk) => {
      apiOutput += String(chunk);
    });
    api.stderr.on('data', (chunk) => {
      apiOutput += String(chunk);
    });
  };
  const stopApi = async () => {
    if (api === null || api.exitCode !== null) return;
    const exited = new Promise((resolve) => api.once('exit', resolve));
    api.kill('SIGTERM');
    await Promise.race([exited, sleep(5_000)]);
    if (api.exitCode === null) api.kill('SIGKILL');
  };
  const restartApi = async () => {
    await stopApi();
    startApi();
    await waitForHttp(`http://127.0.0.1:${API_PORT}/health`, 120, 250);
  };
  startApi();

  const workerLog = path.join(ARTIFACTS, 'worker.log');
  const worker = spawn('node', ['services/worker/dist/main.js'], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: databaseUrl,
      WORLD_ID: 'nemesis-cuba',
      WORKER_OWNER: `e2e-worker-${RUN_ID}`,
      NOTIFICATIONS_ENABLED: 'true',
      TICK_MS: '1000',
      WORKER_POLL_MS: '1000',
      WORKER_HEARTBEAT_MS: '1000',
      WORKER_MAX_CATCHUP_TICKS: '1',
      WORKER_MAX_MESSAGES: '20',
      WORKER_MAX_JOBS_PER_ITERATION: '20',
      SHUTDOWN_TIMEOUT_MS: '3000',
      NPC_SIMULATION_CYCLE_MS: '5000',
      NPC_SIMULATION_BATCH: '50',
    },
  });
  let workerOutput = '';
  worker.stdout.on('data', (chunk) => {
    workerOutput += String(chunk);
  });
  worker.stderr.on('data', (chunk) => {
    workerOutput += String(chunk);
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
      await runViewport(browser, viewport, databaseUrl, WEB_ORIGIN, senderSession);
    }
    console.log('\n▶ dos jugadores');
    await runTwoPlayer(browser, {
      webOrigin: WEB_ORIGIN,
      artifacts: ARTIFACTS,
      restartApi,
      password: PASSWORD,
    });

    writeFileSync(
      path.join(ARTIFACTS, 'summary.json'),
      JSON.stringify({ runId: RUN_ID, viewports: VIEWPORTS.map((v) => v.name) }, null, 2),
    );
    console.log(`\nArtefactos: ${ARTIFACTS}`);
    console.log('RESULTADO: E2E OK');
    process.exitCode = 0;
  } catch (error) {
    try {
      const probe = createPgPool({ connectionString: databaseUrl, maxConnections: 1 });
      const events = await probe.query(
        `SELECT world_id, event_type, status, attempts, last_error, dedupe_key, payload
           FROM notification_event ORDER BY created_at DESC LIMIT 10`,
      );
      const notifications = await probe.query(
        `SELECT character_id, category, kind, title, read_at, archived_at
           FROM notification ORDER BY created_at DESC LIMIT 10`,
      );
      writeFileSync(
        path.join(ARTIFACTS, 'notification-probe.json'),
        JSON.stringify({ events: events.rows, notifications: notifications.rows }, null, 2),
      );
      await probe.end();
    } catch (probeError) {
      writeFileSync(path.join(ARTIFACTS, 'notification-probe.json'), String(probeError));
    }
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
    writeFileSync(workerLog, workerOutput);
    if (worker.exitCode === null) {
      const workerExited = new Promise((resolve) => worker.once('exit', resolve));
      worker.kill('SIGTERM');
      await Promise.race([workerExited, sleep(5_000)]);
      if (worker.exitCode === null) worker.kill('SIGKILL');
    }
    await stopApi();
    if (server !== null) {
      await server.stop().catch(() => undefined);
    }
  }
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exitCode = 2;
});
