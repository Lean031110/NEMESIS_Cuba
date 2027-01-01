#!/usr/bin/env node
/**
 * El workflow de despliegue espera los checks por su nombre exacto. Si el
 * nombre cambia en `pg-lab.yml` y no en `deploy-cloudflare.yml` (o al revés),
 * el despliegue espera para siempre un check que nunca aparecerá y agota su
 * plazo de 30 minutos. Esta prueba ata los dos archivos.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const WORKFLOWS = path.join(ROOT, '.github', 'workflows');

function read(name) {
  return readFileSync(path.join(WORKFLOWS, name), 'utf8');
}

function migrationVersions() {
  return readdirSync(path.join(ROOT, 'db', 'migrations'))
    .filter((file) => /^\d{4}_.*\.sql$/.test(file))
    .map((file) => file.slice(0, 4))
    .sort();
}

test('el nombre del check de migraciones coincide en pg-lab y deploy-cloudflare', () => {
  const pgLab = read('pg-lab.yml');
  const deploy = read('deploy-cloudflare.yml');

  const jobName = pgLab.match(
    /^ {4}name: (Actualización .*?) · PostgreSQL \$\{\{ matrix\.pg \}\}$/m,
  );
  assert.ok(jobName, 'pg-lab.yml debe declarar el job de actualización de migraciones');

  const template = jobName[1];
  for (const pg of ['17', '18']) {
    const expected = `${template} · PostgreSQL ${pg}`;
    assert.ok(
      deploy.includes(`"${expected}"`),
      `deploy-cloudflare.yml debe esperar el check "${expected}"`,
    );
  }
});

test('el check de migraciones no anuncia una versión distinta de la última migración', () => {
  const versions = migrationVersions();
  assert.ok(versions.length > 0, 'db/migrations debe contener migraciones');

  const last = versions.at(-1);
  const first = versions[0];
  const announced = read('pg-lab.yml').match(/Actualización (\d{4}) → (\d{4})/);
  assert.ok(announced, 'el job de migraciones debe anunciar el rango que verifica');

  assert.equal(
    announced[2],
    last,
    `el job anuncia la migración ${announced[2]} pero la última es ${last}`,
  );
  assert.equal(
    announced[1],
    first,
    `el job anuncia el inicio ${announced[1]} pero la primera migración es ${first}`,
  );
});

test('el despliegue solo se dispara desde main', () => {
  const deploy = read('deploy-cloudflare.yml');
  const push = deploy.match(/^ {2}push:\n(?: {4}.*\n)+/m);
  assert.ok(push, 'deploy-cloudflare.yml debe declarar un trigger push');

  const branches = [...push[0].matchAll(/^ {6}- (.+)$/gm)].map((match) => match[1].trim());
  assert.deepEqual(branches, ['main'], 'el despliegue solo debe dispararse desde main');

  assert.match(
    deploy,
    /if: github\.ref == 'refs\/heads\/main'\n/,
    'preflight debe restringirse a main para que workflow_dispatch no despliegue otra rama',
  );
});
