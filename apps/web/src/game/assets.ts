/**
 * Catálogo de assets de ejecución cargados por Phaser.
 *
 * Los PNG y sus metadatos JSON son los recursos reales producidos por
 * `tools/asset-production/produce.mjs`. La escena los pide por clave estable,
 * nunca por ruta dispersa, y conserva el dibujo por geometría como fallback si
 * una textura no carga.
 *
 * Cada `new URL` usa una ruta literal: Vite solo empaqueta como recurso las
 * URLs estáticas. Una ruta construida en tiempo de ejecución apuntaría a
 * `dist/assets/` y produciría un 404 en producción.
 */
export interface GameAssetEntry {
  readonly key: string;
  readonly image: string;
  readonly metadata: string;
  readonly label: string;
}

export const GAME_ASSETS = Object.freeze({
  terrain: Object.freeze({
    key: 'game:terrain',
    image: new URL(
      '../../../../assets/generated/tilesets/caribbean-terrain-v002.png',
      import.meta.url,
    ).href,
    metadata: new URL(
      '../../../../assets/generated/tilesets/caribbean-terrain-v002.json',
      import.meta.url,
    ).href,
    label: 'Terrenos caribeños',
  }),
  props: Object.freeze({
    key: 'game:props',
    image: new URL('../../../../assets/generated/props/urban-props-v002.png', import.meta.url).href,
    metadata: new URL('../../../../assets/generated/props/urban-props-v002.json', import.meta.url)
      .href,
    label: 'Mobiliario urbano',
  }),
  buildings: Object.freeze({
    key: 'game:buildings',
    image: new URL(
      '../../../../assets/generated/buildings/community-prefabs-v002.png',
      import.meta.url,
    ).href,
    metadata: new URL(
      '../../../../assets/generated/buildings/community-prefabs-v002.json',
      import.meta.url,
    ).href,
    label: 'Prefabs compartidos',
  }),
  citizens: Object.freeze({
    key: 'game:citizens',
    image: new URL(
      '../../../../assets/generated/characters/citizens-atlas-v002.png',
      import.meta.url,
    ).href,
    metadata: new URL(
      '../../../../assets/generated/characters/citizens-atlas-v002.json',
      import.meta.url,
    ).href,
    label: 'Ciudadanos animados',
  }),
  vehicles: Object.freeze({
    key: 'game:vehicles',
    image: new URL('../../../../assets/generated/vehicles/vehicles-v001.png', import.meta.url).href,
    metadata: new URL('../../../../assets/generated/vehicles/vehicles-v001.json', import.meta.url)
      .href,
    label: 'Vehículos cubanos',
  }),
}) satisfies Readonly<Record<string, GameAssetEntry>>;

export const GAME_ASSET_LIST: readonly GameAssetEntry[] = Object.freeze(Object.values(GAME_ASSETS));

export function metadataKey(key: string): string {
  return `${key}:meta`;
}
