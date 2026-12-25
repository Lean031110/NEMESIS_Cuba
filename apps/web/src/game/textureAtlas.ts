/**
 * Registro de frames de atlas a partir de los metadatos JSON reales.
 *
 * Phaser carga cada PNG como imagen y su JSON como metadatos. Aquí se añaden
 * los frames con nombre estable: `frame` numérico para props, edificios,
 * vehículos y ciudadanos; `familia:center:0..3` y `familia:mask:0..15` para el
 * tileset de terreno. Si no hay metadatos o textura, devuelve `null` y la
 * escena usa su representación de emergencia.
 */
import type Phaser from 'phaser';
import { metadataKey } from './assets';

export interface AtlasCell {
  readonly width: number;
  readonly height: number;
}

export interface AtlasGrid {
  readonly columns: number;
  readonly rows: number;
}

export interface AtlasFrame {
  readonly id: string;
  readonly frame?: number;
  readonly row?: number;
  readonly column?: number;
}

export interface AtlasFamily {
  readonly id: string;
  readonly row: number;
  readonly centerColumns: readonly number[];
  readonly maskColumns: Readonly<Record<string, number>>;
}

export interface AtlasMetadata {
  readonly schema: string;
  readonly cell: AtlasCell;
  readonly grid: AtlasGrid;
  readonly frames: readonly AtlasFrame[];
  readonly families?: readonly AtlasFamily[];
  readonly frameLayout?: Readonly<Record<string, readonly number[]>>;
}

const prepared = new WeakMap<Phaser.Scene, Set<string>>();
const atlasCache = new WeakMap<Phaser.Scene, Map<string, AtlasMetadata | null>>();

/**
 * Olvida los frames preparados de una textura liberada: al volver a cargarla
 * hay que registrarlos de nuevo sobre la textura nueva.
 */
export function forgetAtlas(scene: Phaser.Scene, key: string): void {
  const done = prepared.get(scene);
  if (done !== undefined) {
    const prefix = key + ':';
    for (const marker of [...done]) {
      if (marker.startsWith(prefix)) done.delete(marker);
    }
  }
  atlasCache.get(scene)?.delete(key);
}

export function readAtlas(scene: Phaser.Scene, key: string): AtlasMetadata | null {
  let cache = atlasCache.get(scene);
  if (cache === undefined) {
    cache = new Map();
    atlasCache.set(scene, cache);
  }
  if (cache.has(key)) return cache.get(key) ?? null;
  const raw = scene.cache.json.get(metadataKey(key)) as AtlasMetadata | undefined;
  const metadata =
    raw !== undefined && raw !== null && raw.cell !== undefined && raw.grid !== undefined
      ? raw
      : null;
  cache.set(key, metadata);
  return metadata;
}

/**
 * Añade los frames que falten a la textura cargada. Es idempotente por escena.
 * Devuelve `true` si la textura está disponible con sus frames.
 */
export function ensureAtlasFrames(scene: Phaser.Scene, key: string): boolean {
  if (!scene.textures.exists(key)) return false;
  const metadata = readAtlas(scene, key);
  if (metadata === null) return false;
  let done = prepared.get(scene);
  if (done === undefined) {
    done = new Set();
    prepared.set(scene, done);
  }
  const marker = key + ':' + metadata.schema;
  if (done.has(marker)) return true;
  const texture = scene.textures.get(key);
  const { width: cellWidth, height: cellHeight } = metadata.cell;
  if (metadata.frames.some((frame) => Number.isInteger(frame.frame))) {
    for (const frame of metadata.frames) {
      if (!Number.isInteger(frame.frame)) continue;
      const index = frame.frame as number;
      if (texture.has(String(index))) continue;
      const column = index % metadata.grid.columns;
      const row = Math.floor(index / metadata.grid.columns);
      texture.add(String(index), 0, column * cellWidth, row * cellHeight, cellWidth, cellHeight);
    }
  }
  for (const family of metadata.families ?? []) {
    family.centerColumns.forEach((column, variant) => {
      const name = `${family.id}:center:${variant}`;
      if (!texture.has(name)) {
        texture.add(name, 0, column * cellWidth, family.row * cellHeight, cellWidth, cellHeight);
      }
    });
    for (const [mask, column] of Object.entries(family.maskColumns)) {
      const name = `${family.id}:mask:${mask}`;
      if (!texture.has(name)) {
        texture.add(name, 0, column * cellWidth, family.row * cellHeight, cellWidth, cellHeight);
      }
    }
  }
  const rows = metadata.frames
    .map((frame) => frame.row)
    .filter((row): row is number => Number.isInteger(row));
  for (const row of rows) {
    for (let column = 0; column < metadata.grid.columns; column += 1) {
      const name = `${row}:${column}`;
      if (!texture.has(name)) {
        texture.add(name, 0, column * cellWidth, row * cellHeight, cellWidth, cellHeight);
      }
    }
  }
  done.add(marker);
  return true;
}

/** Fila de un `id` declarado en un atlas con filas explícitas. */
export function atlasRowFor(metadata: AtlasMetadata | null, id: string): number | null {
  if (metadata === null) return null;
  const frame = metadata.frames.find((entry) => entry.id === id);
  return frame !== undefined && Number.isInteger(frame.row) ? (frame.row as number) : null;
}

/** Índice de frame de un `id` declarado en los metadatos del atlas. */
export function frameIndexFor(metadata: AtlasMetadata | null, id: string): number | null {
  if (metadata === null) return null;
  const frame = metadata.frames.find((entry) => entry.id === id);
  return frame !== undefined && Number.isInteger(frame.frame) ? (frame.frame as number) : null;
}
