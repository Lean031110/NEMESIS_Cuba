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

function deployWorkflow() {
  return read('deploy-cloudflare.yml');
}

/** Bloque YAML del trigger `on:` (desde `on:` hasta `permissions:`). */
function triggerBlock(source) {
  const match = source.match(/^on:\n([\s\S]*?)^permissions:/m);
  assert.ok(match, 'deploy-cloudflare.yml debe declarar el bloque on:');
  return match[1];
}

/** Bloque YAML de un job de primer nivel (desde `  nombre:` hasta el siguiente job). */
function jobBlock(source, name) {
  const marker = `\n  ${name}:\n`;
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `deploy-cloudflare.yml debe declarar el job ${name}`);
  const rest = source.slice(start + marker.length);
  const next = rest.match(/^ {2}[a-zA-Z_][a-zA-Z0-9_-]*:\s*$/m);
  return next ? rest.slice(0, next.index) : rest;
}

/** Línea `if:` del job (en la cabecera del job, antes de `steps:`). */
function jobCondition(source, name) {
  const block = jobBlock(source, name);
  const header = block.split(/^ {4}steps:/m)[0];
  const match = header.match(/^ {4}if: (.+)$/m);
  assert.ok(match, `el job ${name} debe declarar una condición if:`);
  return match[1];
}

test('el workflow de despliegue no tiene trigger automático por push', () => {
  const trigger = triggerBlock(deployWorkflow());

  assert.doesNotMatch(trigger, /^ {2}push:/m, 'el despliegue no puede dispararse por push');
  assert.doesNotMatch(
    trigger,
    /^ {2}pull_request:/m,
    'el despliegue no puede dispararse por pull_request',
  );
  assert.doesNotMatch(trigger, /^ {2}schedule:/m, 'el despliegue no puede dispararse por horario');
  assert.doesNotMatch(
    trigger,
    /feature\/frontend-progressive-development/,
    'la rama de deploy antigua no puede reaparecer',
  );

  const triggers = [...trigger.matchAll(/^ {2}([a-zA-Z_]+):/gm)].map((match) => match[1]);
  assert.deepEqual(
    triggers,
    ['workflow_dispatch'],
    'el único trigger permitido es workflow_dispatch',
  );
});

test('confirm_deploy es booleano y está desactivado por defecto', () => {
  const trigger = triggerBlock(deployWorkflow());
  const marker = '\n      confirm_deploy:\n';
  const start = trigger.indexOf(marker);
  assert.ok(start >= 0, 'workflow_dispatch debe declarar la entrada confirm_deploy');
  const rest = trigger.slice(start + marker.length);
  const next = rest.match(/^ {6}[a-zA-Z_]/m);
  const input = next ? rest.slice(0, next.index) : rest;

  assert.match(input, /^ {8}type: boolean$/m, 'confirm_deploy debe ser booleano');
  assert.match(input, /^ {8}default: false$/m, 'confirm_deploy debe estar desactivado por defecto');
  assert.doesNotMatch(
    input,
    /default:\s*true/,
    'confirm_deploy no puede estar activado por defecto',
  );
});

test('autorizacion rechaza otra rama, otro usuario y la falta de confirmación', () => {
  const workflow = deployWorkflow();
  const guard = jobBlock(workflow, 'autorizacion');

  assert.match(
    guard,
    /CONFIRM_DEPLOY: \$\{\{ inputs\.confirm_deploy \}\}/,
    'la guarda debe leer confirm_deploy',
  );
  assert.match(
    guard,
    /GITHUB_REF[^\n]*refs\/heads\/main|refs\/heads\/main/,
    'la guarda debe exigir refs/heads/main',
  );
  assert.match(guard, /GITHUB_ACTOR[^\n]*Lean031110/, 'la guarda debe exigir el actor Lean031110');
  assert.match(
    guard,
    /GITHUB_TRIGGERING_ACTOR[^\n]*Lean031110/,
    'la guarda debe exigir el usuario que dispara Lean031110',
  );
  assert.match(
    guard,
    /CONFIRM_DEPLOY[^\n]*!= "true"|!= "true"[^\n]*CONFIRM_DEPLOY/,
    'la guarda debe exigir confirm_deploy=true',
  );
});

test('preflight y deploy solo se ejecutan en main, por Lean031110 y con confirmación', () => {
  const workflow = deployWorkflow();
  for (const job of ['preflight', 'deploy']) {
    const condition = jobCondition(workflow, job);
    assert.match(
      condition,
      /github\.ref == 'refs\/heads\/main'/,
      `${job} debe restringirse a main`,
    );
    assert.match(
      condition,
      /github\.actor == 'Lean031110'/,
      `${job} debe restringirse al titular Lean031110`,
    );
    assert.match(
      condition,
      /github\.triggering_actor == 'Lean031110'/,
      `${job} debe restringirse al usuario que dispara Lean031110`,
    );
    assert.match(
      condition,
      /inputs\.confirm_deploy == true/,
      `${job} debe exigir confirm_deploy=true`,
    );
  }
});

test('el despliegue depende de la guarda y del preflight', () => {
  const workflow = deployWorkflow();
  assert.match(jobBlock(workflow, 'preflight'), /^ {4}needs: autorizacion$/m);
  const deploy = jobBlock(workflow, 'deploy');
  assert.match(deploy, /^ {4}needs: \[autorizacion, preflight\]$/m);
});

test('se conservan los checks obligatorios, el gate de derechos y los smoke tests', () => {
  const deploy = jobBlock(deployWorkflow(), 'deploy');

  const required = [
    'Node 22 — formato, diseño, lint, tipos, pruebas y build',
    'Chromium headless · 5 viewports',
    'Economía PG17',
    'Laboratorio P1 · PostgreSQL 17',
    'Laboratorio P2 · PostgreSQL 17',
    'Laboratorio PG17',
    'Economía PG18',
    'Laboratorio P1 · PostgreSQL 18',
    'Laboratorio P2 · PostgreSQL 18',
    'Laboratorio PG18',
    'Escaneo de secretos (árbol actual)',
    'Imagen de contenedor y Compose',
    'Actualización 0001 → 0032 · PostgreSQL 17',
    'Actualización 0001 → 0032 · PostgreSQL 18',
  ];
  const declared = deploy.match(/required=\(\n([\s\S]*?)\n {10}\)/);
  assert.ok(declared, 'deploy debe declarar la lista required de checks');
  const names = [...declared[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(names, required, 'no se puede quitar ni debilitar ningún check obligatorio');

  const steps = [
    'Gate de derechos de assets',
    'Smoke posterior al despliegue',
    'Verificar que el Worker publicó el bundle compilado',
    'Smoke E2E remoto',
  ];
  for (const step of steps) {
    assert.ok(deploy.includes(`name: ${step}`), `deploy debe conservar el paso "${step}"`);
  }
  assert.ok(
    deploy.indexOf('Gate de derechos de assets') <
      deploy.indexOf('name: Desplegar Worker y assets'),
    'el gate de derechos debe ejecutarse antes de desplegar',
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
