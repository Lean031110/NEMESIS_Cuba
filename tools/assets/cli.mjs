#!/usr/bin/env node
/**
 * CLI del motor de recursos.
 *
 * Comandos:
 *   check                     valida manifiestos, licencias, deriva y entregas
 *   sync                      regenera los datos consumidos por el motor
 *   ingest [--dry-run]        procesa assets/incoming/krea en lote
 *   generate --kind <tipo>    genera muestras procedurales en artifacts/assets
 *                             (terrain, vegetation, building, city, regions, showcase, all)
 *   validate-delivery <dir>   valida una entrega aislada
 *
 * Ningún comando aprueba arte ni fusiona licencias: eso exige revisión humana.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalJson } from './src/canonical.mjs';
import { buildRuntimeLibrary, validateArtLibrary } from './src/registry.mjs';
import { buildDayNightTable } from './src/lighting.mjs';
import { buildEnvironmentBundle } from './src/weather.mjs';
import { ingestBatch } from './src/ingest.mjs';
import { validateAnimationSet, blockingAnimationFindings } from './src/animation.mjs';
import { buildBuilding } from './src/building.mjs';
import { planCity, renderCityPreview, validateCityPlan } from './src/city.mjs';
import { planRegions, textureBytes, withinBudget } from './src/regions.mjs';
import { buildShowcase } from './src/showcase.mjs';
import { buildTerrainSet, generateTransition } from './src/terrain.mjs';
import { generateVegetation } from './src/vegetation.mjs';
import { encodePng } from './src/png.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const ART_LIBRARY_PATH = join(REPO_ROOT, 'assets/catalog/art-library.json');
const LICENSE_REGISTRY_PATH = join(REPO_ROOT, 'tools/world-content/content/assets/registry.json');
const WEB_DATA_DIR = join(REPO_ROOT, 'apps/web/src/game/assets/data');
const ANIMATIONS_DIR = join(REPO_ROOT, 'assets/animations');
const INCOMING_DIR = join(REPO_ROOT, 'assets/incoming/krea');
const ARTIFACTS_DIR = join(REPO_ROOT, 'artifacts/assets');

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  if (index !== -1 && process.argv[index + 1] && !process.argv[index + 1].startsWith('--')) {
    return process.argv[index + 1];
  }
  return fallback;
}

function flag(name) {
  return process.argv.includes(`--${name}`);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function loadInputs() {
  return {
    library: readJson(ART_LIBRARY_PATH),
    licenseRegistry: readJson(LICENSE_REGISTRY_PATH),
  };
}

function animationManifests() {
  if (!existsSync(ANIMATIONS_DIR)) return [];
  return readdirSync(ANIMATIONS_DIR)
    .filter((file) => file.endsWith('.json'))
    .map((file) => ({
      file,
      path: join(ANIMATIONS_DIR, file),
      value: readJson(join(ANIMATIONS_DIR, file)),
    }));
}

function animationIds() {
  const ids = new Set();
  for (const manifest of animationManifests()) {
    for (const animation of manifest.value.animations ?? []) ids.add(animation.id);
  }
  return ids;
}

function runtimeArtifacts() {
  const { library } = loadInputs();
  return {
    library,
    runtime: buildRuntimeLibrary(library),
    dayNight: buildDayNightTable({ stepMinutes: 10 }),
    environment: buildEnvironmentBundle(),
  };
}

function webFiles(artifacts) {
  return {
    [join(WEB_DATA_DIR, 'asset-library.json')]: `${canonicalJson(artifacts.runtime)}\n`,
    [join(WEB_DATA_DIR, 'day-night.json')]: `${canonicalJson(artifacts.dayNight)}\n`,
    [join(WEB_DATA_DIR, 'environment.json')]: `${canonicalJson(artifacts.environment)}\n`,
  };
}

function reportFindings(label, findings) {
  const blocking = findings.filter((entry) => entry.severity === 'error');
  for (const finding of findings) {
    const level = finding.severity === 'error' ? 'ERROR' : 'AVISO';
    console.log(`  [${level}] ${label}: ${finding.code} — ${finding.message}`);
  }
  return blocking.length;
}

function commandCheck({ write = false } = {}) {
  let failures = 0;
  const { library, licenseRegistry } = loadInputs();
  const artFindings = validateArtLibrary(library, {
    licenseRegistry,
    rootDir: REPO_ROOT,
    animationIds: animationIds(),
  });
  failures += reportFindings('art-library', artFindings);

  for (const manifest of animationManifests()) {
    failures += reportFindings(
      `animations/${manifest.file}`,
      blockingAnimationFindings(validateAnimationSet(manifest.value)),
    );
  }

  const artifacts = runtimeArtifacts();
  for (const [path, expected] of Object.entries(webFiles(artifacts))) {
    const relative = path.slice(REPO_ROOT.length + 1);
    if (!existsSync(path)) {
      console.log(`  [ERROR] deriva: falta ${relative}; ejecuta npm run assets:sync`);
      failures += 1;
      continue;
    }
    if (readFileSync(path, 'utf8') !== expected) {
      console.log(`  [ERROR] deriva: ${relative} no coincide con el generador`);
      failures += 1;
    }
  }

  const pending = library.entries.filter((entry) => entry.review === 'pending_review').length;
  const integrated = library.entries.filter((entry) => entry.review === 'integrated').length;
  const approved = library.entries.filter((entry) => entry.review === 'approved').length;
  console.log(
    `Biblioteca: ${library.entries.length} recursos (${integrated} integrados, ${pending} en revisión, ${approved} aprobados).`,
  );

  if (write) {
    commandSync();
  }
  if (failures > 0) {
    console.error(`\n${failures} comprobación(es) fallidas.`);
    process.exitCode = 1;
    return;
  }
  console.log('Control de recursos correcto.');
}

function commandSync() {
  const artifacts = runtimeArtifacts();
  mkdirSync(WEB_DATA_DIR, { recursive: true });
  for (const [path, content] of Object.entries(webFiles(artifacts))) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    console.log(`escrito ${path.slice(REPO_ROOT.length + 1)}`);
  }
}

function commandIngest() {
  const dryRun = flag('dry-run');
  const { library } = loadInputs();
  const result = ingestBatch({
    incomingDir: INCOMING_DIR,
    repositoryRoot: REPO_ROOT,
    write: !dryRun,
    generatedAt: new Date().toISOString(),
    existing: library.entries.map((entry) => ({ assetId: entry.assetId })),
  });
  for (const entry of result.report.results) {
    const codes = entry.findings
      .filter((finding) => finding.severity === 'error')
      .map((finding) => finding.code);
    console.log(
      `${entry.status.toUpperCase().padEnd(15)} ${entry.assetId ?? entry.manifestPath}${
        codes.length > 0 ? ` — ${codes.join(', ')}` : ''
      }`,
    );
  }
  console.log(
    `\n${result.summary.deliveries} entregas: ${result.summary.readyForReview} listas para revisión, ` +
      `${result.summary.needsRevision} necesitan cambios, ${result.summary.rejected} rechazadas.`,
  );
  if (result.summary.deliveries === 0) {
    console.log('No hay entregas en assets/incoming/krea.');
    return;
  }
  if (dryRun) {
    console.log('Modo seco: no se escribieron archivos.');
  } else {
    console.log(
      'Revisa assets/reports/ingest-report.json y la hoja de contacto antes de aprobar nada.',
    );
  }
}

const BUILDING_SHOWCASE = Object.freeze([
  {
    building_type: 'residential',
    class: 'ECONOMY',
    architecture: 'rural_bungalow',
    floors: 1,
    roof: 'zinc_sheet',
    wall_palette: 'warm_cuban',
    balcony: false,
    columns: false,
    terrace: false,
    stairs: false,
    chimney: true,
    door: 'wood',
    windows: 'colonial_shutters',
    decor: ['plants'],
  },
  {
    building_type: 'residential',
    class: 'FAMILY',
    architecture: 'cuban_colonial',
    floors: 2,
    roof: 'red_tiles',
    wall_palette: 'cool_colonial',
    balcony: true,
    columns: true,
    terrace: false,
    stairs: false,
    chimney: true,
    door: 'double',
    windows: 'colonial_shutters',
    decor: ['plants', 'laundry'],
  },
  {
    building_type: 'residential',
    class: 'UPPER',
    architecture: 'cuban_modern',
    floors: 3,
    roof: 'flat_terrace',
    wall_palette: 'verdigris',
    balcony: true,
    columns: false,
    terrace: true,
    stairs: true,
    chimney: false,
    door: 'iron_gate',
    windows: 'modern',
    decor: ['plants'],
  },
  {
    building_type: 'commercial',
    class: 'STANDARD',
    architecture: 'cuban_modern',
    floors: 1,
    roof: 'flat_terrace',
    wall_palette: 'ocres',
    balcony: false,
    columns: false,
    terrace: false,
    stairs: false,
    chimney: false,
    door: 'iron_gate',
    windows: 'modern',
    decor: ['awning', 'sign'],
  },
]);

function commandGenerate() {
  const kind = arg('kind', 'all');
  const outDir = resolve(arg('out', ARTIFACTS_DIR));
  mkdirSync(outDir, { recursive: true });
  const written = [];
  const write = (relative, buffer) => {
    const path = join(outDir, relative);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, buffer);
    written.push(relative);
  };

  if (kind === 'all' || kind === 'terrain') {
    const set = buildTerrainSet({
      materials: ['grass', 'dirt', 'mud', 'sand', 'gravel', 'asphalt', 'pavement', 'tiles'],
      variants: 4,
      tilePx: 16,
      seed: 'nemesis-demo',
    });
    for (const tile of set.tiles) {
      write(`terrain/${tile.material}_${tile.variant}.png`, encodePng(tile.image));
    }
    const transitions = [];
    for (const material of set.materials) {
      if (material === 'grass') continue;
      const file = `terrain/transition_grass_to_${material}_north.png`;
      write(
        file,
        encodePng(
          generateTransition({
            from: 'grass',
            to: material,
            mask: 1,
            tilePx: 16,
            seed: 'nemesis-demo',
          }),
        ),
      );
      transitions.push({ from: 'grass', to: material, mask: 1, file });
    }
    write(
      'terrain/terrain-set.json',
      `${JSON.stringify({ ...set, tiles: set.tiles.map((tile) => ({ material: tile.material, variant: tile.variant })), transitions }, null, 2)}\n`,
    );
  }

  if (kind === 'all' || kind === 'vegetation') {
    for (const vegetationKind of [
      'tree',
      'palm',
      'bush',
      'flowers',
      'grass',
      'crop',
      'ornamental',
    ]) {
      for (let variant = 0; variant < 3; variant += 1) {
        const sprite = generateVegetation({ kind: vegetationKind, variant, seed: 'nemesis-demo' });
        write(`vegetation/${vegetationKind}_${variant}.png`, encodePng(sprite.image));
      }
    }
    write(
      'vegetation/index.json',
      `${JSON.stringify(
        {
          format: 'nemesis.vegetation-set/1',
          anchorRule: 'bottom-center',
          footprint: [1, 1],
          kinds: ['tree', 'palm', 'bush', 'flowers', 'grass', 'crop', 'ornamental'],
          variants: 3,
        },
        null,
        2,
      )}\n`,
    );
  }

  if (kind === 'all' || kind === 'building') {
    const results = BUILDING_SHOWCASE.map((config, index) => {
      const building = buildBuilding(config, { seed: 'nemesis-demo' });
      if (building.ok)
        write(
          `building/building_${index}_${config.class.toLowerCase()}.png`,
          encodePng(building.image),
        );
      return {
        config,
        ok: building.ok,
        parts: building.parts,
        tiles: building.tiles,
        anchor: building.anchor,
        findings: building.findings,
      };
    });
    write(
      'building/index.json',
      `${JSON.stringify({ format: 'nemesis.building-set/1', results }, null, 2)}\n`,
    );
  }

  if (kind === 'all' || kind === 'city') {
    for (const seed of ['habana-centro', 'santiago-casco']) {
      const plan = planCity({ seed, columns: 5, rows: 4 });
      const findings = validateCityPlan(plan);
      write(`city/${seed}.json`, `${canonicalJson(plan)}\n`);
      write(`city/${seed}.preview.png`, encodePng(renderCityPreview(plan, { cellPx: 4 })));
      write(`city/${seed}.findings.json`, `${JSON.stringify({ seed, findings }, null, 2)}\n`);
    }
  }

  if (kind === 'all' || kind === 'regions') {
    const viewport = { width: 960, height: 640 };
    const bytesPerCell = textureBytes(512, 512);
    const first = planRegions({
      camera: { x: 0, y: 0 },
      viewport,
      cellPx: 512,
      ring: 1,
      maxLoadsPerTick: 4,
    });
    const second = planRegions({
      camera: { x: 6400, y: 3200 },
      viewport,
      cellPx: 512,
      ring: 1,
      loaded: first.keep,
      maxLoadsPerTick: 4,
    });
    write(
      'regions/sample-plan.json',
      `${JSON.stringify(
        {
          note: 'Plan de ejemplo para una ciudad de 128x128 tiles con celdas de 512 px.',
          bytesPerCell,
          first: {
            ...first,
            budget: withinBudget(first, { bytesPerCell, budgetBytes: 64 * 1024 * 1024 }),
          },
          second: {
            ...second,
            budget: withinBudget(second, { bytesPerCell, budgetBytes: 64 * 1024 * 1024 }),
          },
        },
        null,
        2,
      )}\n`,
    );
  }

  if (kind === 'all' || kind === 'showcase') {
    const dayNight = JSON.parse(
      readFileSync(join(REPO_ROOT, 'apps/web/src/game/assets/data/day-night.json'), 'utf8'),
    );
    const night = dayNight.samples.find((sample) => sample.phase === 'night');
    const showcase = buildShowcase({
      seed: 'nemesis-demo',
      ambient: night ? { color: night.ambient.color, alpha: night.ambient.alpha } : null,
    });
    write('showcase/day.png', encodePng(showcase.image));
    if (showcase.nightImage) write('showcase/night.png', encodePng(showcase.nightImage));
    write(
      'showcase/placements.json',
      `${JSON.stringify(
        {
          format: showcase.format,
          note: 'Composición de prueba con placeholders; no es arte aprobado.',
          size: showcase.size,
          tilePx: showcase.tilePx,
          placements: showcase.placements,
        },
        null,
        2,
      )}\n`,
    );
  }

  console.log(`Generados ${written.length} archivos en ${outDir}`);
}

function commandValidateDelivery(directory) {
  const target = resolve(directory);
  const result = ingestBatch({
    incomingDir: target,
    repositoryRoot: REPO_ROOT,
    write: false,
  });
  for (const entry of result.report.results) {
    console.log(`${entry.status.toUpperCase()} ${entry.assetId ?? entry.manifestPath}`);
    for (const finding of entry.findings) {
      console.log(`  ${finding.severity.toUpperCase()} ${finding.code}: ${finding.message}`);
    }
  }
  if (result.report.summary.rejected > 0 || result.report.summary.needsRevision > 0) {
    process.exitCode = 1;
  }
}

const command = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'check';
switch (command) {
  case 'check':
    commandCheck({ write: flag('write') });
    break;
  case 'sync':
    commandSync();
    break;
  case 'ingest':
    commandIngest();
    break;
  case 'generate':
    commandGenerate();
    break;
  case 'validate-delivery':
    commandValidateDelivery(process.argv[3] ?? INCOMING_DIR);
    break;
  default:
    console.error(`comando desconocido: ${command}`);
    console.error('usa: check | sync | ingest | generate | validate-delivery');
    process.exitCode = 1;
}
