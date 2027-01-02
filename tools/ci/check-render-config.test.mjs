import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  LEGACY_BRANCH,
  parseRenderBlueprint,
  validateRenderBlueprint,
  checkRenderBlueprintFile,
} from './check-render-config.mjs';

const blueprintUrl = new URL('../../render.yaml', import.meta.url);
const blueprint = await readFile(blueprintUrl, 'utf8');

function mutate(from, to) {
  assert.ok(blueprint.includes(from), `el fixture debe contener: ${from}`);
  return blueprint.replace(from, to);
}

test('el Blueprint real pasa las reglas de staging', async () => {
  const { problems } = await checkRenderBlueprintFile(blueprintUrl);
  assert.deepEqual(problems, []);
});

test('el servicio despliega desde main y nunca desde la rama retirada', () => {
  const [service] = parseRenderBlueprint(blueprint);
  assert.equal(service.branch, 'main');
  assert.notEqual(service.branch, LEGACY_BRANCH);

  const problems = validateRenderBlueprint(
    parseRenderBlueprint(mutate('branch: main', `branch: ${LEGACY_BRANCH}`)),
  );
  assert.ok(problems.some((problem) => problem.includes(LEGACY_BRANCH)));
});

test('autoDeploy sigue apagado hasta verificar el deploy live', () => {
  const [service] = parseRenderBlueprint(blueprint);
  assert.equal(service.autoDeployTrigger, 'off');
  for (const trigger of ['checksPass', 'commit']) {
    const problems = validateRenderBlueprint(
      parseRenderBlueprint(mutate('autoDeployTrigger: off', `autoDeployTrigger: ${trigger}`)),
    );
    assert.ok(problems.some((problem) => problem.includes('autoDeployTrigger')));
  }
});

test('el startCommand ejecuta el migrador normal y arranca la API al final', () => {
  const [service] = parseRenderBlueprint(blueprint);
  const steps = service.startCommand.split('&&').map((step) => step.trim());
  assert.deepEqual(steps, [
    'node packages/runtime/dist/migrate-cli.js',
    'node services/api/dist/server.js',
  ]);

  const withFlag = validateRenderBlueprint(
    parseRenderBlueprint(
      mutate(
        'node packages/runtime/dist/migrate-cli.js && node services/api/dist/server.js',
        'node packages/runtime/dist/migrate-cli.js --reconcile-legacy-portal && node packages/runtime/dist/migrate-cli.js && node services/api/dist/server.js',
      ),
    ),
  );
  assert.ok(withFlag.some((problem) => problem.includes('--reconcile-legacy-portal')));

  const withoutServer = validateRenderBlueprint(
    parseRenderBlueprint(
      mutate(
        'node packages/runtime/dist/migrate-cli.js && node services/api/dist/server.js',
        'node packages/runtime/dist/migrate-cli.js',
      ),
    ),
  );
  assert.ok(withoutServer.some((problem) => problem.includes('arrancar la API')));
});

test('el startCommand no puede quedarse sin el migrador', () => {
  const problems = validateRenderBlueprint(
    parseRenderBlueprint(
      mutate(
        'node packages/runtime/dist/migrate-cli.js && node services/api/dist/server.js',
        'node services/api/dist/server.js',
      ),
    ),
  );
  assert.ok(problems.some((problem) => problem.includes('paso 1 del startCommand')));
});

test('las cadenas de Neon se declaran sin valor: migración directa y API pooled', () => {
  const [service] = parseRenderBlueprint(blueprint);
  const env = new Map(service.envVars.map((entry) => [entry.key, entry]));
  assert.equal(env.get('MIGRATION_DATABASE_URL').sync, 'false');
  assert.equal(env.get('DATABASE_URL').sync, 'false');
  assert.equal(env.get('MIGRATION_DATABASE_URL').value, undefined);
  assert.equal(env.get('DATABASE_URL').value, undefined);
  assert.equal(env.get('EDGE_PROXY_SECRET').sync, 'false');
  assert.equal(env.get('EDGE_PROXY_SECRET').value, undefined);
  assert.equal(env.get('NODE_ENV').value, 'staging');
  assert.equal(env.get('ADMIN_SECRET_KEY').generateValue, 'true');

  const leaked = validateRenderBlueprint(
    parseRenderBlueprint(
      mutate(
        '              - key: MIGRATION_DATABASE_URL\n                sync: false',
        '              - key: MIGRATION_DATABASE_URL\n                value: postgres://example',
      ),
    ),
  );
  assert.ok(leaked.some((problem) => problem.includes('MIGRATION_DATABASE_URL')));
});

test('el health check apunta a /ready', () => {
  const [service] = parseRenderBlueprint(blueprint);
  assert.equal(service.healthCheckPath, '/ready');
});
