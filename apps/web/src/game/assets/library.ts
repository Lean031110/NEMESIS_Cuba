/**
 * Acceso tipado a la biblioteca de recursos generada por `tools/assets`.
 *
 * El JSON lo produce `npm run assets:sync`; nunca se edita a mano. Este módulo
 * no decide qué arte existe: solo lee el manifiesto, comprueba su forma y evita
 * que un id duplicado o una entrada incompleta llegue al motor.
 *
 * Regla de autoridad: el registro de arte decide apariencia, no simulación. Las
 * colisiones, el movimiento y la economía siguen en el servidor y en
 * `@nemesis/domain`.
 */
import rawLibrary from './data/asset-library.json';

export const ASSET_LIBRARY_FORMAT = 'nemesis.asset-library/1';

export type AssetCategory =
  | 'terrain'
  | 'vegetation'
  | 'building'
  | 'prop'
  | 'vehicle'
  | 'character'
  | 'ui'
  | 'fx'
  | 'animation';

export type AssetTexture =
  | { readonly type: 'code-drawn'; readonly key: string }
  | { readonly type: 'image'; readonly path: string | null }
  | { readonly type: 'atlas'; readonly path: string; readonly frames: readonly string[] };

export interface AssetLibraryEntry {
  readonly assetId: string;
  readonly name: string;
  readonly category: AssetCategory;
  readonly review: 'approved' | 'integrated';
  readonly texture: AssetTexture;
  readonly anchor: readonly [number, number] | null;
  readonly anchorRule: 'none' | 'bottom-center' | 'top-left' | 'center' | 'pending' | null;
  readonly footprint: readonly [number, number] | null;
  readonly variants: readonly string[];
  readonly animations: readonly string[];
  readonly dependencies: readonly string[];
}

export interface AssetLibrary {
  readonly format: string;
  readonly contentVersion: string;
  readonly contentHash: string;
  readonly entries: readonly AssetLibraryEntry[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Acepta solo lo que el motor sabe dibujar; devuelve los problemas encontrados. */
export function parseAssetLibrary(value: unknown): {
  ok: boolean;
  library: AssetLibrary | null;
  problems: string[];
} {
  const problems: string[] = [];
  if (!isRecord(value))
    return { ok: false, library: null, problems: ['el manifiesto no es un objeto'] };
  if (value.format !== ASSET_LIBRARY_FORMAT) {
    problems.push(`format debe ser ${ASSET_LIBRARY_FORMAT}`);
  }
  if (typeof value.contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(value.contentHash)) {
    problems.push('contentHash inválido');
  }
  if (!Array.isArray(value.entries)) {
    return { ok: false, library: null, problems: [...problems, 'entries debe ser una lista'] };
  }
  const ids = new Set<string>();
  for (const [index, entry] of value.entries.entries()) {
    if (!isRecord(entry) || typeof entry.assetId !== 'string') {
      problems.push(`entries[${index}] sin assetId`);
      continue;
    }
    if (ids.has(entry.assetId)) problems.push(`assetId duplicado: ${entry.assetId}`);
    ids.add(entry.assetId);
    if (entry.review !== 'approved' && entry.review !== 'integrated') {
      problems.push(`${entry.assetId}: review debe ser approved o integrated`);
    }
    if (!isRecord(entry.texture) || typeof entry.texture.type !== 'string') {
      problems.push(`${entry.assetId}: textura inválida`);
    }
  }
  if (problems.length > 0) return { ok: false, library: null, problems };
  return { ok: true, library: value as unknown as AssetLibrary, problems };
}

const parsed = parseAssetLibrary(rawLibrary);
if (!parsed.ok || parsed.library === null) {
  throw new Error(`biblioteca de recursos inválida: ${parsed.problems.join('; ')}`);
}

export const ASSET_LIBRARY: AssetLibrary = parsed.library;

const byId = new Map(ASSET_LIBRARY.entries.map((entry) => [entry.assetId, entry]));

export function assetEntry(assetId: string): AssetLibraryEntry | null {
  return byId.get(assetId) ?? null;
}

export function entriesByCategory(category: AssetCategory): readonly AssetLibraryEntry[] {
  return ASSET_LIBRARY.entries.filter((entry) => entry.category === category);
}

/** Ids que el motor puede resolver hoy (todos los de la biblioteca derivada). */
export function integratedAssetIds(): readonly string[] {
  return ASSET_LIBRARY.entries.map((entry) => entry.assetId);
}

/**
 * Prefab de dominio asociado a un assetId de edificio.
 *
 * El registro no inventa huellas: si un recurso no declara `footprint`, la
 * colocación sigue viniendo de `@nemesis/domain` y este módulo no la sustituye.
 */
export function prefabFootprint(assetId: string): readonly [number, number] | null {
  return assetEntry(assetId)?.footprint ?? null;
}
