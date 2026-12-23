#!/usr/bin/env node
/**
 * Validador técnico del catálogo de assets.
 *
 * Comprueba archivos reales (SVG/PNG), SHA-256, dimensiones, canal alfa,
 * cuadrícula, frames, animaciones, repetición sin costuras 3×3, metadatos de
 * atlas, paridad con el registro canónico, licencias/draft y recursos
 * integrados huérfanos. La validación técnica no equivale a aprobación legal
 * ni artística.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { validateAssetRegistry, blockingAssetFindings } from '../world-content/src/assets.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
export const defaultRoot = resolve(scriptDir, '../..');

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function listSourceFiles(directory) {
  if (!existsSync(directory)) return [];
  const files = [];
  for (const entry of readdirSync(directory)) {
    const full = resolve(directory, entry);
    const info = statSync(full);
    if (info.isDirectory()) files.push(...listSourceFiles(full));
    else if (/\.(ts|tsx|js|mjs|json|css|md)$/.test(entry)) files.push(full);
  }
  return files;
}

/** Diferencia media absoluta de color entre dos píxeles RGBA. */
function pixelDelta(a, b) {
  return (
    (Math.abs(a[0] - b[0]) +
      Math.abs(a[1] - b[1]) +
      Math.abs(a[2] - b[2]) +
      Math.abs(a[3] - b[3])) /
    4
  );
}

function pixelAt(png, x, y) {
  const index = (png.width * y + x) * 4;
  return [png.data[index], png.data[index + 1], png.data[index + 2], png.data[index + 3]];
}

/**
 * Mide la continuidad de una celda al repetirla. Compara el salto en las
 * uniones (borde derecho→izquierdo y abajo→arriba) con el salto interno medio.
 * Una celda con costura tiene un salto de unión muy superior al interno.
 */
export function tileSeamMetrics(png, column, row, cellWidth, cellHeight) {
  const originX = column * cellWidth;
  const originY = row * cellHeight;
  let seam = 0;
  let seamSamples = 0;
  for (let y = 0; y < cellHeight; y += 1) {
    seam += pixelDelta(
      pixelAt(png, originX + cellWidth - 1, originY + y),
      pixelAt(png, originX, originY + y),
    );
    seamSamples += 1;
  }
  for (let x = 0; x < cellWidth; x += 1) {
    seam += pixelDelta(
      pixelAt(png, originX + x, originY + cellHeight - 1),
      pixelAt(png, originX + x, originY),
    );
    seamSamples += 1;
  }
  let internal = 0;
  let internalSamples = 0;
  for (let y = 0; y < cellHeight; y += 1) {
    for (let x = 0; x + 1 < cellWidth; x += 16) {
      internal += pixelDelta(
        pixelAt(png, originX + x, originY + y),
        pixelAt(png, originX + x + 1, originY + y),
      );
      internalSamples += 1;
    }
  }
  for (let x = 0; x < cellWidth; x += 16) {
    for (let y = 0; y + 1 < cellHeight; y += 16) {
      internal += pixelDelta(
        pixelAt(png, originX + x, originY + y),
        pixelAt(png, originX + x, originY + y + 1),
      );
      internalSamples += 1;
    }
  }
  return {
    seam: seam / Math.max(1, seamSamples),
    internal: internal / Math.max(1, internalSamples),
  };
}

/** Repite una celda en una rejilla 3×3 y devuelve el lienzo resultante. */
export function repeatTile3x3(png, column, row, cellWidth, cellHeight) {
  const composed = new PNG({ width: cellWidth * 3, height: cellHeight * 3 });
  for (let ty = 0; ty < 3; ty += 1) {
    for (let tx = 0; tx < 3; tx += 1) {
      for (let y = 0; y < cellHeight; y += 1) {
        for (let x = 0; x < cellWidth; x += 1) {
          const source = pixelAt(png, column * cellWidth + x, row * cellHeight + y);
          const targetIndex = ((ty * cellHeight + y) * composed.width + (tx * cellWidth + x)) * 4;
          composed.data[targetIndex] = source[0];
          composed.data[targetIndex + 1] = source[1];
          composed.data[targetIndex + 2] = source[2];
          composed.data[targetIndex + 3] = source[3];
        }
      }
    }
  }
  return composed;
}

/** Mide el salto real entre celdas vecinas de una rejilla 3×3 repetida. */
export function repetitionSeamMetrics(composed, cellWidth, cellHeight) {
  let seam = 0;
  let seamSamples = 0;
  for (let y = 0; y < composed.height; y += 1) {
    for (const boundary of [cellWidth, cellWidth * 2]) {
      seam += pixelDelta(pixelAt(composed, boundary - 1, y), pixelAt(composed, boundary, y));
      seamSamples += 1;
    }
  }
  for (let x = 0; x < composed.width; x += 1) {
    for (const boundary of [cellHeight, cellHeight * 2]) {
      seam += pixelDelta(pixelAt(composed, x, boundary - 1), pixelAt(composed, x, boundary));
      seamSamples += 1;
    }
  }
  let internal = 0;
  let internalSamples = 0;
  for (let y = 0; y < composed.height; y += 8) {
    for (let x = 0; x + 1 < composed.width; x += 8) {
      if (x + 1 === cellWidth || x + 1 === cellWidth * 2) continue;
      internal += pixelDelta(pixelAt(composed, x, y), pixelAt(composed, x + 1, y));
      internalSamples += 1;
    }
  }
  return {
    seam: seam / Math.max(1, seamSamples),
    internal: internal / Math.max(1, internalSamples),
  };
}

/** Valida metadatos de atlas/animación contra el PNG real. */
export function validateAtlasMetadata(metadata, png) {
  const errors = [];
  if (
    metadata.schema !== 'nemesis.asset-atlas/1' &&
    metadata.schema !== 'nemesis.terrain-tileset/1' &&
    metadata.schema !== 'nemesis.character-atlas/1'
  ) {
    errors.push(`esquema de atlas desconocido: ${String(metadata.schema)}`);
  }
  const cell = metadata.cell;
  const grid = metadata.grid;
  if (
    !cell ||
    !grid ||
    !(cell.width > 0) ||
    !(cell.height > 0) ||
    !(grid.columns > 0) ||
    !(grid.rows > 0)
  ) {
    return [...errors, 'celda o cuadrícula inválida'];
  }
  if (cell.width * grid.columns !== png.width || cell.height * grid.rows !== png.height) {
    errors.push(
      `dimensiones de atlas incoherentes: ${png.width}x${png.height} vs ${grid.columns}×${grid.rows} de ${cell.width}×${cell.height}`,
    );
  }
  const frames = metadata.frames;
  if (!Array.isArray(frames) || frames.length === 0) {
    errors.push('atlas sin frames');
  } else {
    const ids = new Set();
    for (const frame of frames) {
      if (typeof frame.id !== 'string' || frame.id === '') {
        errors.push('frame sin id');
      } else if (ids.has(frame.id)) {
        errors.push(`frame duplicado: ${frame.id}`);
      } else {
        ids.add(frame.id);
      }
      if (
        Number.isInteger(frame.frame) &&
        (frame.frame < 0 || frame.frame >= grid.columns * grid.rows)
      ) {
        errors.push(`frame fuera de rango: ${frame.id}`);
      }
    }
  }
  if (metadata.layout !== undefined && metadata.layout.includes('máscaras')) {
    const columns = grid.columns * cell.width;
    const rows = grid.rows * cell.height;
    if (columns !== png.width || rows !== png.height)
      errors.push('tileset con dimensiones incoherentes');
  }
  if (Array.isArray(metadata.families)) {
    const familyIds = new Set();
    for (const family of metadata.families) {
      if (familyIds.has(family.id)) errors.push(`familia duplicada: ${family.id}`);
      familyIds.add(family.id);
      if (!Array.isArray(family.centerColumns) || family.centerColumns.length < 4) {
        errors.push(`familia ${family.id}: se esperan 4 variantes centrales`);
        continue;
      }
      for (const column of family.centerColumns) {
        if (column < 0 || column >= grid.columns) {
          errors.push(`familia ${family.id}: centro fuera de rango`);
          continue;
        }
        if (family.seamless === false) continue;
        const metrics = tileSeamMetrics(png, column, family.row, cell.width, cell.height);
        if (metrics.seam > metrics.internal * 2.2 + 8) {
          errors.push(
            `costura en ${family.id} centro ${column}: unión ${metrics.seam.toFixed(1)} vs interno ${metrics.internal.toFixed(1)}`,
          );
        }
        const composed = repeatTile3x3(png, column, family.row, cell.width, cell.height);
        const repeatMetrics = repetitionSeamMetrics(composed, cell.width, cell.height);
        if (composed.width !== cell.width * 3 || repeatMetrics.seam > metrics.internal * 2.2 + 8) {
          errors.push(`repetición 3×3 con costura en ${family.id}`);
        }
      }
      const masks = family.maskColumns;
      if (!masks || Object.keys(masks).length !== 16) {
        errors.push(`familia ${family.id}: faltan 16 máscaras de transición`);
      }
    }
  }
  if (Array.isArray(metadata.animations)) {
    const animationNames = new Set();
    const frameCount = grid.columns * grid.rows;
    for (const animation of metadata.animations) {
      if (typeof animation.name !== 'string' || animation.name === '') {
        errors.push('animación sin nombre');
        continue;
      }
      if (animationNames.has(animation.name)) errors.push(`animación duplicada: ${animation.name}`);
      animationNames.add(animation.name);
      if (!Array.isArray(animation.frames) || animation.frames.length === 0) {
        errors.push(`animación ${animation.name} sin frames`);
        continue;
      }
      for (const frame of animation.frames) {
        if (!Number.isInteger(frame) || frame < 0 || frame >= frameCount) {
          errors.push(`animación ${animation.name}: frame inválido ${String(frame)}`);
        }
      }
      if (!(animation.fps > 0)) errors.push(`animación ${animation.name}: fps inválido`);
      if (typeof animation.loop !== 'boolean')
        errors.push(`animación ${animation.name}: loop debe ser booleano`);
    }
  }
  if (metadata.schema === 'nemesis.character-atlas/1') {
    for (const key of ['pivot', 'anchor', 'footBaselinePx', 'frameLayout', 'animations']) {
      if (metadata[key] === undefined) errors.push(`atlas de personaje sin ${key}`);
    }
    const frameLayout = metadata.frameLayout ?? {};
    for (const [name, columns] of Object.entries(frameLayout)) {
      if (!Array.isArray(columns)) continue;
      for (const column of columns) {
        if (!Number.isInteger(column) || column < 0 || column >= grid.columns) {
          errors.push(`frameLayout ${name}: columna inválida ${String(column)}`);
        }
      }
    }
    const declared = new Set((metadata.animations ?? []).map((animation) => animation.name));
    for (const name of declared) {
      if (!(name in frameLayout)) errors.push(`animación ${name} no está en frameLayout`);
    }
  }
  return errors;
}

/** Valida un PNG real: decodificación, dimensiones, alfa y contenido. */
export function validatePngAsset(asset, bytes) {
  const errors = [];
  let png;
  try {
    png = PNG.sync.read(bytes);
  } catch (error) {
    return [`PNG no decodificable: ${String(error)}`];
  }
  if (asset.width !== png.width || asset.height !== png.height) {
    errors.push(
      `dimensiones declaradas ${asset.width}×${asset.height} != reales ${png.width}×${png.height}`,
    );
  }
  let transparent = 0;
  let opaque = 0;
  let visible = 0;
  for (let index = 0; index < png.data.length; index += 4) {
    const alpha = png.data[index + 3];
    if (alpha === 0) transparent += 1;
    else {
      visible += 1;
      if (alpha === 255) opaque += 1;
    }
  }
  if (visible === 0) errors.push('PNG completamente transparente');
  if (transparent === 0) errors.push('PNG sin transparencia: el canal alfa no separa el fondo');
  if (opaque === 0) errors.push('PNG sin píxeles opacos');
  if (asset.metadataPath) {
    const metadataFile = asset.metadataPath;
    if (!metadataFile.endsWith('.json')) errors.push('metadataPath no apunta a JSON');
  }
  return errors;
}

/**
 * Valida todo el catálogo del repositorio. Devuelve { errors, assets, warnings }.
 * @param {string} root
 */
export function validateRepository(root = defaultRoot) {
  const errors = [];
  const warnings = [];
  const manifestPath = resolve(root, 'tools/assets-gallery/manifest.json');
  const registryPath = resolve(root, 'tools/world-content/content/assets/registry.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const registry = JSON.parse(readFileSync(registryPath, 'utf8'));

  if (manifest.policy?.licenseId !== 'LicenseRef-Nemesis-Cuba-Assets-1.0') {
    errors.push('policy.licenseId debe ser LicenseRef-Nemesis-Cuba-Assets-1.0');
  }
  if (manifest.policy?.licenseFile !== 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md') {
    errors.push('policy.licenseFile debe apuntar a la licencia canónica de assets');
  }
  if (manifest.policy?.distributionMode !== 'embedded-in-official-game-only') {
    errors.push('policy.distributionMode debe limitar la distribución al juego oficial');
  }
  if (manifest.policy?.standaloneRedistributionAllowed !== false) {
    errors.push('policy no puede permitir redistribución independiente');
  }
  if (manifest.policy?.distributionReady !== false) {
    errors.push('policy.distributionReady debe permanecer false hasta el gate de derechos');
  }
  const sourceFiles = [
    ...listSourceFiles(resolve(root, 'apps/web/src')),
    ...listSourceFiles(resolve(root, 'tools/assets-gallery')),
  ];
  const sourceText = new Map(sourceFiles.map((file) => [file, readFileSync(file, 'utf8')]));

  const ids = new Set();
  const paths = new Set();
  const hashes = new Map();

  for (const asset of manifest.assets ?? []) {
    if (ids.has(asset.id)) errors.push(`ID duplicado en galería: ${asset.id}`);
    ids.add(asset.id);

    if (paths.has(asset.path)) errors.push(`Archivo duplicado en galería: ${asset.path}`);
    paths.add(asset.path);

    if (asset.licenseId !== 'LicenseRef-Nemesis-Cuba-Assets-1.0') {
      errors.push(`Licencia incorrecta o ausente en el manifiesto: ${asset.id}`);
    }
    if (asset.licenseFile !== 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md') {
      errors.push(`Archivo de licencia incorrecto o ausente: ${asset.id}`);
    }
    if (asset.redistributionAllowed !== false) {
      errors.push(`Redistribución independiente no puede permitirse: ${asset.id}`);
    }

    const file = resolve(root, asset.path);
    if (!existsSync(file)) {
      errors.push(`Archivo ausente: ${asset.path}`);
      continue;
    }
    const bytes = readFileSync(file);
    const digest = hash(bytes);
    if (digest !== asset.sha256) errors.push(`SHA-256 no coincide: ${asset.path}`);
    if (hashes.has(digest)) errors.push(`Hash duplicado (${hashes.get(digest)} y ${asset.id})`);
    hashes.set(digest, asset.id);

    if (asset.status === 'approved') {
      if (asset.licenseStatus !== 'redistribution-cleared')
        errors.push(`Aprobación prematura (derechos): ${asset.id}`);
      if (asset.integrationStatus !== 'integrated')
        errors.push(`Aprobación prematura (integración): ${asset.id}`);
      if (asset.validationStatus !== 'validated')
        errors.push(`Aprobación prematura (validación): ${asset.id}`);
      if (asset.reviewedBy === undefined || asset.reviewedBy === null)
        errors.push(`Aprobación sin revisión: ${asset.id}`);
    }
    if (asset.licenseStatus === 'redistribution-cleared' && asset.licenseEvidence === undefined) {
      errors.push(`Derechos declarados sin evidencia: ${asset.id}`);
    }

    if (asset.integrationStatus === 'integrated') {
      const usages = Array.isArray(asset.sceneUsage) ? asset.sceneUsage : [];
      if (usages.length === 0) errors.push(`Integrado sin escena declarada: ${asset.id}`);
      let mentioned = false;
      for (const usage of usages) {
        const usageFile = resolve(root, usage);
        if (!existsSync(usageFile)) {
          errors.push(`Uso declarado inexistente (${usage}) en ${asset.id}`);
          continue;
        }
        const text = sourceText.get(usageFile) ?? readFileSync(usageFile, 'utf8');
        if (
          text.includes(asset.id) ||
          text.includes(basename(asset.path)) ||
          text.includes(asset.metadataPath ? basename(asset.metadataPath) : '')
        ) {
          mentioned = true;
        }
      }
      if (!mentioned) {
        errors.push(
          `Recurso huérfano: ${asset.id} no se referencia en ningún consumidor declarado`,
        );
      }
    }

    const extension = extname(asset.path).toLowerCase();
    if (extension === '.svg') {
      const svg = bytes.toString('utf8');
      if (!svg.includes('<svg') || !svg.includes('viewBox=')) {
        errors.push(`SVG inválido: ${asset.path}`);
      }
    } else if (extension === '.png') {
      const pngErrors = validatePngAsset(asset, bytes);
      for (const message of pngErrors) errors.push(`${asset.path}: ${message}`);
      if (asset.metadataPath) {
        const metadataFile = resolve(root, asset.metadataPath);
        if (!existsSync(metadataFile)) {
          errors.push(`Metadatos ausentes: ${asset.metadataPath}`);
        } else {
          const metadata = JSON.parse(readFileSync(metadataFile, 'utf8'));
          if (metadata.image !== basename(asset.path)) {
            errors.push(`${asset.metadataPath}: image no coincide con el PNG`);
          }
          if (
            metadata.license?.id !== 'LicenseRef-Nemesis-Cuba-Assets-1.0' ||
            metadata.license?.version !== '1.0' ||
            metadata.license?.file !== 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md'
          ) {
            errors.push(`${asset.metadataPath}: licencia ausente o distinta de la licencia de assets`);
          }
          let png = null;
          try {
            png = PNG.sync.read(bytes);
          } catch {
            png = null;
          }
          if (png !== null) {
            for (const message of validateAtlasMetadata(metadata, png)) {
              errors.push(`${asset.metadataPath}: ${message}`);
            }
          }
        }
      } else if (!['ui', 'effects'].includes(asset.category)) {
        warnings.push(`PNG sin metadatos de atlas: ${asset.id}`);
      }
    } else {
      warnings.push(`Formato no inspeccionado: ${asset.path}`);
    }

    const registered = registry.assets.find((item) => item.assetId === asset.id);
    if (!registered) {
      errors.push(`Falta ficha en el registro canónico: ${asset.id}`);
    } else {
      if (registered.file !== asset.path) errors.push(`Ruta del registro no coincide: ${asset.id}`);
      if (registered.sha256 !== digest) errors.push(`Hash del registro no coincide: ${asset.id}`);
      if (registered.status !== asset.status)
        errors.push(`Estado del registro no coincide: ${asset.id}`);
      if (registered.license?.id !== asset.licenseId) {
        errors.push(`Licencia del registro no coincide: ${asset.id}`);
      }
      if (registered.license?.file !== asset.licenseFile) {
        errors.push(`Archivo de licencia del registro no coincide: ${asset.id}`);
      }
      if (
        registered.license?.embeddedDistribution !== true ||
        registered.license?.standaloneRedistribution !== false ||
        registered.license?.scope !== 'nemesis-cuba-game-only'
      ) {
        errors.push(`Alcance de licencia incorrecto en el registro: ${asset.id}`);
      }
      if (registered.status === 'approved' && registered.license?.redistribution !== true) {
        errors.push(`Registro aprobado sin redistribución: ${asset.id}`);
      }
    }
  }

  for (const finding of blockingAssetFindings(validateAssetRegistry(registry))) {
    errors.push(`Registro canónico: ${finding.code} — ${finding.message}`);
  }
  return { errors, warnings, assets: manifest.assets ?? [] };
}

function main() {
  const root = process.argv[2] ? resolve(process.argv[2]) : defaultRoot;
  const result = validateRepository(root);
  for (const warning of result.warnings) console.warn('WARN ' + warning);
  if (result.errors.length > 0) {
    console.error(result.errors.join('\n'));
    process.exitCode = 1;
  } else {
    const pngs = result.assets.filter((asset) => asset.path.endsWith('.png')).length;
    const svgs = result.assets.filter((asset) => asset.path.endsWith('.svg')).length;
    console.log(
      `ASSET GALLERY VALIDATION PASS — ${result.assets.length} assets (${pngs} PNG, ${svgs} SVG), hashes, atlas, animaciones, alpha, repetición 3×3, licencias y registro canónico válidos.`,
    );
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main();
}
