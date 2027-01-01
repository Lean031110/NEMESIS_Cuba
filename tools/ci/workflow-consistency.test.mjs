#!/usr/bin/env node
/**
 * El workflow de despliegue espera los checks por su nombre exacto. Si un
 * nombre cambia en el workflow que lo produce y no en la lista `required` de
 * `deploy-cloudflare.yml` (o al revés), el despliegue espera para siempre un
 * check que nunca aparecerá y agota su plazo de 30 minutos. Estas pruebas atan
 * los dos lados para los 14 checks obligatorios, no solo el de migraciones.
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

function workflowFiles() {
  return readdirSync(WORKFLOWS).filter((file) => file.endsWith('.yml'));
}

function migrationVersions() {
  return readdirSync(path.join(ROOT, 'db', 'migrations'))
    .filter((file) => /^\d{4}_.*\.sql$/.test(file))
    .map((file) => file.slice(0, 4))
    .sort();
}

/** Nombres de check declarados por los jobs de un workflow, sin expandir matrices. */
function jobNames(source) {
  const jobsAt = source.search(/^jobs:\s*$/m);
  assert.notEqual(jobsAt, -1, 'el workflow debe declarar jobs');
  const body = source.slice(jobsAt);

  const jobs = [];
  let current = null;
  for (const line of body.split('\n')) {
    const jobId = line.match(/^ {2}([A-Za-z0-9_-]+):\s*$/);
    if (jobId) {
      current = { id: jobId[1], name: null };
      jobs.push(current);
      continue;
    }
    const jobName = line.match(/^ {4}name: (.+)$/);
    if (jobName && current && current.name === null) {
      current.name = jobName[1].trim();
    }
  }
  // Un job sin `name:` publica su id como nombre de check.
  return jobs.map((job) => job.name ?? job.id);
}

function matrixValues(source, key) {
  const match = source.match(new RegExp(`^\\s+${key}:\\s*\\[([^\\]]+)\\]`, 'm'));
  if (!match) return null;
  return match[1]
    .split(',')
    .map((value) => value.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

/** Expande un nombre con `${{ matrix.x }}` a los nombres concretos que se publican. */
function expandMatrix(template, source) {
  const keys = [...template.matchAll(/\$\{\{\s*matrix\.(\w+)\s*\}\}/g)].map((m) => m[1]);
  let expanded = [template];
  for (const key of keys) {
    const values = matrixValues(source, key);
    if (!values) return null;
    expanded = expanded.flatMap((name) =>
      values.map((value) =>
        name.replace(new RegExp(`\\$\\{\\{\\s*matrix\\.${key}\\s*\\}\\}`), value),
      ),
    );
  }
  return expanded;
}

/** Nombres de check concretos que produce el workflow, con la matriz expandida. */
function producedChecks(source) {
  const produced = [];
  for (const template of jobNames(source)) {
    const expanded = expandMatrix(template, source);
    if (expanded === null) {
      produced.push({ name: template, unresolved: true });
      continue;
    }
    for (const name of expanded) produced.push({ name, unresolved: false });
  }
  return produced;
}

/** Ramas del trigger `push`, `'todas'` si no filtra, o `null` si no hay `push`. */
function pushBranches(source) {
  const onBlock = source.match(/^on:\n([\s\S]*?)(?=^\S)/m);
  if (!onBlock) return null;
  const body = onBlock[1];
  const start = body.search(/^ {2}push:/m);
  if (start === -1) return null;
  const rest = body.slice(start);
  const end = rest.slice(1).search(/^ {2}\S/m);
  const push = end === -1 ? rest : rest.slice(0, end + 1);

  const inline = push.match(/branches:\s*\[([^\]]+)\]/);
  if (inline) {
    return inline[1]
      .split(',')
      .map((branch) => branch.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
  }
  const listed = [...push.matchAll(/^ {6}- (.+)$/gm)].map((m) => m[1].trim());
  return listed.length > 0 ? listed : 'todas';
}

/** Los checks que `deploy-cloudflare.yml` exige antes de desplegar. */
function requiredChecks(deploy) {
  const block = deploy.match(/required=\(\n([\s\S]*?)\n\s*\)/);
  assert.ok(block, 'deploy-cloudflare.yml debe declarar la lista `required` de checks');
  const names = [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(names.length > 0, 'la lista `required` no puede estar vacía');
  return names;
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

test('cada check obligatorio del despliegue lo produce un job con ese nombre exacto', () => {
  const sources = new Map(workflowFiles().map((file) => [file, read(file)]));
  const producers = new Map();
  for (const [file, source] of sources) {
    for (const { name, unresolved } of producedChecks(source)) {
      assert.ok(
        !unresolved,
        `${file} publica el check "${name}" con una matriz que no se pudo expandir`,
      );
      if (!producers.has(name)) producers.set(name, []);
      producers.get(name).push(file);
    }
  }

  const unknown = requiredChecks(sources.get('deploy-cloudflare.yml')).filter(
    (name) => !producers.has(name),
  );
  assert.deepEqual(
    unknown,
    [],
    `deploy-cloudflare.yml espera checks que ningún job publica: ${unknown.join(' | ')}`,
  );
});

test('cada check obligatorio pertenece a un workflow que corre en push a main', () => {
  const sources = new Map(workflowFiles().map((file) => [file, read(file)]));
  const orphans = [];

  for (const name of requiredChecks(sources.get('deploy-cloudflare.yml'))) {
    const runsOnMain = [...sources].some(([file, source]) => {
      if (file === 'deploy-cloudflare.yml') return false;
      if (!producedChecks(source).some((check) => check.name === name)) return false;
      const branches = pushBranches(source);
      return branches === 'todas' || (Array.isArray(branches) && branches.includes('main'));
    });
    if (!runsOnMain) orphans.push(name);
  }

  assert.deepEqual(
    orphans,
    [],
    `checks obligatorios que nunca se publican en push a main (el despliegue esperaría 30 min en vano): ${orphans.join(' | ')}`,
  );
});

test('el despliegue no espera sus propios jobs como si fueran gates externos', () => {
  const deploy = read('deploy-cloudflare.yml');
  const own = new Set(producedChecks(deploy).map((check) => check.name));
  const selfReferenced = requiredChecks(deploy).filter((name) => own.has(name));
  assert.deepEqual(selfReferenced, [], 'la lista `required` no debe incluir jobs del despliegue');
});
