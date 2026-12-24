import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { PNG } from 'pngjs';
import { format as formatPrettier, resolveConfig } from 'prettier';

/** Color #rrggbb o #rrggbbaa → [r, g, b, a]. */
export function rgba(hex) {
  const value = hex.replace('#', '');
  const full =
    value.length === 6 ? value + 'ff' : value.length === 8 ? value : value.slice(0, 6) + 'ff';
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
    Number.parseInt(full.slice(6, 8), 16),
  ];
}

export function createCanvas(width, height) {
  const png = new PNG({ width, height });
  png.data.fill(0);
  return png;
}

export function setPixel(png, x, y, color, alpha = 255) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
  const [r, g, b, a] = typeof color === 'string' ? rgba(color) : color;
  const index = (png.width * y + x) * 4;
  png.data[index] = r;
  png.data[index + 1] = g;
  png.data[index + 2] = b;
  png.data[index + 3] = Math.round((a * alpha) / 255);
}

export function clearPixel(png, x, y) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
  const index = (png.width * y + x) * 4;
  png.data[index] = 0;
  png.data[index + 1] = 0;
  png.data[index + 2] = 0;
  png.data[index + 3] = 0;
}

export function getPixel(png, x, y) {
  const index = (png.width * y + x) * 4;
  return [png.data[index], png.data[index + 1], png.data[index + 2], png.data[index + 3]];
}

export function rect(png, x, y, width, height, color, alpha = 255) {
  for (let dy = 0; dy < height; dy += 1) {
    for (let dx = 0; dx < width; dx += 1) {
      setPixel(png, x + dx, y + dy, color, alpha);
    }
  }
}

export function outlineRect(png, x, y, width, height, color, alpha = 255) {
  for (let dx = 0; dx < width; dx += 1) {
    setPixel(png, x + dx, y, color, alpha);
    setPixel(png, x + dx, y + height - 1, color, alpha);
  }
  for (let dy = 0; dy < height; dy += 1) {
    setPixel(png, x, y + dy, color, alpha);
    setPixel(png, x + width - 1, y + dy, color, alpha);
  }
}

export function hLine(png, x, y, length, color, alpha = 255) {
  rect(png, x, y, length, 1, color, alpha);
}

export function vLine(png, x, y, length, color, alpha = 255) {
  rect(png, x, y, 1, length, color, alpha);
}

export function ellipse(png, cx, cy, rx, ry, color, alpha = 255) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
      const dx = (x - cx) / Math.max(rx, 0.5);
      const dy = (y - cy) / Math.max(ry, 0.5);
      if (dx * dx + dy * dy <= 1) setPixel(png, x, y, color, alpha);
    }
  }
}

export function fillPolygon(png, points, color, alpha = 255) {
  const minY = Math.floor(Math.min(...points.map((point) => point[1])));
  const maxY = Math.ceil(Math.max(...points.map((point) => point[1])));
  for (let y = minY; y <= maxY; y += 1) {
    const crossings = [];
    for (let i = 0; i < points.length; i += 1) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      if (y1 === y2) continue;
      if (y >= Math.min(y1, y2) && y < Math.max(y1, y2)) {
        crossings.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      for (let x = Math.ceil(crossings[i]); x <= Math.floor(crossings[i + 1]); x += 1) {
        setPixel(png, x, y, color, alpha);
      }
    }
  }
}

export function blit(source, target, offsetX, offsetY, options = {}) {
  const { flipX = false, tint = null, tintAlpha = 1 } = options;
  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      const [r, g, b, a] = getPixel(source, x, y);
      if (a === 0) continue;
      const tx = flipX ? source.width - 1 - x : x;
      const color =
        tint === null ? [r, g, b, a] : [...rgba(tint).slice(0, 3), Math.round(a * tintAlpha)];
      setPixel(target, offsetX + tx, offsetY + y, color);
    }
  }
}

export function copyCell(source, target, cellX, cellY, cellWidth, cellHeight, targetX, targetY) {
  for (let y = 0; y < cellHeight; y += 1) {
    for (let x = 0; x < cellWidth; x += 1) {
      const [r, g, b, a] = getPixel(source, cellX + x, cellY + y);
      if (a === 0) continue;
      setPixel(target, targetX + x, targetY + y, [r, g, b, a]);
    }
  }
}

export function encodePng(png) {
  return PNG.sync.write(png, { colorType: 6, deflateLevel: 9 });
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function savePng(path, png) {
  const bytes = encodePng(png);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
  return { bytes: bytes.length, sha256: sha256(bytes) };
}

/**
 * Serializa JSON con la misma configuración de Prettier del repositorio.
 * Así el productor no puede introducir archivos que `format:check` rechace
 * después de regenerar (arrays cortos en una línea, comas finales, etc.).
 */
export async function saveJson(path, value) {
  const options = (await resolveConfig(path)) ?? {};
  const text = await formatPrettier(JSON.stringify(value), { ...options, parser: 'json' });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return { bytes: Buffer.byteLength(text), sha256: sha256(text) };
}

/** Hash determinista y toroidal para texturas sin costuras. */
export function toroidalNoise(x, y, period, seed = 0) {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  let value = (px * 374761393 + py * 668265263 + seed * 2147483647) >>> 0;
  value = ((value ^ (value >>> 13)) * 1274126177) >>> 0;
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}
