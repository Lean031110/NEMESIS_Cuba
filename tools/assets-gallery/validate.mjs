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
import { basename, dirname, extname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { validateAssetRegistry, blockingAssetFindings } from '../world-content/src/assets.mjs';
import {
  OWNER_APPROVALS_FILE,
  readOwnerApprovals,
  resolveOwnerVisualReview,
  sameReview,
  validateOwnerApprovalsShape,
} from './owner-approvals.mjs';
import {
  OWNER_RIGHTS_EVIDENCE_SCHEMA,
  OWNER_RIGHTS_FILE,
  OWNER_RIGHTS_STATUS,
  readOwnerRightsAuthorizations,
  resolveOwnerRightsAuthorization,
  validateOwnerRightsAuthorizationsShape,
} from './owner-rights-authorizations.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
export const defaultRoot = resolve(scriptDir, '../..');

export const INTEGRATION_STATUSES = Object.freeze([
  'integrated',
  'partially-integrated',
  'prepared',
  'not-integrated',
]);
const ASSET_STATUSES = Object.freeze(['draft', 'review', 'approved', 'rejected']);

function listGeneratedAssetFiles(directory) {
  if (!existsSync(directory)) return [];
  const files = [];
  for (const entry of readdirSync(directory)) {
    const full = resolve(directory, entry);
    const info = statSync(full);
    if (info.isDirectory()) files.push(...listGeneratedAssetFiles(full));
    else if (/\.(png|svg|json)$/i.test(entry)) files.push(full);
  }
  return files;
}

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

/** Hash del contenido RGBA de una celda (detecta máscaras duplicadas). */
function cellContentHash(png, originX, originY, width, height) {
  const hashValue = createHash('sha256');
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = pixelAt(png, originX + x, originY + y);
      hashValue.update(Buffer.from(pixel));
    }
  }
  return hashValue.digest('hex');
}

/** Valida un punto (ancla, pivote) dentro de la celda. */
function checkPointWithinCell(point, cell, label, errors) {
  if (point === undefined) return;
  if (
    point === null ||
    typeof point !== 'object' ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    point.x < 0 ||
    point.x > cell.width ||
    point.y < 0 ||
    point.y > cell.height
  ) {
    errors.push(
      `${label} fuera de la celda ${cell.width}×${cell.height}: ${JSON.stringify(point)}`,
    );
  }
}

function checkFootprintWithinCell(footprint, cell, label, errors) {
  if (footprint === undefined) return;
  if (
    footprint === null ||
    typeof footprint !== 'object' ||
    !Number.isFinite(footprint.width) ||
    !Number.isFinite(footprint.height) ||
    footprint.width <= 0 ||
    footprint.height <= 0 ||
    footprint.width > cell.width ||
    footprint.height > cell.height
  ) {
    errors.push(`${label} inválida para la celda ${cell.width}×${cell.height}`);
  }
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
  checkPointWithinCell(metadata.anchor, cell, 'anchor', errors);
  checkPointWithinCell(metadata.pivot, cell, 'pivot', errors);
  if (metadata.footBaselinePx !== undefined) {
    if (
      !Number.isInteger(metadata.footBaselinePx) ||
      metadata.footBaselinePx < 0 ||
      metadata.footBaselinePx > cell.height
    ) {
      errors.push(`footBaselinePx fuera de rango: ${String(metadata.footBaselinePx)}`);
    }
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
      if (frame.frame !== undefined) {
        if (!Number.isInteger(frame.frame)) {
          errors.push(`frame con índice no entero: ${String(frame.id)}`);
        } else if (frame.frame < 0 || frame.frame >= grid.columns * grid.rows) {
          errors.push(`frame fuera de rango: ${frame.id}`);
        }
      }
      if (frame.row !== undefined) {
        if (!Number.isInteger(frame.row) || frame.row < 0 || frame.row >= grid.rows) {
          errors.push(`frame ${frame.id}: fila fuera de rango (${String(frame.row)})`);
        }
      }
      if (frame.column !== undefined) {
        if (!Number.isInteger(frame.column) || frame.column < 0 || frame.column >= grid.columns) {
          errors.push(`frame ${frame.id}: columna fuera de rango (${String(frame.column)})`);
        }
      }
      if (
        Number.isInteger(frame.frame) &&
        Number.isInteger(frame.row) &&
        Number.isInteger(frame.column) &&
        frame.frame !== frame.row * grid.columns + frame.column
      ) {
        errors.push(`frame ${frame.id}: índice no coincide con fila/columna`);
      }
      if (frame.width !== undefined) {
        if (!Number.isInteger(frame.width) || frame.width <= 0 || frame.width > cell.width) {
          errors.push(`frame ${frame.id}: width fuera de la celda`);
        }
      }
      if (frame.height !== undefined) {
        if (!Number.isInteger(frame.height) || frame.height <= 0 || frame.height > cell.height) {
          errors.push(`frame ${frame.id}: height fuera de la celda`);
        }
      }
      checkPointWithinCell(frame.anchor, cell, `frame ${frame.id}: anchor`, errors);
      checkFootprintWithinCell(frame.footprint, cell, `frame ${frame.id}: footprint`, errors);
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
    if (metadata.maskBits !== undefined) {
      const bits = metadata.maskBits;
      if (
        bits === null ||
        typeof bits !== 'object' ||
        bits.north !== 1 ||
        bits.east !== 2 ||
        bits.south !== 4 ||
        bits.west !== 8
      ) {
        errors.push('maskBits debe declarar north=1, east=2, south=4, west=8');
      }
    }
    for (const family of metadata.families) {
      if (familyIds.has(family.id)) errors.push(`familia duplicada: ${family.id}`);
      familyIds.add(family.id);
      if (!Number.isInteger(family.row) || family.row < 0 || family.row >= grid.rows) {
        errors.push(`familia ${family.id}: fila fuera de rango (${String(family.row)})`);
        continue;
      }
      if (!Array.isArray(family.centerColumns) || family.centerColumns.length !== 4) {
        errors.push(`familia ${family.id}: se esperan 4 variantes centrales`);
        continue;
      }
      const centerSet = new Set();
      for (const column of family.centerColumns) {
        if (!Number.isInteger(column) || column < 0 || column >= grid.columns) {
          errors.push(`familia ${family.id}: centro fuera de rango (${String(column)})`);
          continue;
        }
        if (centerSet.has(column)) {
          errors.push(`familia ${family.id}: centro duplicado (${column})`);
        }
        centerSet.add(column);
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
      if (masks === null || typeof masks !== 'object' || Array.isArray(masks)) {
        errors.push(`familia ${family.id}: faltan 16 máscaras de transición`);
        continue;
      }
      const expectedKeys = Array.from({ length: 16 }, (_, mask) => String(mask));
      if (
        Object.keys(masks).length !== 16 ||
        expectedKeys.some((key) => !Object.hasOwn(masks, key))
      ) {
        errors.push(
          `familia ${family.id}: maskColumns debe contener exactamente las máscaras 0-15`,
        );
      }
      const columnsSeen = new Map();
      const contentSeen = new Map();
      for (let mask = 0; mask < 16; mask += 1) {
        const column = masks[String(mask)];
        if (column === undefined) continue;
        if (!Number.isInteger(column) || column < 4 || column > 19 || column >= grid.columns) {
          errors.push(
            `familia ${family.id}: máscara ${mask} con columna fuera de rango (${String(column)}); debe estar entre 4 y 19 dentro del atlas`,
          );
          continue;
        }
        if (columnsSeen.has(column)) {
          errors.push(
            `familia ${family.id}: columna ${column} repetida en máscaras ${columnsSeen.get(column)} y ${mask}`,
          );
        } else {
          columnsSeen.set(column, mask);
        }
        if (centerSet.has(column)) {
          errors.push(
            `familia ${family.id}: máscara ${mask} ocupa una columna central (${column})`,
          );
        }
        if (grid.columns < 20 || grid.rows < metadata.families.length) {
          errors.push(
            `familia ${family.id}: el atlas no reserva las columnas 0-19 para centros y máscaras`,
          );
        }
        const originX = column * cell.width;
        const originY = family.row * cell.height;
        const north = (mask & 1) !== 0;
        const east = (mask & 2) !== 0;
        const south = (mask & 4) !== 0;
        const west = (mask & 8) !== 0;
        const edgeMismatch = (x, y, expectedOpaque, side) => {
          const alpha = pixelAt(png, originX + x, originY + y)[3];
          if (expectedOpaque && alpha !== 255) {
            errors.push(`familia ${family.id}: máscara ${mask} debe conservar el borde ${side}`);
          } else if (!expectedOpaque && alpha !== 0) {
            errors.push(`familia ${family.id}: máscara ${mask} debe recortar el borde ${side}`);
          }
        };
        for (let x = 6; x <= 10; x += 1) {
          edgeMismatch(x, 0, north, 'norte');
          edgeMismatch(x, cell.height - 1, south, 'sur');
        }
        for (let y = 6; y <= 10; y += 1) {
          edgeMismatch(0, y, west, 'oeste');
          edgeMismatch(cell.width - 1, y, east, 'este');
        }
        for (const [cornerX, cornerY, expectedOpaque, cornerLabel] of [
          [0, 0, north && west, 'esquina noroeste'],
          [cell.width - 1, 0, north && east, 'esquina noreste'],
          [0, cell.height - 1, south && west, 'esquina suroeste'],
          [cell.width - 1, cell.height - 1, south && east, 'esquina sureste'],
        ]) {
          const alpha = pixelAt(png, originX + cornerX, originY + cornerY)[3];
          if (expectedOpaque && alpha !== 255) {
            errors.push(`familia ${family.id}: máscara ${mask} debe conservar la ${cornerLabel}`);
          } else if (!expectedOpaque && alpha !== 0) {
            errors.push(`familia ${family.id}: máscara ${mask} debe recortar la ${cornerLabel}`);
          }
        }
        if (
          pixelAt(
            png,
            originX + Math.floor(cell.width / 2),
            originY + Math.floor(cell.height / 2),
          )[3] === 0
        ) {
          errors.push(`familia ${family.id}: máscara ${mask} tiene el centro transparente`);
        }
        const contentHash = cellContentHash(png, originX, originY, cell.width, cell.height);
        if (contentSeen.has(contentHash)) {
          errors.push(
            `familia ${family.id}: máscara ${mask} idéntica en contenido a la máscara ${contentSeen.get(contentHash)}`,
          );
        } else {
          contentSeen.set(contentHash, mask);
        }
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
  if (manifest.policy?.technicalValidationIsNotLegalApproval !== true) {
    errors.push('policy debe declarar que la validación técnica no es aprobación legal');
  }
  const sourceFiles = [
    ...listSourceFiles(resolve(root, 'apps/web/src')),
    ...listSourceFiles(resolve(root, 'tools/assets-gallery')),
  ];
  const sourceText = new Map(sourceFiles.map((file) => [file, readFileSync(file, 'utf8')]));

  const ids = new Set();
  const paths = new Set();
  const hashes = new Map();
  const actualHashes = new Map();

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
    if (asset.redistributionAllowed !== undefined && asset.redistributionAllowed !== false) {
      errors.push(`Redistribución independiente no puede permitirse: ${asset.id}`);
    }
    if (asset.embeddedDistribution !== true) {
      errors.push(`El recurso debe autorizar distribución integrada: ${asset.id}`);
    }
    if (asset.standaloneRedistribution !== false) {
      errors.push(`El recurso debe prohibir redistribución independiente: ${asset.id}`);
    }
    if (!INTEGRATION_STATUSES.includes(asset.integrationStatus)) {
      errors.push(
        `Estado de integración desconocido: ${asset.id} (${String(asset.integrationStatus)})`,
      );
    }
    if (!ASSET_STATUSES.includes(asset.status)) {
      errors.push(`Estado de recurso desconocido: ${asset.id} (${String(asset.status)})`);
    }
    if (asset.distributionReady === true && asset.status !== 'approved') {
      errors.push(`distributionReady=true sin aprobación del titular: ${asset.id}`);
    }
    if (asset.path.endsWith('.png')) {
      if (typeof asset.provider !== 'string' || asset.provider.trim() === '') {
        errors.push(`Proveedor o método ausente: ${asset.id}`);
      }
      if (typeof asset.provenance !== 'string' || asset.provenance.trim() === '') {
        errors.push(`Procedencia ausente: ${asset.id}`);
      }
      if (asset.validationStatus !== 'validated') {
        errors.push(`Estado de validación incoherente: ${asset.id}`);
      }
    }

    const file = resolve(root, asset.path);
    if (!existsSync(file)) {
      errors.push(`Archivo ausente: ${asset.path}`);
      continue;
    }
    const bytes = readFileSync(file);
    const digest = hash(bytes);
    actualHashes.set(asset.id, digest);
    if (digest !== asset.sha256) errors.push(`SHA-256 no coincide: ${asset.path}`);
    if (hashes.has(digest)) errors.push(`Hash duplicado (${hashes.get(digest)} y ${asset.id})`);
    hashes.set(digest, asset.id);

    if (asset.status === 'approved') {
      if (asset.licenseStatus !== 'rights-cleared')
        errors.push(`Aprobación prematura (derechos): ${asset.id}`);
      if (asset.integrationStatus !== 'integrated')
        errors.push(`Aprobación prematura (integración): ${asset.id}`);
      if (asset.validationStatus !== 'validated')
        errors.push(`Aprobación prematura (validación): ${asset.id}`);
      if (typeof asset.reviewedBy !== 'string' || asset.reviewedBy.trim() === '')
        errors.push(`Aprobación sin revisor identificado: ${asset.id}`);
      if (typeof asset.reviewedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(asset.reviewedAt))
        errors.push(`Aprobación sin fecha de revisión válida: ${asset.id}`);
      if (
        asset.licenseEvidence === undefined ||
        asset.licenseEvidence === null ||
        (typeof asset.licenseEvidence === 'string' && asset.licenseEvidence.trim() === '')
      )
        errors.push(`Aprobación sin evidencia de derechos: ${asset.id}`);
      if (asset.distributionReady !== true)
        errors.push(`Aprobación sin distributionReady=true: ${asset.id}`);
      if (asset.embeddedDistribution !== true || asset.standaloneRedistribution !== false)
        errors.push(`Aprobación con alcance de distribución contradictorio: ${asset.id}`);
    }
    if (
      asset.licenseStatus === 'rights-cleared' &&
      (asset.licenseEvidence === undefined ||
        asset.licenseEvidence === null ||
        (typeof asset.licenseEvidence === 'string' && asset.licenseEvidence.trim() === ''))
    ) {
      errors.push(`Derechos declarados sin evidencia: ${asset.id}`);
    }

    const declaredRuntime =
      asset.integrationStatus === 'integrated' ||
      asset.integrationStatus === 'partially-integrated';
    const referencesAsset = (text) =>
      text.includes(asset.id) ||
      text.includes(basename(asset.path)) ||
      (asset.metadataPath ? text.includes(basename(asset.metadataPath)) : false);
    if (declaredRuntime) {
      const usages = Array.isArray(asset.sceneUsage) ? asset.sceneUsage : [];
      if (usages.length === 0) errors.push(`Integración sin escena declarada: ${asset.id}`);
      let mentioned = false;
      for (const usage of usages) {
        const usageFile = resolve(root, usage);
        if (!existsSync(usageFile)) {
          errors.push(`Uso declarado inexistente (${usage}) en ${asset.id}`);
          continue;
        }
        const text = sourceText.get(usageFile) ?? readFileSync(usageFile, 'utf8');
        if (referencesAsset(text)) mentioned = true;
      }
      if (!mentioned) {
        errors.push(
          `Recurso huérfano: ${asset.id} no se referencia en ningún consumidor declarado`,
        );
      }
      const checks = Array.isArray(asset.consumerChecks) ? asset.consumerChecks : [];
      if (checks.length === 0) {
        errors.push(`Integración sin pruebas de consumidor: ${asset.id}`);
      }
      for (const check of checks) {
        const checkFile = resolve(root, check);
        if (!existsSync(checkFile)) {
          errors.push(`Prueba de consumidor inexistente (${check}) en ${asset.id}`);
          continue;
        }
        if (!referencesAsset(readFileSync(checkFile, 'utf8'))) {
          errors.push(`La prueba de consumidor ${check} no referencia ${asset.id}`);
        }
      }
      if (
        asset.integrationStatus === 'partially-integrated' &&
        (typeof asset.integrationNotes !== 'string' || asset.integrationNotes.trim() === '')
      ) {
        errors.push(`Integración parcial sin notas de alcance: ${asset.id}`);
      }
    } else if (asset.integrationStatus === 'prepared') {
      if (typeof asset.integrationNotes !== 'string' || asset.integrationNotes.trim() === '') {
        errors.push(`Recurso preparado sin explicación de qué falta: ${asset.id}`);
      }
      if (Array.isArray(asset.sceneUsage) && asset.sceneUsage.length > 0) {
        errors.push(
          `Recurso preparado con consumidor declarado (debe ser partially-integrated o integrated): ${asset.id}`,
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
            metadata.license?.file !== 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md' ||
            metadata.license?.scope !== 'nemesis-cuba-game-only' ||
            metadata.license?.embeddedDistribution !== true ||
            metadata.license?.standaloneRedistribution !== false ||
            metadata.license?.commercialUse !== true ||
            metadata.license?.modification !== true
          ) {
            errors.push(
              `${asset.metadataPath}: licencia ausente o distinta de la licencia de assets`,
            );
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
        registered.license?.scope !== 'nemesis-cuba-game-only' ||
        registered.license?.commercialUse !== true ||
        registered.license?.modification !== true ||
        registered.license?.thirdPartyReuse !== false ||
        registered.license?.aiTraining !== false
      ) {
        errors.push(`Alcance de licencia incorrecto en el registro: ${asset.id}`);
      }
      if (registered.license?.redistribution !== undefined) {
        errors.push(`Campo obsoleto redistribution en la licencia del registro: ${asset.id}`);
      }
      if (registered.licenseStatus !== asset.licenseStatus) {
        errors.push(`Estado de licencia del registro no coincide: ${asset.id}`);
      }
      if ((registered.distributionReady ?? false) !== (asset.distributionReady ?? false)) {
        errors.push(`distributionReady del registro no coincide: ${asset.id}`);
      }
      if ((registered.reviewedBy ?? null) !== (asset.reviewedBy ?? null)) {
        errors.push(`Revisor del registro no coincide: ${asset.id}`);
      }
      if ((registered.reviewedAt ?? null) !== (asset.reviewedAt ?? null)) {
        errors.push(`Fecha de revisión del registro no coincide: ${asset.id}`);
      }
      if (
        JSON.stringify(registered.licenseEvidence ?? null) !==
        JSON.stringify(asset.licenseEvidence ?? null)
      ) {
        errors.push(`Evidencia de derechos del registro no coincide: ${asset.id}`);
      }
      if (registered.integrationStatus !== asset.integrationStatus) {
        errors.push(`Estado de integración del registro no coincide: ${asset.id}`);
      }
    }
  }

  // Archivos residuales u huérfanos en la carpeta de recursos generados.
  const referencedFiles = new Set();
  for (const asset of manifest.assets ?? []) {
    if (typeof asset.path === 'string') referencedFiles.add(resolve(root, asset.path));
    if (typeof asset.metadataPath === 'string') {
      referencedFiles.add(resolve(root, asset.metadataPath));
    }
  }
  for (const file of listGeneratedAssetFiles(resolve(root, 'assets/generated'))) {
    if (!referencedFiles.has(file)) {
      errors.push(`Archivo huérfano en assets/generated: ${relative(root, file)}`);
    }
  }

  // Aceptación visual del titular: registro canónico separado del estado
  // legal y técnico. Solo alimenta `ownerVisualReview`; nunca aprueba.
  const approvals = readOwnerApprovals(root);
  const manifestAssets = Array.isArray(manifest.assets) ? manifest.assets : [];
  const registryAssets = Array.isArray(registry.assets) ? registry.assets : [];
  if (approvals === null) {
    errors.push(`owner-approvals: falta el registro canónico ${OWNER_APPROVALS_FILE}`);
    for (const asset of manifestAssets) {
      if (asset.ownerVisualReview !== undefined && asset.ownerVisualReview !== null) {
        errors.push(`Aceptación visual sin registro canónico: ${asset.id}`);
      }
    }
  } else {
    for (const message of validateOwnerApprovalsShape(approvals)) errors.push(message);
    const approvedIds = new Map();
    for (const approval of approvals.approvals ?? []) {
      const id = approval?.assetId;
      if (typeof id !== 'string') continue;
      const asset = manifestAssets.find((item) => item.id === id);
      if (asset === undefined) {
        errors.push(`Aprobación visual de recurso no autorizado (no está en el manifiesto): ${id}`);
        continue;
      }
      if (
        String(asset.path ?? '').endsWith('.svg') ||
        asset.kind === 'code-drawn-placeholder' ||
        String(asset.format ?? '').toUpperCase() !== 'PNG'
      ) {
        errors.push(`Aprobación visual no permitida para SVG histórico o placeholder: ${id}`);
        continue;
      }
      const { review, reason } = resolveOwnerVisualReview(approvals, asset, root);
      if (reason !== null) errors.push(`Aceptación visual invalidada: ${reason}`);
      if (review === null) continue;
      approvedIds.set(id, review);
      if (!sameReview(asset.ownerVisualReview, review)) {
        errors.push(`ownerVisualReview no sincronizado en el manifiesto: ${id}`);
      }
      const entry = registryAssets.find((item) => item.assetId === id);
      if (entry === undefined) {
        errors.push(`Aprobación visual sin ficha en el registro canónico: ${id}`);
      } else if (!sameReview(entry.ownerVisualReview, review)) {
        errors.push(`ownerVisualReview no sincronizado en el registro canónico: ${id}`);
      }
    }
    for (const asset of manifestAssets) {
      if (
        asset.ownerVisualReview !== undefined &&
        asset.ownerVisualReview !== null &&
        !approvedIds.has(asset.id)
      ) {
        errors.push(`Recurso con ownerVisualReview sin aprobación válida: ${asset.id}`);
      }
    }
    for (const entry of registryAssets) {
      if (
        entry.ownerVisualReview !== undefined &&
        entry.ownerVisualReview !== null &&
        !approvedIds.has(entry.assetId)
      ) {
        errors.push(`Registro con ownerVisualReview sin aprobación válida: ${entry.assetId}`);
      }
    }
  }

  // Autorización expresa del titular: independiente de la aceptación visual y
  // del gate de distribución. Un recurso solo puede tener rights-cleared si
  // está integrado y su hash real coincide con la declaración.
  const rightsRecord = readOwnerRightsAuthorizations();
  const manifestRightsAssets = manifestAssets.filter(
    (asset) => asset.licenseEvidence?.schema === OWNER_RIGHTS_EVIDENCE_SCHEMA,
  );
  const rightsRecordDeclared = manifest.policy?.rightsAuthorizationRecord === OWNER_RIGHTS_FILE;
  if (rightsRecordDeclared || manifestRightsAssets.length > 0) {
    if (rightsRecord === null) {
      errors.push(`owner-rights: falta el registro canónico ${OWNER_RIGHTS_FILE}`);
    } else {
      for (const message of validateOwnerRightsAuthorizationsShape(rightsRecord)) {
        errors.push(message);
      }
      const metadataById = new Map();
      for (const asset of manifestAssets) {
        if (typeof asset.metadataPath !== 'string') continue;
        const metadataFile = resolve(root, asset.metadataPath);
        if (!existsSync(metadataFile)) continue;
        metadataById.set(asset.id, JSON.parse(readFileSync(metadataFile, 'utf8')));
      }
      const producerFile = resolve(root, 'tools/asset-production/produce.mjs');
      const producerSource = existsSync(producerFile)
        ? readFileSync(producerFile, 'utf8')
        : null;
      const lineageContext = {
        manifestAssets,
        registryAssets,
        actualHashes,
        metadataById,
        producerSource,
      };
      if (!rightsRecordDeclared) {
        errors.push('owner-rights: manifiesto sin rightsAuthorizationRecord canónico');
      }
      if (manifest.policy?.rightsAuthorizationId !== rightsRecord.authorizationId) {
        errors.push('owner-rights: rightsAuthorizationId no coincide con el registro canónico');
      }
      const authorizedIds = new Set();
      for (const authorization of rightsRecord.assets ?? []) {
        const id = authorization?.assetId;
        if (typeof id !== 'string') continue;
        authorizedIds.add(id);
        const asset = manifestAssets.find((item) => item.id === id);
        const entry = registryAssets.find((item) => item.assetId === id);
        if (asset === undefined) {
          errors.push(`owner-rights: recurso autorizado ausente del manifiesto: ${id}`);
          continue;
        }
        if (entry === undefined) {
          errors.push(`owner-rights: recurso autorizado ausente del registro: ${id}`);
          continue;
        }
        const resolved = resolveOwnerRightsAuthorization(
          rightsRecord,
          asset,
          entry,
          actualHashes.get(id),
          lineageContext,
        );
        if (resolved.reason !== null) {
          errors.push(`Autorización de derechos invalidada: ${resolved.reason}`);
        }
        const evidence = resolved.evidence;
        if (
          asset.licenseStatus !== OWNER_RIGHTS_STATUS ||
          entry.licenseStatus !== OWNER_RIGHTS_STATUS
        ) {
          errors.push(`owner-rights: ${id} no conserva licenseStatus=rights-cleared`);
        }
        if (
          asset.reviewedBy !== rightsRecord.holder?.githubLogin ||
          entry.reviewedBy !== rightsRecord.holder?.githubLogin
        ) {
          errors.push(`owner-rights: ${id} tiene titular/revisor incorrecto`);
        }
        if (
          asset.reviewedAt !== rightsRecord.authorizedAt ||
          entry.reviewedAt !== rightsRecord.authorizedAt
        ) {
          errors.push(`owner-rights: ${id} tiene fecha de autorización incorrecta`);
        }
        if (
          JSON.stringify(asset.licenseEvidence ?? null) !== JSON.stringify(evidence) ||
          JSON.stringify(entry.licenseEvidence ?? null) !== JSON.stringify(evidence)
        ) {
          errors.push(`owner-rights: ${id} tiene evidencia desincronizada o ausente`);
        }
        if (asset.integrationStatus !== 'integrated' || entry.integrationStatus !== 'integrated') {
          errors.push(`owner-rights: ${id} aprobado sin integración completa`);
        }
        if (asset.validationStatus !== 'validated' || entry.validationStatus !== 'validated') {
          errors.push(`owner-rights: ${id} aprobado sin validación técnica`);
        }
        if (asset.status === 'approved') {
          if (
            entry.status !== 'approved' ||
            asset.distributionReady !== true ||
            entry.distributionReady !== true
          ) {
            errors.push(
              `owner-rights: ${id} aprobado sin distribución lista en manifiesto y registro`,
            );
          }
        } else if (
          asset.status !== 'draft' ||
          entry.status !== 'draft' ||
          asset.distributionReady !== false ||
          entry.distributionReady !== false
        ) {
          errors.push(`owner-rights: ${id} no separa derechos de distribución`);
        }
      }
      for (const asset of manifestAssets) {
        if (asset.licenseStatus === OWNER_RIGHTS_STATUS && !authorizedIds.has(asset.id)) {
          errors.push(`owner-rights: ${asset.id} tiene rights-cleared sin grant registrado`);
        }
        if (asset.status === 'approved') {
          if (
            asset.integrationStatus !== 'integrated' ||
            asset.validationStatus !== 'validated' ||
            asset.licenseStatus !== OWNER_RIGHTS_STATUS ||
            asset.distributionReady !== true ||
            !asset.licenseEvidence
          ) {
            errors.push(
              `owner-rights: ${asset.id} aprobado sin integración, validación, derechos y evidencia`,
            );
          }
        }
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
