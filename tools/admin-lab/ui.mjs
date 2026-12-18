/**
 * Verificación de navegador del panel administrativo: sesión MFA real,
 * moderación de chat y estado del mundo, con capturas, axe y desbordamiento.
 *
 * Requiere `npm run build` y PostgreSQL embebido:
 *   LD_LIBRARY_PATH=... node tools/admin-lab/ui.mjs
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
/* global window, document */
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { chromium } from 'playwright';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import {
  encryptSecret,
  generateTotpSecret,
  totpCode,
} from '../../services/api/dist/adminCrypto.js';

const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const ARTIFACTS = path.join(REPO_ROOT, 'artifacts', 'admin-ui', RUN_ID);
const PASSWORD = 'admin-password-2026';
const SECRET_KEY = 'clave-de-administracion-de-32-caracteres';
const TOTP_SECRET = generateTotpSecret();
const WORLD_ID = 'nemesis-cuba';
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
const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1366x768', width: 1366, height: 768 },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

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

async function waitForHttp(url, attempts = 80, delayMs = 250) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {
      // todavía no escucha
    }
    await sleep(delayMs);
  }
  throw new Error(`no respondió ${url}`);
}

function serveStaticWithApi(distDir, apiPort, webPort) {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const isApi =
      url.pathname.startsWith('/admin/') ||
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
          response.writeHead(reply.statusCode ?? 502, { ...reply.headers });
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
    response.writeHead(200, {
      'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolve) => server.listen(webPort, '127.0.0.1', () => resolve(server)));
}

async function seed(pool) {
  const senderAccount = randomUUID();
  const reporterAccount = randomUUID();
  const senderCharacter = randomUUID();
  const reporterCharacter = randomUUID();
  const conversationId = randomUUID();
  const messageId = randomUUID();
  const reportId = randomUUID();
  for (const [accountId, username] of [
    [senderAccount, 'sintetica-remitente'],
    [reporterAccount, 'sintetica-denunciante'],
  ]) {
    await pool.query(
      `INSERT INTO account
         (account_id, username, username_normalized, email, email_normalized, password_hash)
       VALUES ($1, $2, $2, $3, $3, $4)`,
      [accountId, username, `${username}@example.test`, 'hash-sintetico-de-laboratorio-0001'],
    );
  }
  await pool.query(
    `INSERT INTO character (character_id, account_id, name, world_id)
     VALUES ($1, $2, 'Remitente', $4), ($3, $5, 'Denunciante', $4)`,
    [senderCharacter, senderAccount, reporterCharacter, WORLD_ID, reporterAccount],
  );
  await pool.query(
    `INSERT INTO chat_conversation
       (conversation_id, world_id, kind, scope_id, title, status)
     VALUES ($1, $2, 'private', $3, 'Prueba de moderación', 'active')`,
    [conversationId, WORLD_ID, [senderCharacter, reporterCharacter].sort().join(':')],
  );
  await pool.query(
    `INSERT INTO chat_conversation_member (conversation_id, world_id, character_id)
     VALUES ($1, $2, $3), ($1, $2, $4)`,
    [conversationId, WORLD_ID, senderCharacter, reporterCharacter],
  );
  await pool.query(
    `INSERT INTO chat_message
       (message_id, conversation_id, world_id, sender_id, seq, body, idempotency_key)
     VALUES ($1, $2, $3, $4, 1, $5, 'idem-ui-moderacion-0001')`,
    [
      messageId,
      conversationId,
      WORLD_ID,
      senderCharacter,
      'Este es un mensaje sintético reportado por la comunidad para revisar el panel.',
    ],
  );
  await pool.query(
    `INSERT INTO chat_report
       (report_id, world_id, conversation_id, message_id, reporter_id, reason)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [reportId, WORLD_ID, conversationId, messageId, reporterCharacter, 'Insulto sintético'],
  );
}

async function overflow(page) {
  return page.evaluate(() => {
    const width = window.innerWidth;
    return document.documentElement.scrollWidth - width;
  });
}

async function axeAudit(page) {
  await page.addScriptTag({ path: AXE_PATH });
  return page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => node.target.join(' ')),
    }));
  });
}

async function main() {
  mkdirSync(ARTIFACTS, { recursive: true });
  const files = loadMigrations(path.join(REPO_ROOT, 'db', 'migrations'));
  const database = `adminui_${RUN_ID}`;
  const pg = await startPostgres({ database });
  const databaseUrl = connectionString(pg, database);
  const pool = createPgPool({ connectionString: databaseUrl, maxConnections: 2 });
  const client = await pool.connect();
  await runMigrations(sqlClientFrom(client), files);
  client.release();
  await pool.query(
    `INSERT INTO admin_account
       (admin_id, username, username_normalized, password_hash, role,
        totp_secret_encrypted, totp_confirmed_at)
     VALUES ($1, 'editora', 'editora', $2, 'superadmin', $3, now())`,
    [randomUUID(), await hash(PASSWORD), encryptSecret(SECRET_KEY, TOTP_SECRET)],
  );
  await seed(pool);

  const webPort = await freePort();
  const apiPort = await freePort();
  const origin = `http://localhost:${webPort}`;
  const apiLog = path.join(ARTIFACTS, 'api.log');
  const api = spawn('node', ['services/api/dist/server.js'], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(apiPort),
      DATABASE_URL: databaseUrl,
      APP_ORIGIN: origin,
      MAIL_TRANSPORT: 'capture',
      ADMIN_SECRET_KEY: SECRET_KEY,
      MIGRATIONS_DIR: path.join(REPO_ROOT, 'db', 'migrations'),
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
  const findings = [];
  try {
    await waitForHttp(`http://127.0.0.1:${apiPort}/health`);
    web = await serveStaticWithApi(path.join(REPO_ROOT, 'apps', 'web', 'dist'), apiPort, webPort);
    await waitForHttp(`${origin}/`);
    browser = await chromium.launch({
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });

    for (const viewport of VIEWPORTS) {
      console.log(`\n▶ ${viewport.name}`);
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
      });
      const page = await context.newPage();
      const consoleErrors = [];
      const pageErrors = [];
      page.on('console', (message) => {
        if (message.type() === 'error' && !message.text().includes('Failed to load resource')) {
          consoleErrors.push(message.text());
        }
      });
      page.on('pageerror', (error) => pageErrors.push(String(error)));

      await page.goto(`${origin}/admin`);
      await page.locator('input[name="username"]').waitFor({ timeout: 20_000 });
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-01-login.png`),
        fullPage: true,
      });
      await page.fill('input[name="username"]', 'editora');
      await page.fill('input[name="password"]', PASSWORD);
      await page.fill('input[name="totp"]', totpCode(TOTP_SECRET, Math.floor(Date.now() / 30_000)));
      await page.click('button[type="submit"]');
      await page.locator('nav.admin-tabs').waitFor({ timeout: 20_000 });
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-02-resumen.png`),
        fullPage: true,
      });

      const overflowReport = [];
      const recordOverflow = async (label) => {
        const delta = await overflow(page);
        if (delta > 1) overflowReport.push(`${label}: +${delta}px`);
      };
      await recordOverflow('resumen');

      await page.getByRole('button', { name: 'Moderación de chat', exact: true }).click();
      await page.getByRole('heading', { name: 'Moderación de chat' }).waitFor();
      await page.getByRole('button', { name: 'Bandeja de reportes' }).click();
      await page.getByRole('button', { name: 'Ver expediente' }).waitFor({ timeout: 20_000 });
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-03-bandeja.png`),
        fullPage: true,
      });
      await recordOverflow('bandeja');

      await page.getByRole('button', { name: 'Ver expediente' }).click();
      await page.getByRole('heading', { name: 'Herramientas de moderación' }).waitFor({
        timeout: 20_000,
      });
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-04-expediente.png`),
        fullPage: true,
      });
      await recordOverflow('expediente');

      await page.getByRole('button', { name: 'Advertir', exact: true }).click();
      await page.getByLabel(/Motivo de la intervención/).waitFor();
      await page.getByLabel(/Motivo de la intervención/).fill('Advertencia de prueba de interfaz');
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-05-confirmacion.png`),
        fullPage: true,
      });
      await page.getByRole('button', { name: 'Confirmar advertencia' }).click();
      await page.getByText('Resultado confirmado').waitFor({ timeout: 20_000 });
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-06-resultado.png`),
        fullPage: true,
      });
      await recordOverflow('resultado');

      await page.getByRole('button', { name: 'Historial' }).click();
      await page.getByText('Actor: editora').first().waitFor({ timeout: 20_000 });
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-07-historial.png`),
        fullPage: true,
      });
      await recordOverflow('historial');

      await page.getByRole('button', { name: 'Estado del mundo' }).click();
      await page.getByRole('heading', { name: 'Estado del mundo' }).waitFor({ timeout: 20_000 });
      await page.getByText('Todavía no expuesto').waitFor();
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-08-estado.png`),
        fullPage: true,
      });
      await recordOverflow('estado');

      await page.getByRole('button', { name: 'Moderación de chat', exact: true }).click();
      await page.getByRole('button', { name: 'Canales' }).click();
      await page.getByRole('heading', { name: 'Canales', exact: true }).waitFor();
      await page.locator('#channel-kind').selectOption('group');
      await page.locator('#channel-scope').fill('grupo-ui');
      await page.locator('#channel-title').fill('Grupo de interfaz');
      await page.getByRole('button', { name: 'Guardar canal' }).click();
      await page.getByText('Canal guardado').waitFor({ timeout: 20_000 });
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-09-canales.png`),
        fullPage: true,
      });
      await recordOverflow('canales');

      await page.getByRole('button', { name: 'Jugadores', exact: true }).click();
      await page.getByRole('heading', { name: 'Jugadores' }).waitFor();
      await page.locator('#player-query').fill('Remitente');
      await page.getByRole('button', { name: 'Buscar' }).click();
      await page.getByRole('button', { name: 'Ver expediente' }).waitFor({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Ver expediente' }).click();
      await page.getByRole('heading', { name: 'Expediente de Remitente' }).waitFor();
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-10-jugadores.png`),
        fullPage: true,
      });
      await recordOverflow('jugadores');

      await page.getByRole('button', { name: 'Seguridad', exact: true }).click();
      await page.getByRole('heading', { name: 'Seguridad' }).waitFor();
      await page.getByText('Tu propia cuenta').waitFor();
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-11-seguridad.png`),
        fullPage: true,
      });
      await recordOverflow('seguridad');

      await page.getByRole('button', { name: 'Auditoría', exact: true }).click();
      await page.getByRole('heading', { name: 'Auditoría' }).waitFor();
      const exportHref = await page
        .getByRole('link', { name: 'Descargar CSV' })
        .getAttribute('href');
      assert.ok(exportHref !== null && exportHref.includes('/admin/audit/export'));
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-12-auditoria.png`),
        fullPage: true,
      });
      await recordOverflow('auditoria');

      await page.getByRole('button', { name: 'Reportes', exact: true }).click();
      await page.getByRole('heading', { name: 'Reportes privados' }).waitFor();
      await page.locator('#report-query').fill('reporte');
      await page.getByRole('button', { name: 'Buscar' }).click();
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-13-reportes.png`),
        fullPage: true,
      });
      await recordOverflow('reportes');
      const violations = [...(await axeAudit(page))];

      await page.getByRole('button', { name: 'Contenido', exact: true }).click();
      await page.getByRole('heading', { name: 'Contenido editorial' }).waitFor();
      await page.locator('#content-filter-kind').selectOption('news');
      await page.locator('#content-filter-status').selectOption('published');
      await page.screenshot({
        path: path.join(ARTIFACTS, `${viewport.name}-14-contenido.png`),
        fullPage: true,
      });
      await recordOverflow('contenido');
      violations.push(...(await axeAudit(page)));
      const blocking = violations.filter(
        (violation) => violation.impact === 'serious' || violation.impact === 'critical',
      );
      if (violations.length > 0) {
        console.log(
          `  axe: ${violations.length} hallazgo(s), ${blocking.length} grave(s)/crítico(s)`,
        );
        for (const violation of violations) {
          console.log(`    · ${violation.id} (${violation.impact}): ${violation.help}`);
          for (const node of violation.nodes.slice(0, 3)) console.log(`      ${node}`);
        }
      } else {
        console.log('  axe: sin hallazgos WCAG 2.2 AA');
      }
      findings.push({
        viewport: viewport.name,
        overflow: overflowReport,
        axe: violations,
        consoleErrors,
        pageErrors,
      });
      if (overflowReport.length > 0) {
        throw new Error(`desbordamiento horizontal: ${overflowReport.join(', ')}`);
      }
      if (blocking.length > 0) {
        throw new Error(`axe detectó ${blocking.length} violación(es) graves`);
      }
      if (pageErrors.length > 0 || consoleErrors.length > 0) {
        throw new Error(`consola con errores: ${[...pageErrors, ...consoleErrors].join(' | ')}`);
      }
      await context.close();
    }

    console.log('\n▶ teclado');
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    await page.goto(`${origin}/admin`);
    await page.fill('input[name="username"]', 'editora');
    await page.fill('input[name="password"]', PASSWORD);
    await page.fill('input[name="totp"]', totpCode(TOTP_SECRET, Math.floor(Date.now() / 30_000)));
    await page.keyboard.press('Enter');
    await page.locator('nav.admin-tabs').waitFor({ timeout: 20_000 });
    const tab = page.getByRole('button', { name: 'Moderación de chat', exact: true });
    await tab.focus();
    assert.equal(await tab.evaluate((node) => node === document.activeElement), true);
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Bandeja de reportes' }).waitFor();
    await page.getByRole('button', { name: 'Bandeja de reportes' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Ver expediente' }).waitFor({ timeout: 20_000 });
    console.log('  ✓ navegación por teclado y activación con Enter');
    await page.screenshot({
      path: path.join(ARTIFACTS, '1280x720-15-teclado.png'),
      fullPage: true,
    });
    await context.close();

    writeFileSync(path.join(ARTIFACTS, 'axe.json'), JSON.stringify(findings, null, 2));
    writeFileSync(apiLog, apiOutput);
    console.log(`\nCapturas y resultados: ${ARTIFACTS}`);
  } finally {
    if (browser !== null) await browser.close();
    if (web !== null) await new Promise((resolve) => web.close(resolve));
    api.kill('SIGTERM');
    await pool.end();
    await pg.stop();
  }
}

main().catch((error) => {
  console.error('ADMIN UI FALLÓ —', error);
  process.exitCode = 1;
});
