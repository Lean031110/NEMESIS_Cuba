/**
 * Códec PNG y álgebra de imágenes en memoria.
 *
 * Reglas del pipeline (docs/art/ASSET_PIPELINE.md):
 * - Los originales nunca se modifican ni se sobrescriben.
 * - No se redimensiona con interpolación: solo recorte y escalado entero
 *   por vecino más cercano. `scaleNearest` rechaza factores fraccionarios.
 * - El CRC de cada chunk se comprueba antes de decodificar, para detectar
 *   entregas corruptas en lugar de producir una imagen válida a medias.
 */
import { createHash } from 'node:crypto';
import pngjs from 'pngjs';

const { PNG } = pngjs;

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

export function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export class PngError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PngError';
    this.code = code;
  }
}

/** Recorre los chunks comprobando estructura y CRC. */
export function readChunks(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new PngError('INVALID_PNG', 'se esperaba un Buffer');
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new PngError('INVALID_PNG_SIGNATURE', 'firma PNG ausente o incorrecta');
  }
  const chunks = [];
  let offset = 8;
  while (offset < buffer.length) {
    if (offset + 12 > buffer.length) {
      throw new PngError('INVALID_PNG_CHUNK', 'chunk truncado');
    }
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) {
      throw new PngError('INVALID_PNG_CHUNK', `chunk ${type} truncado`);
    }
    const data = buffer.subarray(dataStart, dataEnd);
    const expected = buffer.readUInt32BE(dataEnd);
    const actual = crc32(buffer.subarray(offset + 4, dataEnd));
    if (expected !== actual) {
      throw new PngError('INVALID_PNG_CRC', `CRC incorrecto en chunk ${type}`);
    }
    chunks.push({ type, data, offset });
    offset = dataEnd + 4;
    if (type === 'IEND') break;
  }
  return chunks;
}

/** Cabecera IHDR sin decodificar los píxeles. */
export function readHeader(buffer) {
  const chunks = readChunks(buffer);
  const ihdr = chunks.find((chunk) => chunk.type === 'IHDR');
  if (!ihdr || ihdr.data.length !== 13) {
    throw new PngError('INVALID_PNG_HEADER', 'falta IHDR');
  }
  const header = {
    width: ihdr.data.readUInt32BE(0),
    height: ihdr.data.readUInt32BE(4),
    bitDepth: ihdr.data[8],
    colorType: ihdr.data[9],
    compression: ihdr.data[10],
    filter: ihdr.data[11],
    interlace: ihdr.data[12],
    hasTransparencyChunk: chunks.some((chunk) => chunk.type === 'tRNS'),
    chunkTypes: chunks.map((chunk) => chunk.type),
  };
  if (!(header.width > 0) || !(header.height > 0)) {
    throw new PngError('INVALID_PNG_HEADER', 'dimensiones no positivas');
  }
  return header;
}

const COLOR_TYPE_NAMES = Object.freeze({
  0: 'gris',
  2: 'rgb',
  3: 'indexado',
  4: 'gris-alfa',
  6: 'rgba',
});

export function colorTypeName(colorType) {
  return COLOR_TYPE_NAMES[colorType] ?? `desconocido(${colorType})`;
}

/** Decodifica a RGBA de 8 bits. La cabecera se lee antes para validar CRC. */
export function decodePng(buffer) {
  const header = readHeader(buffer);
  let decoded;
  try {
    decoded = PNG.sync.read(buffer);
  } catch (error) {
    throw new PngError('INVALID_PNG_DATA', `no se pudo decodificar: ${error.message}`);
  }
  const image = {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8ClampedArray(decoded.data),
  };
  return { image, header, width: image.width, height: image.height, data: image.data };
}

export function encodePng(image) {
  const { width, height, data } = normalizeImageInput(image);
  const png = new PNG({ width, height, colorType: 6, inputColorType: 6 });
  png.data = Buffer.from(data);
  return PNG.sync.write(png, { colorType: 6 });
}

function normalizeImageInput(image) {
  if (!image || typeof image !== 'object') throw new PngError('INVALID_IMAGE', 'imagen ausente');
  const { width, height, data } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new PngError('INVALID_IMAGE', 'dimensiones inválidas');
  }
  if (!data || data.length !== width * height * 4) {
    throw new PngError('INVALID_IMAGE', 'el buffer RGBA no mide width*height*4');
  }
  return { width, height, data };
}

export function createImage(width, height, fill = [0, 0, 0, 0]) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new PngError('INVALID_IMAGE', 'dimensiones inválidas');
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < data.length; index += 4) {
    data[index] = fill[0] ?? 0;
    data[index + 1] = fill[1] ?? 0;
    data[index + 2] = fill[2] ?? 0;
    data[index + 3] = fill[3] ?? 255;
  }
  return { width, height, data };
}

export function cloneImage(image) {
  return { width: image.width, height: image.height, data: new Uint8ClampedArray(image.data) };
}

export function getPixel(image, x, y) {
  const { width, data } = image;
  const index = (y * width + x) * 4;
  return [data[index], data[index + 1], data[index + 2], data[index + 3]];
}

export function setPixel(image, x, y, color) {
  const { width, data, height } = image;
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const index = (y * width + x) * 4;
  data[index] = color[0] ?? 0;
  data[index + 1] = color[1] ?? 0;
  data[index + 2] = color[2] ?? 0;
  data[index + 3] = color[3] ?? 255;
}

/** Mezcla alfa "source-over" sin filtros ni suavizado. */
export function blendPixel(image, x, y, color) {
  const { width, height, data } = image;
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const alpha = (color[3] ?? 255) / 255;
  if (alpha <= 0) return;
  const index = (y * width + x) * 4;
  if (alpha >= 1) {
    data[index] = color[0];
    data[index + 1] = color[1];
    data[index + 2] = color[2];
    data[index + 3] = 255;
    return;
  }
  data[index] = color[0] * alpha + data[index] * (1 - alpha);
  data[index + 1] = color[1] * alpha + data[index + 1] * (1 - alpha);
  data[index + 2] = color[2] * alpha + data[index + 2] * (1 - alpha);
  data[index + 3] = Math.round(255 * (alpha + (data[index + 3] / 255) * (1 - alpha)));
}

export function fillRect(image, x, y, width, height, color) {
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      blendPixel(image, x + column, y + row, color);
    }
  }
}

export function cropImage(image, box) {
  const x = Math.max(0, Math.floor(box.x));
  const y = Math.max(0, Math.floor(box.y));
  const width = Math.min(image.width - x, Math.floor(box.width));
  const height = Math.min(image.height - y, Math.floor(box.height));
  if (!(width > 0) || !(height > 0)) {
    throw new PngError('INVALID_CROP', 'el recorte no tiene área');
  }
  const result = createImage(width, height);
  for (let row = 0; row < height; row += 1) {
    const from = ((y + row) * image.width + x) * 4;
    const to = row * width * 4;
    result.data.set(image.data.subarray(from, from + width * 4), to);
  }
  return result;
}

/** Copia una imagen sobre otra en la posición indicada (sin escalar). */
export function blitImage(target, source, x, y) {
  for (let row = 0; row < source.height; row += 1) {
    for (let column = 0; column < source.width; column += 1) {
      const index = (row * source.width + column) * 4;
      const alpha = source.data[index + 3];
      if (alpha === 0) continue;
      blendPixel(target, x + column, y + row, [
        source.data[index],
        source.data[index + 1],
        source.data[index + 2],
        alpha,
      ]);
    }
  }
}

/**
 * Escalado entero por vecino más cercano.
 *
 * Rechaza `factor` no entero: un sprite de 16 px solo puede dibujarse a 32, 48
 * o 64, nunca a 24. Evita el suavizado que destruye la definición del pixel art.
 */
export function scaleNearest(image, factor) {
  if (!Number.isInteger(factor) || factor < 1) {
    throw new PngError('INVALID_SCALE', 'el factor debe ser un entero >= 1');
  }
  if (factor === 1) return cloneImage(image);
  const width = image.width * factor;
  const height = image.height * factor;
  const result = createImage(width, height);
  for (let y = 0; y < height; y += 1) {
    const sourceRow = Math.floor(y / factor);
    for (let x = 0; x < width; x += 1) {
      const sourceColumn = Math.floor(x / factor);
      const from = (sourceRow * image.width + sourceColumn) * 4;
      const to = (y * width + x) * 4;
      result.data[to] = image.data[from];
      result.data[to + 1] = image.data[from + 1];
      result.data[to + 2] = image.data[from + 2];
      result.data[to + 3] = image.data[from + 3];
    }
  }
  return result;
}

/**
 * Decimación por vecino más cercano para miniaturas de revisión.
 *
 * No interpola: toma un píxel de cada bloque `step`. Se usa solo en material de
 * revisión; el motor nunca dibuja estas miniaturas.
 */
export function decimateNearest(image, step) {
  if (!Number.isInteger(step) || step < 1) {
    throw new PngError('INVALID_SCALE', 'el paso debe ser un entero >= 1');
  }
  if (step === 1) return cloneImage(image);
  const width = Math.max(1, Math.floor(image.width / step));
  const height = Math.max(1, Math.floor(image.height / step));
  const result = createImage(width, height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = (y * step * image.width + x * step) * 4;
      const to = (y * width + x) * 4;
      result.data[to] = image.data[from];
      result.data[to + 1] = image.data[from + 1];
      result.data[to + 2] = image.data[from + 2];
      result.data[to + 3] = image.data[from + 3];
    }
  }
  return result;
}

/** Caja del contenido no transparente, o `null` si la imagen está vacía. */
export function alphaBounds(image) {
  const { width, height, data } = image;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/** Firma perceptual dHash de 64 bits en hexadecimal (9x8 vecinos). */
export function dHash(image) {
  const columns = 9;
  const rows = 8;
  const grey = new Array(columns * rows).fill(0);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = Math.min(image.width - 1, Math.floor(((column + 0.5) * image.width) / columns));
      const y = Math.min(image.height - 1, Math.floor(((row + 0.5) * image.height) / rows));
      const index = (y * image.width + x) * 4;
      const alpha = image.data[index + 3] / 255;
      // Composición sobre gris medio: el dHash no depende del fondo externo.
      const luminance =
        (0.299 * image.data[index] +
          0.587 * image.data[index + 1] +
          0.114 * image.data[index + 2]) *
          alpha +
        127.5 * (1 - alpha);
      grey[row * columns + column] = luminance;
    }
  }
  let bits = '';
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      bits += grey[row * columns + column] < grey[row * columns + column + 1] ? '1' : '0';
    }
  }
  let hex = '';
  for (let index = 0; index < bits.length; index += 4) {
    hex += parseInt(bits.slice(index, index + 4), 2).toString(16);
  }
  return hex;
}

/** Distancia de Hamming entre dos firmas dHash (0 = idénticas). */
export function hammingDistance(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length) {
    return Number.POSITIVE_INFINITY;
  }
  let distance = 0;
  for (let index = 0; index < left.length; index += 1) {
    let value = parseInt(left[index], 16) ^ parseInt(right[index], 16);
    while (value > 0) {
      distance += value & 1;
      value >>>= 1;
    }
  }
  return distance;
}
