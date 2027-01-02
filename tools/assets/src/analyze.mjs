/**
 * Inspección técnica de una imagen entregada.
 *
 * Detecta lo que un validador de arte debe bloquear o marcar antes de que un
 * recurso llegue al motor: PNG corrupto, imagen vacía, fondo opaco donde se
 * espera transparencia, márgenes excesivos, sprite cortado por el borde,
 * dimensión fuera de la rejilla y paleta fuera del contrato provisional.
 *
 * No modifica la imagen. La normalización vive en `normalize.mjs`.
 */
import { PngError, alphaBounds, colorTypeName, decodePng, getPixel, sha256 } from './png.mjs';
import { dHash } from './png.mjs';
import { compareToPalette } from './palette.mjs';

export const IMAGE_CATEGORIES = Object.freeze([
  'terrain',
  'vegetation',
  'building',
  'prop',
  'vehicle',
  'character',
  'ui',
  'fx',
  'animation',
]);

/** Categorías en las que el fondo transparente es obligatorio. */
const TRANSPARENCY_REQUIRED = new Set([
  'vegetation',
  'building',
  'prop',
  'vehicle',
  'character',
  'fx',
  'animation',
]);

const DEFAULT_LIMITS = Object.freeze({
  tilePx: 16,
  maxDimension: 4096,
  /** Margen transparente tolerado antes de avisar. */
  maxTransparentMarginPx: 1,
  /** Colores distintos a partir de los cuales se avisa (pixel art ligero). */
  maxUniqueColorsWarning: 96,
});

function finding(code, severity, message, detail = undefined) {
  return detail === undefined ? { code, severity, message } : { code, severity, message, detail };
}

function transparentCorners(image) {
  const corners = [
    [0, 0],
    [image.width - 1, 0],
    [0, image.height - 1],
    [image.width - 1, image.height - 1],
  ];
  return corners.map(([x, y]) => getPixel(image, x, y));
}

/**
 * Analiza un PNG completo.
 *
 * @returns {{
 *   ok: boolean,
 *   findings: Array<{code:string,severity:'error'|'warning',message:string}>,
 *   stats?: object,
 *   image?: {width:number,height:number,data:Uint8ClampedArray}
 * }}
 */
export function analyzePng(buffer, options = {}) {
  const limits = { ...DEFAULT_LIMITS, ...options };
  const findings = [];
  let decoded;
  try {
    decoded = decodePng(buffer);
  } catch (error) {
    const code = error instanceof PngError ? error.code : 'INVALID_PNG_DATA';
    return {
      ok: false,
      findings: [finding(code, 'error', error.message)],
      stats: null,
    };
  }

  const { image, header } = decoded;
  const { width, height } = image;
  const stats = collectStats(image);
  const category = limits.category;

  if (header.colorType !== 6 && header.colorType !== 4) {
    findings.push(
      finding(
        'NON_RGBA_SOURCE',
        'warning',
        `el PNG original es ${colorTypeName(header.colorType)}; se decodifica a RGBA sin pérdida de alfa`,
      ),
    );
  }
  if (header.interlace !== 0) {
    findings.push(
      finding(
        'INTERLACED_PNG',
        'warning',
        'PNG entrelazado: revisar que no haya pérdida al recomprimir',
      ),
    );
  }
  if (width > limits.maxDimension || height > limits.maxDimension) {
    findings.push(
      finding(
        'OVERSIZED_IMAGE',
        'error',
        `${width}x${height} supera el límite ${limits.maxDimension}px por lado`,
      ),
    );
  }
  if (width % limits.tilePx !== 0 || height % limits.tilePx !== 0) {
    findings.push(
      finding(
        'NOT_TILE_ALIGNED',
        'warning',
        `${width}x${height} no es múltiplo de la rejilla ${limits.tilePx}px (doc 24 §2)`,
        { tilePx: limits.tilePx },
      ),
    );
  }

  if (stats.contentPixels === 0) {
    findings.push(finding('EMPTY_IMAGE', 'error', 'la imagen no tiene ningún píxel visible'));
  } else if (stats.uniqueColors === 1 && stats.opaquePixels === width * height) {
    findings.push(
      finding(
        'UNIFORM_IMAGE',
        'warning',
        'la imagen es un bloque de un solo color; válido como tile plano, inválido como sprite final',
      ),
    );
  }

  if (TRANSPARENCY_REQUIRED.has(category) && stats.transparentPixels === 0) {
    findings.push(
      finding(
        'MISSING_TRANSPARENCY',
        'error',
        `la categoría ${category} exige fondo transparente y la imagen es totalmente opaca`,
      ),
    );
  }

  const corners = transparentCorners(image);
  const opaqueCorners = corners.every((pixel) => pixel[3] === 255);
  const sameCornerColor = corners.every(
    (pixel) =>
      pixel[0] === corners[0][0] && pixel[1] === corners[0][1] && pixel[2] === corners[0][2],
  );
  if (opaqueCorners && sameCornerColor && stats.transparentPixels > 0) {
    findings.push(
      finding(
        'OPAQUE_BACKGROUND',
        'warning',
        'las cuatro esquinas son del mismo color opaco: posible fondo incrustado alrededor del sprite',
      ),
    );
  } else if (opaqueCorners && sameCornerColor && TRANSPARENCY_REQUIRED.has(category)) {
    findings.push(
      finding(
        'OPAQUE_BACKGROUND',
        'error',
        'fondo opaco uniforme en las esquinas; el sprite debe venir recortado con transparencia',
      ),
    );
  }

  if (stats.alphaBounds !== null) {
    const marginLeft = stats.alphaBounds.x;
    const marginTop = stats.alphaBounds.y;
    const marginRight = width - (stats.alphaBounds.x + stats.alphaBounds.width);
    const marginBottom = height - (stats.alphaBounds.y + stats.alphaBounds.height);
    const worst = Math.max(marginLeft, marginTop, marginRight, marginBottom);
    if (worst > limits.maxTransparentMarginPx) {
      findings.push(
        finding(
          'EXCESS_MARGIN',
          'warning',
          `margen transparente de ${worst}px; el normalizador puede recortarlo sin perder píxeles`,
          {
            margin: { left: marginLeft, top: marginTop, right: marginRight, bottom: marginBottom },
          },
        ),
      );
    }
    if (stats.contentPixels > 0 && stats.alphaBounds.width * stats.alphaBounds.height === 1) {
      findings.push(
        finding('DEGENERATE_CONTENT', 'warning', 'el contenido visible ocupa un píxel'),
      );
    }
  }

  if (stats.edgeTouch.length > 0 && category !== 'terrain') {
    const severity = 'warning';
    findings.push(
      finding(
        'SPRITE_TOUCHES_EDGE',
        severity,
        `hay píxeles visibles en el borde (${stats.edgeTouch.join(', ')}): confirmar que el sprite no está cortado`,
        { sides: stats.edgeTouch },
      ),
    );
  }

  if (stats.semiTransparentPixels > 0) {
    findings.push(
      finding(
        'SEMI_TRANSPARENT_PIXELS',
        'warning',
        `${stats.semiTransparentPixels} píxeles con alfa intermedio; el pixel art suele usar alfa 0 o 255`,
      ),
    );
  }

  if (stats.uniqueColors > limits.maxUniqueColorsWarning) {
    findings.push(
      finding(
        'EXCESSIVE_PALETTE',
        'warning',
        `${stats.uniqueColors} colores distintos; revisar contra la paleta del mundo (docs/art/ART_DIRECTION_BIBLE.md)`,
      ),
    );
  }

  const palette = compareToPalette(stats.colors);
  if (palette.checked && palette.offPalette > 0) {
    findings.push(
      finding(
        'OFF_PALETTE',
        'warning',
        `${palette.offPalette} de ${palette.total} colores fuera de la paleta provisional del mundo`,
        { offPalette: palette.offPalette, total: palette.total },
      ),
    );
  }

  return {
    ok: !findings.some((entry) => entry.severity === 'error'),
    findings,
    stats: {
      width,
      height,
      colorType: colorTypeName(header.colorType),
      bitDepth: header.bitDepth,
      interlaced: header.interlace !== 0,
      hasAlphaChannel:
        header.colorType === 4 || header.colorType === 6 || header.hasTransparencyChunk,
      ...stats,
      palette,
      sha256: sha256(buffer),
      dHash: dHash(image),
    },
    image,
  };
}

function collectStats(image) {
  const { width, height, data } = image;
  const colors = new Map();
  let transparentPixels = 0;
  let semiTransparentPixels = 0;
  let opaquePixels = 0;
  const edgeTouch = new Set();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const alpha = data[index + 3];
      if (alpha === 0) {
        transparentPixels += 1;
        continue;
      }
      if (alpha === 255) opaquePixels += 1;
      else semiTransparentPixels += 1;
      if (x === 0) edgeTouch.add('izquierda');
      if (x === width - 1) edgeTouch.add('derecha');
      if (y === 0) edgeTouch.add('arriba');
      if (y === height - 1) edgeTouch.add('abajo');
      const key = `${data[index]},${data[index + 1]},${data[index + 2]},${alpha}`;
      colors.set(key, (colors.get(key) ?? 0) + 1);
    }
  }
  const sortedColors = [...colors.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([key, count]) => {
      const [r, g, b, a] = key.split(',').map(Number);
      return { r, g, b, a, count };
    });
  return {
    transparentPixels,
    semiTransparentPixels,
    opaquePixels,
    contentPixels: opaquePixels + semiTransparentPixels,
    uniqueColors: colors.size,
    colors: sortedColors,
    alphaBounds: alphaBounds(image),
    edgeTouch: [...edgeTouch].sort((a, b) => a.localeCompare(b)),
    averageColor: averageColor(image),
  };
}

export function averageColor(image) {
  const { width, height, data } = image;
  let r = 0;
  let g = 0;
  let b = 0;
  let weight = 0;
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] / 255;
    r += data[index] * alpha;
    g += data[index + 1] * alpha;
    b += data[index + 2] * alpha;
    weight += alpha;
  }
  if (weight === 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: Math.round(r / weight),
    g: Math.round(g / weight),
    b: Math.round(b / weight),
    a: Math.round((weight / (width * height)) * 255),
  };
}

/** Agrupa hallazgos por severidad para informes y CLI. */
export function summarizeFindings(findings) {
  const errors = findings.filter((entry) => entry.severity === 'error');
  const warnings = findings.filter((entry) => entry.severity === 'warning');
  return { errors, warnings, blocking: errors.length > 0 };
}
