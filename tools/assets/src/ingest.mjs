/**
 * Importador por lotes de entregas artísticas.
 *
 * Flujo por entrega:
 * 1. validar el contrato (`contract.mjs`),
 * 2. inspeccionar la imagen real (`analyze.mjs`),
 * 3. comparar lo declarado con lo medido,
 * 4. detectar duplicados exactos y perceptuales,
 * 5. normalizar en un directorio separado (nunca sobre el original),
 * 6. emitir miniatura y hoja de contacto para revisión humana,
 * 7. proponer la entrada de licencia y la entrada de arte, SIN aprobarlas.
 *
 * Nada se integra automáticamente: el lote deja `staged-art-entries.json` y
 * `proposed-registry-entries.json` para que una persona los revise y los
 * fusione. Un recurso con licencia pendiente nunca pasa a `approved`.
 */
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { analyzePng, summarizeFindings } from './analyze.mjs';
import {
  compareDeclaredToActual,
  parseDelivery,
  suggestAnchor,
  suggestFootprint,
} from './contract.mjs';
import { planNormalization, remapAnchor } from './normalize.mjs';
import { cropImage, encodePng, hammingDistance, sha256 } from './png.mjs';
import { buildContactSheet, renderContactSheetHtml, thumbnailPng } from './normalize.mjs';
import { canonicalJson } from './canonical.mjs';

export const DUPLICATE_DISTANCE_TEST_ONLY = 4;

/** Manifiestos de entrega admitidos dentro de un lote. */
export function discoverDeliveries(incomingDir) {
  if (!existsSync(incomingDir)) return [];
  const found = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const full = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (
        entry.isFile() &&
        (entry.name === 'delivery.json' || entry.name.endsWith('.delivery.json'))
      ) {
        found.push({ directory, manifestPath: full });
      }
    }
  };
  walk(incomingDir);
  return found.sort((left, right) => left.manifestPath.localeCompare(right.manifestPath));
}

/** `nem.building.house_001` → `nem-building-house-001` (kebab-case canónico). */
export function slugAssetId(id) {
  return String(id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function resolveInside(baseDir, relativePath) {
  const target = resolve(baseDir, relativePath);
  const path = relative(resolve(baseDir), target);
  if (path.startsWith('..') || path === '' || resolve(baseDir, path) !== target) {
    throw new Error(`ruta fuera de la entrega: ${relativePath}`);
  }
  if (existsSync(target) && lstatSync(target).isSymbolicLink()) {
    throw new Error(`la entrega no puede usar enlaces simbólicos: ${relativePath}`);
  }
  return target;
}

function entryForDedupe(existing) {
  return (existing ?? []).map((entry) => ({
    assetId: entry.assetId,
    sha256: entry.sha256 ?? null,
    dHash: entry.dHash ?? null,
  }));
}

/**
 * Procesa un lote completo.
 *
 * @param {{
 *   incomingDir:string,
 *   repositoryRoot:string,
 *   existing?: Array<{assetId:string,sha256?:string,dHash?:string}>,
 *   write?: boolean,
 *   generatedAt?:string,
 *   duplicateDistance?:number
 * }} options
 */
export function ingestBatch(options) {
  const repositoryRoot = resolve(options.repositoryRoot);
  const incomingDir = resolve(options.incomingDir);
  const write = options.write !== false;
  const duplicateDistance = options.duplicateDistance ?? DUPLICATE_DISTANCE_TEST_ONLY;
  const existing = entryForDedupe(options.existing);
  const results = [];
  const stagedArt = [];
  const proposedRegistry = [];
  const sheetEntries = [];
  const seenHashes = new Map();
  const seenPerceptual = [];

  for (const delivery of discoverDeliveries(incomingDir)) {
    const result = ingestOne({
      ...delivery,
      repositoryRoot,
      duplicateDistance,
      existing,
      seenHashes,
      seenPerceptual,
    });
    results.push(result);
    if (result.image) {
      sheetEntries.push({
        assetId: result.assetId,
        name: result.name,
        category: result.category,
        status: result.status,
        width: result.dimensions?.[0],
        height: result.dimensions?.[1],
        image: result.image,
      });
    }
    if (result.stagedArt) stagedArt.push(result.stagedArt);
    if (result.proposedRegistry) proposedRegistry.push(result.proposedRegistry);
    if (result.duplicateOf) {
      seenPerceptual.push({ assetId: result.assetId, dHash: result.dHash });
    }
  }

  const summary = {
    deliveries: results.length,
    readyForReview: results.filter((entry) => entry.status === 'pending_review').length,
    needsRevision: results.filter((entry) => entry.status === 'needs_revision').length,
    rejected: results.filter((entry) => entry.status === 'rejected').length,
  };
  const report = {
    format: 'nemesis.ingest-report/1',
    ...(options.generatedAt ? { generatedAt: options.generatedAt } : {}),
    summary,
    duplicateDistance: { value: duplicateDistance, profile: 'test-only' },
    results: results.map(
      ({ image: _image, stagedArt: _art, proposedRegistry: _registry, ...rest }) => rest,
    ),
    stagedArt,
    proposedRegistry,
  };

  const writes = [];
  if (write) {
    const libraryRoot = join(repositoryRoot, 'assets/library');
    const reportsRoot = join(repositoryRoot, 'assets/reports');
    mkdirSync(libraryRoot, { recursive: true });
    mkdirSync(reportsRoot, { recursive: true });

    for (const result of results) {
      if (!result.image || result.status === 'rejected') continue;
      const originalsDir = join(libraryRoot, 'originals', result.assetId);
      const normalizedDir = join(libraryRoot, 'normalized', result.assetId);
      const thumbsDir = join(libraryRoot, 'thumbs');
      mkdirSync(originalsDir, { recursive: true });
      mkdirSync(normalizedDir, { recursive: true });
      mkdirSync(thumbsDir, { recursive: true });
      const originalName = `${result.sha256}.png`;
      copyFileSync(result.originalPath, join(originalsDir, originalName));
      writeFileSync(join(normalizedDir, 'base.png'), result.normalizedPng);
      writeFileSync(
        join(normalizedDir, 'normalized.json'),
        `${JSON.stringify(result.normalizedManifest, null, 2)}\n`,
      );
      writeFileSync(join(thumbsDir, `${result.assetId}.png`), thumbnailPng(result.image, 128));
      writes.push(
        join(originalsDir, originalName),
        join(normalizedDir, 'base.png'),
        join(normalizedDir, 'normalized.json'),
        join(thumbsDir, `${result.assetId}.png`),
      );
    }

    if (sheetEntries.length > 0) {
      const sheet = buildContactSheet(sheetEntries, { columns: 5, cell: 128, gap: 8 });
      writeFileSync(join(reportsRoot, 'contact-sheet.png'), encodePng(sheet));
      writeFileSync(
        join(reportsRoot, 'contact-sheet.html'),
        renderContactSheetHtml(sheetEntries, { title: 'Entregas Krea — revisión pendiente' }),
      );
      writes.push(join(reportsRoot, 'contact-sheet.png'), join(reportsRoot, 'contact-sheet.html'));
    }

    const staged = {
      format: 'nemesis.art-library/1',
      version: '0.0.0-staged',
      note: 'Propuesta generada por ingest. Requiere revisión humana antes de fusionarse.',
      entries: stagedArt,
    };
    writeFileSync(
      join(reportsRoot, 'staged-art-entries.json'),
      `${JSON.stringify(staged, null, 2)}\n`,
    );
    writeFileSync(
      join(reportsRoot, 'proposed-registry-entries.json'),
      `${canonicalJson({ format: 'nemesis.asset-registry/1', assets: proposedRegistry })}\n`,
    );
    writeFileSync(join(reportsRoot, 'ingest-report.json'), `${JSON.stringify(report, null, 2)}\n`);
    writes.push(
      join(reportsRoot, 'staged-art-entries.json'),
      join(reportsRoot, 'proposed-registry-entries.json'),
      join(reportsRoot, 'ingest-report.json'),
    );
  }

  return { report, summary, writes, results };
}

function ingestOne(context) {
  const { directory, manifestPath, duplicateDistance, existing, seenHashes, seenPerceptual } =
    context;
  const base = {
    manifestPath: relative(context.repositoryRoot ?? '/', manifestPath),
    assetId: null,
    name: null,
    category: null,
    status: 'rejected',
    findings: [],
    pendingFields: [],
    suggestions: {},
    duplicateOf: null,
  };
  let raw;
  try {
    raw = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    return {
      ...base,
      findings: [{ code: 'MALFORMED_JSON', severity: 'error', message: error.message }],
    };
  }
  const parsed = parseDelivery(raw);
  const assetId = typeof raw.id === 'string' ? slugAssetId(raw.id) : null;
  const name = typeof raw.name === 'string' ? raw.name : null;
  const category = typeof raw.category === 'string' ? raw.category : null;
  if (!parsed.ok || parsed.delivery === null) {
    return {
      ...base,
      assetId,
      name,
      category,
      findings: parsed.findings,
      pendingFields: parsed.pendingFields,
    };
  }
  const delivery = parsed.delivery;
  const findings = [...parsed.findings];
  const pendingFields = [...parsed.pendingFields];

  let imagePath;
  try {
    imagePath = resolveInside(directory, delivery.image);
  } catch (error) {
    return {
      ...base,
      assetId,
      name,
      category,
      findings: [
        ...findings,
        { code: 'INVALID_IMAGE_PATH', severity: 'error', message: error.message },
      ],
      pendingFields,
    };
  }
  if (!existsSync(imagePath)) {
    return {
      ...base,
      assetId,
      name,
      category,
      findings: [
        ...findings,
        { code: 'IMAGE_MISSING', severity: 'error', message: `no existe ${delivery.image}` },
      ],
      pendingFields,
    };
  }
  const buffer = readFileSync(imagePath);
  const analysis = analyzePng(buffer, { category: delivery.category });
  findings.push(...analysis.findings);
  if (analysis.stats === null) {
    return {
      ...base,
      assetId,
      name,
      category,
      findings,
      pendingFields,
      originalPath: imagePath,
    };
  }
  findings.push(...compareDeclaredToActual(delivery, analysis.stats));

  const digest = analysis.stats.sha256;
  const perceptual = analysis.stats.dHash;
  if (seenHashes.has(digest)) {
    findings.push({
      code: 'DUPLICATE_EXACT',
      severity: 'error',
      message: `idéntico a ${seenHashes.get(digest)} (mismo SHA-256)`,
    });
  } else {
    seenHashes.set(digest, assetId);
  }
  let duplicateOf = null;
  for (const known of [...existing, ...seenPerceptual]) {
    if (!known.dHash) continue;
    const distance = hammingDistance(perceptual, known.dHash);
    if (distance <= duplicateDistance) {
      duplicateOf = { assetId: known.assetId, distance };
      findings.push({
        code: 'DUPLICATE_SIMILAR',
        severity: 'warning',
        message: `muy parecido a ${known.assetId} (distancia ${distance} ≤ ${duplicateDistance})`,
      });
      break;
    }
  }

  const plan = planNormalization(analysis);
  let normalized = analysis.image;
  let cropOffset = { x: 0, y: 0 };
  if (plan.applicable && !plan.alreadyTight) {
    const cropped = normalizeToContentSafe(analysis.image, plan);
    normalized = cropped.image;
    cropOffset = cropped.cropOffset;
  }
  const remappedAnchor = remapAnchor(delivery.render.anchor, cropOffset);
  const anchorSuggestion = suggestAnchor(analysis.stats.alphaBounds);
  const footprintSuggestion = suggestFootprint(analysis.stats.alphaBounds, delivery.category, 16);

  if (delivery.license !== 'verified') {
    findings.push({
      code: 'LICENSE_PENDING',
      severity: 'warning',
      message: `licencia ${delivery.license}: no puede aprobarse ni publicarse`,
    });
  }

  const blocking = summarizeFindings(findings).blocking;
  let status = 'pending_review';
  if (delivery.status === 'rejected' || delivery.status === 'needs_revision')
    status = delivery.status;
  else if (blocking) status = 'needs_revision';
  else if (delivery.license !== 'verified') status = 'needs_revision';
  else if (duplicateOf) status = 'needs_revision';

  const artEntry = {
    assetId,
    sourceId: delivery.id,
    name: delivery.name,
    category: delivery.category,
    source: 'krea',
    review: status === 'pending_review' ? 'pending_review' : 'needs_revision',
    render: {
      projection: delivery.render.projection,
      anchor: remappedAnchor,
      anchorRule: remappedAnchor === null ? 'pending' : undefined,
      footprint: delivery.render.footprint,
      footprintSource: delivery.render.footprint === null ? 'pending' : 'krea:delivery',
    },
    variants: delivery.variants.map((variant) => ({ id: variant.id, file: variant.image })),
    animations: [...delivery.animations],
    dependencies: [],
    files: [
      { path: `assets/library/originals/${assetId}/${digest}.png`, sha256: digest },
      {
        path: `assets/library/normalized/${assetId}/base.png`,
        sha256: sha256(encodePng(normalized)),
      },
    ],
    notes: delivery.notes ?? null,
    styleReference: delivery.styleReference,
  };
  for (const key of Object.keys(artEntry)) {
    if (artEntry[key] === undefined) delete artEntry[key];
  }

  const proposedRegistry = {
    assetId,
    kind: 'image',
    author: delivery.provenance.author,
    originUrl: delivery.provenance.originUrl,
    license: {
      id: delivery.provenance.licenseId,
      version: '1.0',
      commercialUse: delivery.license === 'verified',
      modification: delivery.license === 'verified',
      redistribution: delivery.license === 'verified',
      attribution: true,
      file: delivery.provenance.licenseFile ?? null,
    },
    file: `assets/library/originals/${assetId}/${digest}.png`,
    sha256: digest,
    status: delivery.license === 'verified' && status === 'pending_review' ? 'review' : 'draft',
    note: `Propuesta de ingest para ${delivery.id}. Requiere verificación humana de licencia.`,
  };

  return {
    ...base,
    assetId,
    name: delivery.name,
    category: delivery.category,
    status,
    findings,
    pendingFields,
    suggestions: {
      anchor: anchorSuggestion,
      footprint: footprintSuggestion,
    },
    duplicateOf,
    dimensions: [analysis.stats.width, analysis.stats.height],
    sha256: digest,
    dHash: perceptual,
    originalPath: imagePath,
    normalizedPng: encodePng(normalized),
    normalizedManifest: {
      format: 'nemesis.normalized-asset/1',
      assetId,
      sourceId: delivery.id,
      original: {
        file: relative(context.repositoryRoot ?? directory, imagePath),
        sha256: digest,
        width: analysis.stats.width,
        height: analysis.stats.height,
      },
      normalized: {
        width: normalized.width,
        height: normalized.height,
        sha256: sha256(encodePng(normalized)),
      },
      cropOffset,
      anchor: remappedAnchor,
      anchorSuggestion,
      footprintSuggestion,
      findings,
    },
    image: normalized,
    stagedArt: artEntry,
    proposedRegistry,
  };
}

function normalizeToContentSafe(image, plan) {
  return {
    image: cropImage(image, plan.crop),
    cropOffset: { x: plan.crop.x, y: plan.crop.y },
  };
}

/** Comprueba que un lote es idempotente: mismas entradas producen mismo informe. */
export function assertIdempotent(firstReport, secondReport) {
  const strip = (report) => ({ ...report, generatedAt: undefined });
  return canonicalJson(strip(firstReport)) === canonicalJson(strip(secondReport));
}

/** Ruta del informe por defecto dentro del repositorio. */
export function defaultReportsRoot(repositoryRoot) {
  return join(repositoryRoot, 'assets/reports');
}
