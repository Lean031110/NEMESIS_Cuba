// Informe de cobertura territorial (tercera pasada, F).
//
// Cruza el catálogo administrativo con el contenido jugable real. No genera
// escenas ni marca territorios como jugables para completar una estadística.
// La geometría administrativa no se inventa: mientras no haya fuentes
// autorizadas, el explorador sigue sin polígonos.
//
// Uso: node tools/world-content/src/coverage-report.mjs [--out <file>]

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
const UPDATED = '2026-12-10';

export function buildCoverage(territoryCatalog, sceneBundle, { updatedAt = UPDATED } = {}) {
  const scenesByTerritory = new Map();
  for (const scene of sceneBundle.scenes) {
    if (scene.territoryId === null) continue;
    const list = scenesByTerritory.get(scene.territoryId) ?? [];
    list.push(scene);
    scenesByTerritory.set(scene.territoryId, list);
  }

  const rows = territoryCatalog.territories.map((territory) => {
    const scenes = scenesByTerritory.get(territory.id) ?? [];
    return {
      id: territory.id,
      name: territory.name,
      type: territory.type,
      administrativeCode: territory.administrativeCode,
      registered: true,
      selectableAsOrigin:
        territory.type === 'province' || territory.type === 'special-municipality',
      contentInDevelopment: scenes.some((scene) => scene.synthetic),
      published: false,
      synthetic: scenes.some((scene) => scene.synthetic),
      verified: false,
      source: territoryCatalog.source?.publisher ?? '—',
      confidence:
        scenes.length === 0
          ? 'Administrativa (sin contenido)'
          : 'Administrativa; contenido sintético',
      updatedAt,
    };
  });

  const counts = {
    registered: rows.length,
    selectableAsOrigin: rows.filter((row) => row.selectableAsOrigin).length,
    inDevelopment: rows.filter((row) => row.contentInDevelopment).length,
    published: rows.filter((row) => row.published).length,
    synthetic: rows.filter((row) => row.synthetic).length,
    verified: rows.filter((row) => row.verified).length,
  };
  const orphans = sceneBundle.scenes
    .filter(
      (scene) => scene.territoryId !== null && !rows.some((row) => row.id === scene.territoryId),
    )
    .map((scene) => scene.sceneId);
  return { counts, rows, orphans, updatedAt };
}

export function renderCoverageMarkdown(coverage) {
  const { counts, rows, updatedAt } = coverage;
  const mark = (value) => (value ? 'sí' : 'no');
  const lines = [
    '# Cobertura territorial nacional (tercera pasada)',
    '',
    `Actualizado: ${updatedAt}. Generado por \`tools/world-content/src/coverage-report.mjs\`.`,
    '',
    '## Resumen',
    '',
    `- Territorios registrados: **${counts.registered}** (15 provincias, 1 municipio especial y 167 municipios provinciales).`,
    `- Seleccionables como origen: **${counts.selectableAsOrigin}** (15 provincias y el municipio especial).`,
    `- Con contenido en desarrollo: **${counts.inDevelopment}**.`,
    `- Con contenido publicado: **${counts.published}**.`,
    `- Con escena sintética: **${counts.synthetic}**.`,
    `- Con escena jugable verificada: **${counts.verified}**.`,
    '',
    'Un territorio registrado no es un territorio jugable. El contenido del barrio piloto es',
    'sintético y su geometría es autoridad del servidor, no cartografía oficial. Ninguna escena',
    'se marca verificada sin una prueba reproducible de navegación dentro del juego.',
    '',
    '## Matriz',
    '',
    '| Territorio | Tipo | Código | Registrado | Origen | En desarrollo | Publicado | Sintética | Verificada | Fuente | Confianza | Actualizado |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const row of rows) {
    lines.push(
      `| ${row.name} | ${row.type} | ${row.administrativeCode ?? '—'} | ${mark(row.registered)} | ${mark(row.selectableAsOrigin)} | ${mark(row.contentInDevelopment)} | ${mark(row.published)} | ${mark(row.synthetic)} | ${mark(row.verified)} | ${row.source} | ${row.confidence} | ${row.updatedAt} |`,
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
  const flags = { out: DEFAULT_OUT };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--out') {
      const value = argv[index + 1];
      if (!value) throw new Error('--out needs a path');
      flags.out = path.resolve(value);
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
  const coverage = buildCoverage(territoryCatalog, sceneBundle);
  if (coverage.orphans.length > 0) {
    throw new Error(`escenas con territorio desconocido: ${coverage.orphans.join(', ')}`);
  }
  await mkdir(path.dirname(flags.out), { recursive: true });
  await writeFile(flags.out, renderCoverageMarkdown(coverage), 'utf8');
  process.stdout.write(
    `coverage: ${coverage.counts.registered} registered, ${coverage.counts.inDevelopment} in development, ${coverage.counts.verified} verified\n`,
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
