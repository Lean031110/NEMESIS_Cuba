#!/usr/bin/env node
/**
 * Verifica el Blueprint de Render del staging.
 *
 * Reglas que protege este control:
 * - El servicio despliega desde `main`; la rama histórica
 *   `feature/frontend-progressive-development` no vuelve a aparecer.
 * - `autoDeployTrigger` sigue en `off`: el backend no sigue a `main` y el
 *   Blueprint no se sincroniza. No se acepta `checksPass` ni `commit`.
 * - El arranque ejecuta el migrador normal y después Fastify. La reconciliación
 *   de la historia legada 0018/0019 no está demostrada, así que el flag
 *   `--reconcile-legacy-portal` no pertenece a este `startCommand` (va en una PR
 *   aparte para entornos legacy).
 * - La migración recibe su propia cadena directa (`MIGRATION_DATABASE_URL`) y la
 *   API la pooled (`DATABASE_URL`), ambas sin valor en el archivo.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const LEGACY_BRANCH = 'feature/frontend-progressive-development';
export const RECONCILE_FLAG = '--reconcile-legacy-portal';
export const MIGRATE_CLI = 'node packages/runtime/dist/migrate-cli.js';
export const API_SERVER = 'node services/api/dist/server.js';
export const REQUIRED_START_SEQUENCE = [MIGRATE_CLI, API_SERVER];
const DASHBOARD_ONLY_KEYS = [
  'MIGRATION_DATABASE_URL',
  'DATABASE_URL',
  'EDGE_PROXY_SECRET',
  'MAIL_TRANSPORT',
  'BREVO_API_KEY',
  'MAIL_FROM',
];

function stripComment(line) {
  const index = line.search(/(^|\s)#/);
  return (index === -1 ? line : line.slice(0, index)).replace(/\s+$/, '');
}

function indentOf(line) {
  return line.length - line.trimStart().length;
}

function unquote(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Parser del subconjunto de YAML que usa `render.yaml`: un servicio `web` con
 * escalares y una lista `envVars` de `key` + `value`/`sync`/`generateValue`.
 */
export function parseRenderBlueprint(source) {
  const lines = source
    .split('\n')
    .map(stripComment)
    .filter((line) => line.trim() !== '');
  const services = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!/^-\s*type:\s*web$/.test(lines[index].trim())) {
      continue;
    }
    const baseIndent = indentOf(lines[index]);
    const service = { envVars: [] };
    let current = null;
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const line = lines[cursor];
      const indent = indentOf(line);
      if (indent < baseIndent) {
        break;
      }
      if (indent === baseIndent && /^-\s*type:/.test(line.trim())) {
        break;
      }
      const trimmed = line.trim();
      const keyValue = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(trimmed);
      if (trimmed.startsWith('- ')) {
        const entry = /^-\s*([A-Za-z_][\w-]*):\s*(.*)$/.exec(trimmed);
        if (entry !== null && indent === baseIndent + 4) {
          current = { key: unquote(entry[2]) };
          service.envVars.push(current);
        }
        continue;
      }
      if (keyValue === null) {
        continue;
      }
      const [, key, rawValue] = keyValue;
      if (indent === baseIndent + 2) {
        current = null;
        if (key === 'envVars') {
          continue;
        }
        service[key] = rawValue === '' ? null : unquote(rawValue);
        continue;
      }
      if (current !== null && indent >= baseIndent + 6) {
        current[key] = rawValue === '' ? true : unquote(rawValue);
      }
    }
    services.push(service);
  }
  return services;
}

export function validateRenderBlueprint(services) {
  const problems = [];
  if (services.length !== 1) {
    problems.push(`se esperaba exactamente un servicio web y hay ${services.length}`);
  }
  const [service] = services;
  if (service === undefined) {
    return problems;
  }

  if (service.branch !== 'main') {
    problems.push(`branch debe ser "main" y es "${service.branch ?? '(ausente)'}"`);
  }
  if (service.branch === LEGACY_BRANCH) {
    problems.push(`branch no puede volver a apuntar a ${LEGACY_BRANCH}`);
  }
  if (service.autoDeployTrigger !== 'off') {
    problems.push(
      `autoDeployTrigger debe seguir en "off" hasta verificar el deploy live y es ` +
        `"${service.autoDeployTrigger ?? '(ausente)'}"`,
    );
  }
  if (service.healthCheckPath !== '/ready') {
    problems.push(
      `healthCheckPath debe ser "/ready" y es "${service.healthCheckPath ?? '(ausente)'}"`,
    );
  }
  if (service.buildCommand !== 'npm ci && npm run build') {
    problems.push(`buildCommand debe ser "npm ci && npm run build"`);
  }

  const startSteps = String(service.startCommand ?? '')
    .split('&&')
    .map((step) => step.trim())
    .filter((step) => step !== '');
  if (startSteps.length !== REQUIRED_START_SEQUENCE.length) {
    problems.push(
      `startCommand debe tener ${REQUIRED_START_SEQUENCE.length} pasos y tiene ${startSteps.length}`,
    );
  }
  REQUIRED_START_SEQUENCE.forEach((expected, index) => {
    if (startSteps[index] !== expected) {
      problems.push(
        `paso ${index + 1} del startCommand debe ser "${expected}" y es ` +
          `"${startSteps[index] ?? '(ausente)'}"`,
      );
    }
  });
  if (startSteps.some((step) => step.includes(RECONCILE_FLAG))) {
    problems.push(
      `startCommand no debe incluir ${RECONCILE_FLAG}: el flag queda para una PR ` +
        'aparte de entornos legacy y no se aplica a staging',
    );
  }
  if (startSteps.at(-1) !== API_SERVER) {
    problems.push('startCommand debe arrancar la API en el último paso');
  }

  const env = new Map(service.envVars.map((entry) => [entry.key, entry]));
  const envValue = (key) => env.get(key)?.value;
  if (envValue('NODE_ENV') !== 'staging') {
    problems.push(`NODE_ENV debe ser "staging" y es "${envValue('NODE_ENV') ?? '(ausente)'}"`);
  }
  if (env.get('MIGRATION_DATABASE_URL')?.sync !== 'false') {
    problems.push('MIGRATION_DATABASE_URL debe declararse con sync: false');
  }
  if (env.get('DATABASE_URL')?.sync !== 'false') {
    problems.push('DATABASE_URL debe declararse con sync: false');
  }
  if (env.get('EDGE_PROXY_SECRET')?.sync !== 'false') {
    problems.push('EDGE_PROXY_SECRET debe declararse con sync: false');
  }
  if (env.get('ADMIN_SECRET_KEY')?.generateValue !== 'true') {
    problems.push('ADMIN_SECRET_KEY debe usar generateValue: true');
  }
  for (const key of DASHBOARD_ONLY_KEYS) {
    const entry = env.get(key);
    if (entry === undefined) {
      continue;
    }
    if (entry.value !== undefined) {
      problems.push(`${key} no debe llevar un valor literal en el repositorio`);
    }
  }
  return problems;
}

export async function checkRenderBlueprintFile(path) {
  const source = await readFile(path, 'utf8');
  const services = parseRenderBlueprint(source);
  const problems = validateRenderBlueprint(services);
  const effective = source.split('\n').map(stripComment).join('\n');
  if (effective.includes(LEGACY_BRANCH)) {
    problems.push(`render.yaml menciona la rama retirada ${LEGACY_BRANCH} fuera de un comentario`);
  }
  return { services, problems };
}

async function main() {
  const target = fileURLToPath(new URL('../../render.yaml', import.meta.url));
  const { problems } = await checkRenderBlueprintFile(target);
  if (problems.length > 0) {
    console.error(`render-config: ${problems.length} problema(s) en ${target}`);
    for (const problem of problems) {
      console.error(`  - ${problem}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log(
    `render-config: OK — ${target} apunta a main, autoDeploy off y migrador normal antes de la API`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
