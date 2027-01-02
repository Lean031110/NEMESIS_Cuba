/**
 * Normalización no destructiva y utilidades de presentación.
 *
 * - Nunca se edita el archivo original: se lee, se calcula un resultado y se
 *   escribe en otro directorio.
 * - El recorte elimina margen transparente, no píxeles de contenido.
 * - El escalado es entero por vecino más cercano; el factor fraccionario se
 *   rechaza en lugar de interpolar.
 * - Las miniaturas y hojas de contacto son material de revisión: no se usan
 *   para dibujar el juego.
 */
import {
  PngError,
  blitImage,
  cloneImage,
  createImage,
  cropImage,
  decimateNearest,
  encodePng,
  fillRect,
  getPixel,
  scaleNearest,
} from './png.mjs';

const CONTACT_SHEET_BACKGROUND = [24, 18, 14, 255];
const CONTACT_SHEET_CELL = [42, 34, 28, 255];
const CONTACT_SHEET_BORDER = [82, 68, 58, 255];
const SHEET_INDEX_COLORS = [
  [63, 163, 173, 255],
  [208, 106, 90, 255],
  [168, 201, 107, 255],
  [208, 171, 79, 255],
  [160, 140, 200, 255],
  [245, 199, 107, 255],
];

/**
 * Plan de normalización. Devuelve el recorte propuesto y si hace falta
 * intervención humana.
 */
export function planNormalization(analysis, options = {}) {
  const pad = options.padPixels ?? 0;
  const findings = [];
  if (!analysis.ok && analysis.stats === null) {
    return { applicable: false, findings, crop: null };
  }
  const bounds = analysis.stats?.alphaBounds ?? null;
  if (bounds === null) {
    findings.push({
      code: 'NORMALIZE_EMPTY',
      severity: 'error',
      message: 'no hay contenido visible que normalizar',
    });
    return { applicable: false, findings, crop: null };
  }
  const width = analysis.stats.width;
  const height = analysis.stats.height;
  const alreadyTight =
    bounds.x === 0 && bounds.y === 0 && bounds.width === width && bounds.height === height;
  const crop = {
    x: Math.max(0, bounds.x - pad),
    y: Math.max(0, bounds.y - pad),
    width: Math.min(width, bounds.width + pad * 2),
    height: Math.min(height, bounds.height + pad * 2),
  };
  if (alreadyTight) {
    findings.push({
      code: 'NORMALIZE_NOT_NEEDED',
      severity: 'warning',
      message: 'la imagen ya está recortada al contenido',
    });
  }
  return {
    applicable: true,
    findings,
    alreadyTight,
    crop,
    cropOffset: { x: crop.x, y: crop.y },
  };
}

/**
 * Recorta al contenido visible. El desplazamiento se devuelve para poder
 * reasignar el ancla sin inventar coordenadas.
 */
export function normalizeToContent(image, options = {}) {
  const pad = options.padPixels ?? 0;
  const bounds = options.alphaBounds;
  if (bounds === null) throw new PngError('NORMALIZE_EMPTY', 'imagen sin contenido visible');
  const box = {
    x: Math.max(0, bounds.x - pad),
    y: Math.max(0, bounds.y - pad),
    width: Math.min(image.width, bounds.width + pad * 2),
    height: Math.min(image.height, bounds.height + pad * 2),
  };
  return {
    image: cropImage(image, box),
    cropOffset: { x: box.x, y: box.y },
    originalSize: { width: image.width, height: image.height },
  };
}

/** Reasigna un ancla declarada en coordenadas originales al espacio recortado. */
export function remapAnchor(anchor, cropOffset) {
  if (!Array.isArray(anchor)) return null;
  return [anchor[0] - cropOffset.x, anchor[1] - cropOffset.y];
}

/**
 * Miniatura para revisión. Nunca interpola ni amplía.
 *
 * Si la imagen cabe en `maxSize`, se devuelve intacta (un sprite de 16 px se
 * revisa a 16 px). Si no cabe, se decima con paso entero, conservando la
 * proporción y la silueta sin suavizado.
 */
export function makeThumbnail(image, maxSize = 256) {
  const largest = Math.max(image.width, image.height);
  if (largest <= maxSize) return cloneImage(image);
  const step = Math.ceil(largest / maxSize);
  return decimateNearest(image, step);
}

export function thumbnailPng(image, maxSize = 256) {
  return encodePng(makeThumbnail(image, maxSize));
}

/**
 * Hoja de contacto determinista: una celda por recurso, con barra de índice.
 *
 * No se compone texto en el PNG (no hay rasterizador de fuentes en el
 * pipeline). El índice legible se entrega junto al PNG en HTML/JSON.
 */
export function buildContactSheet(entries, options = {}) {
  const columns = options.columns ?? 6;
  const cell = options.cell ?? 128;
  const gap = options.gap ?? 8;
  const rows = Math.max(1, Math.ceil(entries.length / columns));
  const width = columns * cell + (columns + 1) * gap;
  const height = rows * cell + (rows + 1) * gap;
  const sheet = createImage(width, height, CONTACT_SHEET_BACKGROUND);
  entries.forEach((entry, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const originX = gap + column * (cell + gap);
    const originY = gap + row * (cell + gap);
    fillRect(sheet, originX, originY, cell, cell, CONTACT_SHEET_CELL);
    if (entry.image) {
      const largest = Math.max(entry.image.width, entry.image.height);
      const factor = Math.max(1, Math.floor((cell - 8) / largest));
      const scaled = scaleNearest(entry.image, factor);
      const drawX = originX + Math.floor((cell - scaled.width) / 2);
      const drawY = originY + Math.floor((cell - scaled.height) / 2);
      blitImage(sheet, scaled, drawX, drawY);
    }
    const accent = SHEET_INDEX_COLORS[index % SHEET_INDEX_COLORS.length];
    fillRect(sheet, originX, originY, cell, 3, accent);
    fillRect(sheet, originX, originY + cell - 3, cell, 3, CONTACT_SHEET_BORDER);
    const markerSize = Math.max(2, Math.min(10, index + 2));
    fillRect(sheet, originX + 3, originY + 5, markerSize, 3, accent);
  });
  return sheet;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Índice HTML de la hoja de contacto.
 *
 * La presentación usa estilos neutros y tokens literales de documento, no
 * `packages/design-system`: es una herramienta interna de revisión, no una
 * superficie del producto y no se sirve al jugador.
 */
export function renderContactSheetHtml(entries, options = {}) {
  const title = options.title ?? 'Hoja de contacto — biblioteca de arte';
  const rows = entries
    .map(
      (entry, index) => `<tr>
      <td>${index + 1}</td>
      <td><code>${escapeHtml(entry.assetId ?? entry.id ?? '')}</code></td>
      <td>${escapeHtml(entry.name ?? '')}</td>
      <td>${escapeHtml(entry.category ?? '')}</td>
      <td>${escapeHtml(entry.status ?? '')}</td>
      <td>${entry.width && entry.height ? `${entry.width}×${entry.height}` : '—'}</td>
    </tr>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 24px; color: #1b1209; background: #f6f1e5; }
  table { border-collapse: collapse; width: 100%; }
  th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid #d9c7a3; }
  code { font-family: ui-monospace, monospace; }
  caption { text-align: left; font-weight: 600; margin-bottom: 8px; }
</style>
</head>
<body>
<table>
<caption>${escapeHtml(title)}</caption>
<thead><tr><th>#</th><th>ID</th><th>Nombre</th><th>Categoría</th><th>Estado</th><th>Tamaño</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
</body>
</html>
`;
}

/** Copia opaca de una imagen sobre un color: material de revisión, no de juego. */
export function flattenOn(image, background) {
  const result = createImage(image.width, image.height, background);
  blitImage(result, image, 0, 0);
  return result;
}

export { getPixel };
