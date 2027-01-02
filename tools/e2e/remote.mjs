/**
 * Smoke E2E contra un entorno desplegado (staging de pruebas).
 *
 * No crea cuentas ni lee correo: si E2E_USERNAME/E2E_PASSWORD están definidos,
 * comprueba login, sesión, onboarding y logout. Si no, valida el portal público.
 *
 * Registra además cada respuesta >= 400 y cada petición sin respuesta (método,
 * ruta sin query, estado y tipo de recurso) en
 * `artifacts/e2e-remote/<run>/network-<viewport>.json` y en el log del job: un
 * error de consola «Failed to load resource: 503 ()» no identifica el recurso.
 * Las respuestas 5xx siempre hacen fallar el smoke.
 *
 *   E2E_BASE_URL=https://... npm run test:e2e:remote
 */
import assert from 'node:assert/strict';
/* global document */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createNetworkRecorder, summarizeNetwork } from './network-log.mjs';

const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW_BASE = (process.env['E2E_BASE_URL'] ?? '').trim();
const USERNAME = (process.env['E2E_USERNAME'] ?? '').trim();
const PASSWORD = process.env['E2E_PASSWORD'] ?? '';
const ALLOW_HTTP = process.env['E2E_ALLOW_HTTP'] === '1';
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const ARTIFACTS = path.join(REPO_ROOT, 'artifacts', 'e2e-remote', RUN_ID);

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '1280x720', width: 1280, height: 720 },
];

const PUBLIC_PATHS = [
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
  '/verificar-correo',
  '/recuperar',
  '/restablecer',
  '/crear-personaje',
];

if (RAW_BASE === '') {
  console.log('SKIP: E2E_BASE_URL no está definido; no hay entorno remoto que probar.');
  process.exit(0);
}

const base = new URL(RAW_BASE);
if (base.protocol !== 'https:' && !(ALLOW_HTTP && base.protocol === 'http:')) {
  console.error('E2E_BASE_URL debe ser HTTPS (usa E2E_ALLOW_HTTP=1 solo en local).');
  process.exit(2);
}

function urlFor(pathname) {
  return new URL(pathname, base).toString();
}

async function noHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.ok(
    overflow.scrollWidth <= overflow.clientWidth + 1,
    `${label} desborda horizontalmente: ${JSON.stringify(overflow)}`,
  );
}

async function auditAccessibility(page, label) {
  await page.addScriptTag({ path: AXE_PATH });
  const violations = await page.evaluate(async () => {
    const report = await globalThis.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
    });
    return report.violations
      .filter((violation) => violation.impact === 'critical' || violation.impact === 'serious')
      .map((violation) => ({ id: violation.id, nodes: violation.nodes.length }));
  });
  assert.deepEqual(violations, [], `accesibilidad ${label}: ${JSON.stringify(violations)}`);
}

async function main() {
  mkdirSync(ARTIFACTS, { recursive: true });
  const browser = await chromium.launch();
  const failures = [];
  try {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      const consoleErrors = [];
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      page.on('pageerror', (error) => consoleErrors.push(String(error)));
      const network = createNetworkRecorder();
      page.on('response', network.onResponse);
      page.on('requestfailed', network.onRequestFailed);

      for (const pathname of PUBLIC_PATHS) {
        await page.goto(urlFor(pathname), { waitUntil: 'domcontentloaded' });
        await page.locator('main h1').first().waitFor({ timeout: 30_000 });
        assert.equal(
          await page.getByText('Página no encontrada').count(),
          0,
          `${pathname} mostró la página 404`,
        );
        await noHorizontalOverflow(page, `${viewport.name} ${pathname}`);
      }
      await page.goto(urlFor('/'), { waitUntil: 'domcontentloaded' });
      await page.getByText('Tu vida. Tu barrio. Tu historia.').waitFor({ timeout: 30_000 });
      await auditAccessibility(page, `${viewport.name} /`);
      await page.screenshot({
        path: path.join(ARTIFACTS, `portada-${viewport.name}.png`),
        fullPage: true,
      });

      await page.goto(urlFor('/estado'), { waitUntil: 'domcontentloaded' });
      await page.getByText('Estado general').waitFor({ timeout: 30_000 });

      if (USERNAME !== '' && PASSWORD !== '') {
        await page.goto(urlFor('/entrar'), { waitUntil: 'domcontentloaded' });
        await page.getByTestId('identifier').fill(USERNAME);
        await page.getByTestId('password').fill(PASSWORD);
        await page.getByTestId('login-submit').click();
        await page.waitForURL(/\/(crear-personaje|juego|mi-personaje)/, { timeout: 30_000 });
        const session = await page.evaluate(async () => (await fetch('/auth/session')).status);
        assert.equal(session, 200, 'la sesión debe quedar establecida');

        await page.goto(urlFor('/crear-personaje'), { waitUntil: 'domcontentloaded' });
        await page.locator('main h1').first().waitFor({ timeout: 30_000 });
        await page.screenshot({
          path: path.join(ARTIFACTS, `crear-personaje-${viewport.name}.png`),
          fullPage: true,
        });

        await page.goto(urlFor('/juego'), { waitUntil: 'domcontentloaded' });
        await page.getByTestId('logout-button').click();
        await page.goto(urlFor('/crear-personaje'), { waitUntil: 'domcontentloaded' });
        await page.waitForURL(/\/entrar/, { timeout: 30_000 });
      }

      const networkEntries = network.entries();
      writeFileSync(
        path.join(ARTIFACTS, `network-${viewport.name}.json`),
        `${JSON.stringify(networkEntries, null, 2)}\n`,
      );
      if (networkEntries.length > 0) {
        console.log(`RED ${viewport.name} ${summarizeNetwork(networkEntries).join(' | ')}`);
      }
      const serverErrors = networkEntries.filter(
        (entry) => entry.kind === 'response' && entry.status >= 500,
      );
      assert.deepEqual(
        serverErrors,
        [],
        `respuestas 5xx en ${viewport.name}: ${summarizeNetwork(serverErrors).join('; ')}`,
      );

      const unexpected = consoleErrors.filter(
        (text) =>
          !text.includes('401 (Unauthorized)') &&
          !text.includes('Failed to load resource: the server responded with a status of 401'),
      );
      assert.deepEqual(
        unexpected,
        [],
        `errores de consola en ${viewport.name}: ${JSON.stringify(unexpected)}; red: ${
          summarizeNetwork(networkEntries).join('; ') || 'sin respuestas >= 400'
        }`,
      );
      await context.close();
    }

    const robots = await fetch(urlFor('/robots.txt'));
    assert.equal(robots.status, 200, 'robots.txt debe responder');
    assert.match(await robots.text(), /Sitemap:/);
    const sitemap = await fetch(urlFor('/sitemap.xml'));
    assert.equal(sitemap.status, 200, 'sitemap.xml debe responder');
    assert.match(await sitemap.text(), /<urlset/);

    console.log(
      JSON.stringify({
        result: 'PASS',
        base: base.origin,
        viewports: VIEWPORTS.map((v) => v.name),
        authenticated: USERNAME !== '',
        artifacts: path.relative(REPO_ROOT, ARTIFACTS),
      }),
    );
  } catch (error) {
    failures.push(error);
    console.error(error);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
  if (failures.length > 0) process.exit(1);
}

await main();
