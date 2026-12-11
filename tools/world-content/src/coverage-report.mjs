// Informe de cobertura territorial (cuarta pasada, E).
//
// Deriva los estados del contenido real: catálogo administrativo + paquete de
// escenas publicado. No hay que poner `published = false` ni `verified = false`
// a mano por territorio. Los estados no son mutuamente excluyentes: una escena
// puede estar publicada y no verificada, o sintética y en revisión.
//
// Uso: node tools/world-content/src/coverage-report.mjs [--out <file>] [--as-of YYYY-MM-DD]

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
export const TERRITORY_PATH = path.join(
  REPO_ROOT,
  'apps/web/src/territory/data/cuba-territories.json',
);
export const SCENES_PATH = path.join(
  REPO_ROOT,
  'apps/web/src/game/territory/data/playable-scenes.json',
);
export const DEFAULT_OUT = path.join(REPO_ROOT, 'docs/status/89_NATIONAL_COVERAGE_REPORT.md');

export const CONTENT_STATES = Object.freeze([
  'registered',
  'selectableAsOrigin',
  'inDevelopment',
  'synthetic',
  'inReview',
  'published',
  'verified',
  'retired',
]);

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function buildCoverage(territoryCatalog, sceneBundle, { updatedAt = today() } = {}) {
  const scenesByTerritory = new Map();
  for (const scene of sceneBundle.scenes) {
    if (scene.territoryId === null) continue;
    const list = scenesByTerritory.get(scene.territoryId) ?? [];
    list.push(scene);
    scenesByTerritory.set(scene.territoryId, list);
  }

  const rows = territoryCatalog.territories.map((territory) => {
    const scenes = scenesByTerritory.get(territory.id) ?? [];
    const statuses = scenes.map((scene) => scene.status ?? 'draft');
    const synthetic = scenes.some((scene) => scene.synthetic);
    const inDevelopment = scenes.some(
      (scene) => !['published', 'verified'].includes(scene.status ?? 'draft'),
    );
    return {
      id: territory.id,
      name: territory.name,
      type: territory.type,
      administrativeCode: territory.administrativeCode,
      states: {
        registered: true,
        selectableAsOrigin:
          territory.type === 'province' || territory.type === 'special-municipality',
        inDevelopment,
        synthetic,
        inReview: statuses.includes('review'),
        published: statuses.includes('published') || statuses.includes('verified'),
        verified: statuses.includes('verified'),
        retired: territory.status === 'retired' || statuses.includes('retired'),
      },
      sceneIds: scenes.map((scene) => scene.sceneId),
      source: territoryCatalog.source?.publisher ?? '—',
      confidence:
        scenes.length === 0
          ? 'Administrativa (sin contenido)'
          : synthetic
            ? 'Administrativa; contenido sintético'
            : 'Administrativa; contenido vinculado',
      updatedAt,
    };
  });

  const counts = Object.fromEntries(
    CONTENT_STATES.map((state) => [state, rows.filter((row) => row.states[state]).length]),
  );
  const orphans = sceneBundle.scenes
    .filter(
      (scene) => scene.territoryId !== null && !rows.some((row) => row.id === scene.territoryId),
    )
    .map((scene) => scene.sceneId);
  return { counts, rows, orphans, updatedAt, contentVersion: sceneBundle.contentVersion };
}

export function renderCoverageMarkdown(coverage) {
  const { counts, rows, updatedAt, contentVersion } = coverage;
  const mark = (value) => (value ? 'sí' : 'no');
  const lines = [
    '# Cobertura territorial nacional (cuarta pasada)',
    '',
    `Actualizado: ${updatedAt}. Paquete de contenido: ${contentVersion}. Generado por \`tools/world-content/src/coverage-report.mjs\`.`,
    '',
    '## Resumen',
    '',
    `- Territorios registrados: **${counts.registered}** (incluye el nodo país; 15 provincias, 1 municipio especial y 167 municipios provinciales).`,
    `- Seleccionables como origen: **${counts.selectableAsOrigin}** (15 provincias y el municipio especial).`,
    `- Con contenido en desarrollo: **${counts.inDevelopment}**.`,
    `- Con escena sintética: **${counts.synthetic}**.`,
    `- Con contenido en revisión: **${counts.inReview}**.`,
    `- Con contenido publicado: **${counts.published}**.`,
    `- Con escena jugable verificada: **${counts.verified}**.`,
    `- Retirados: **${counts.retired}**.`,
    '',
    'Los estados se derivan del catálogo y del paquete de escenas; no se mantienen a mano por',
    'territorio y no son mutuamente excluyentes. Un territorio registrado no es un territorio',
    'jugable. El barrio piloto es sintético y su geometría es autoridad del servidor, no',
    'cartografía oficial. Ninguna escena se marca verificada sin una prueba reproducible de',
    'navegación dentro del juego.',
    '',
    '## Matriz',
    '',
    '| Territorio | Tipo | Código | Registrado | Origen | En desarrollo | Sintética | En revisión | Publicado | Verificada | Retirado | Escenas | Fuente | Confianza | Actualizado |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const row of rows) {
    const state = row.states;
    lines.push(
      `| ${row.name} | ${row.type} | ${row.administrativeCode ?? '—'} | ${mark(state.registered)} | ${mark(state.selectableAsOrigin)} | ${mark(state.inDevelopment)} | ${mark(state.synthetic)} | ${mark(state.inReview)} | ${mark(state.published)} | ${mark(state.verified)} | ${mark(state.retired)} | ${row.sceneIds.join(', ') || '—'} | ${row.source} | ${row.confidence} | ${row.updatedAt} |`,
    );
  }
  lines.push(
    '',
    '## Contrato de ingestión de geometría (fase posterior)',
    '',
    'Antes de incorporar polígonos administrativos se debe registrar: procedencia, licencia exacta,',
    'versión de la fuente, fecha de acceso, precisión declarada y método de simplificación.',
    'No se admiten límites provinciales ni calles inventadas. Mientras no exista una fuente',
    'autorizada, el explorador territorial se mantiene sin geometría.',
    '',
  );
  return `${lines.join('\n')}\n`;
}

function parseArgs(argv) {
  const flags = { out: DEFAULT_OUT, asOf: today() };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--out') {
      const value = argv[index + 1];
      if (!value) throw new Error('--out needs a path');
      flags.out = path.resolve(value);
      index += 1;
    } else if (argv[index] === '--as-of') {
      const value = argv[index + 1];
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('--as-of needs YYYY-MM-DD');
      flags.asOf = value;
      index += 1;
    } else if (argv[index] === '--help' || argv[index] === '-h') {
      flags.help = true;
    } else {
      throw new Error(`unknown argument: ${argv[index]}`);
    }
  }
  return flags;
}

async function main(argv) {
  const [territoryCatalog, sceneBundle] = await Promise.all([
    readFile(TERRITORY_PATH, 'utf8').then(JSON.parse),
    readFile(SCENES_PATH, 'utf8').then(JSON.parse),
  ]);
  const flags = parseArgs(argv);
  const coverage = buildCoverage(territoryCatalog, sceneBundle, { updatedAt: flags.asOf });
  if (coverage.orphans.length > 0) {
    throw new Error(`escenas con territorio desconocido: ${coverage.orphans.join(', ')}`);
  }
  await mkdir(path.dirname(flags.out), { recursive: true });
  await writeFile(flags.out, renderCoverageMarkdown(coverage), 'utf8');
  process.stdout.write(
    `coverage: ${coverage.counts.registered} registered, ${coverage.counts.inDevelopment} in development, ${coverage.counts.inReview} in review, ${coverage.counts.verified} verified\n`,
  );
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`error: ${error.message}\n`);
    process.exitCode = 1;
  });
}
