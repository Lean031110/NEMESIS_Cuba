/**
 * Catálogo de assets de ejecución cargados por Phaser.
 *
 * Los PNG y sus metadatos JSON son los recursos reales producidos por
 * `tools/asset-production/produce.mjs`. La escena los pide por clave estable,
 * nunca por ruta dispersa, y conserva el dibujo por geometría como fallback si
 * una textura no carga.
 *
 * Los recursos se agrupan por uso para cargarlos de forma perezosa:
 * - `world`: barrio exterior (terreno, props, edificios, ciudadanos, vehículos,
 *   efectos ambientales e iconos de puerta en la escena).
 * - `interior`: muebles de interiores. Solo se piden al entrar en un edificio y
 *   se liberan al salir, de modo que el arranque del barrio no carga mobiliario
 *   que el jugador quizá no use.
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
      '../../../../assets/generated/characters/citizens-atlas-core-v002.png',
      import.meta.url,
    ).href,
    metadata: new URL(
      '../../../../assets/generated/characters/citizens-atlas-core-v002.json',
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
  effects: Object.freeze({
    key: 'game:effects',
    image: new URL('../../../../assets/generated/effects/ambient-fx-core-v001.png', import.meta.url)
      .href,
    metadata: new URL(
      '../../../../assets/generated/effects/ambient-fx-core-v001.json',
      import.meta.url,
    ).href,
    label: 'Efectos ambientales',
  }),
  icons: Object.freeze({
    key: 'game:icons',
    image: new URL('../../../../assets/generated/ui/icons-world-v001.png', import.meta.url).href,
    metadata: new URL('../../../../assets/generated/ui/icons-world-v001.json', import.meta.url)
      .href,
    label: 'Iconos de escena',
  }),
  interiors: Object.freeze({
    key: 'game:interiors',
    image: new URL(
      '../../../../assets/generated/interiors/furniture-atlas-v001.png',
      import.meta.url,
    ).href,
    metadata: new URL(
      '../../../../assets/generated/interiors/furniture-atlas-v001.json',
      import.meta.url,
    ).href,
    label: 'Mobiliario de interiores',
  }),
}) satisfies Readonly<Record<string, GameAssetEntry>>;

/** Grupo del barrio exterior; es lo único que se pide al abrir `/juego`. */
export const GAME_ASSET_LIST: readonly GameAssetEntry[] = Object.freeze([
  GAME_ASSETS.terrain,
  GAME_ASSETS.props,
  GAME_ASSETS.buildings,
  GAME_ASSETS.citizens,
  GAME_ASSETS.vehicles,
  GAME_ASSETS.effects,
  GAME_ASSETS.icons,
]);

/** Grupo perezoso de interiores: se carga al entrar y se libera al salir. */
export const INTERIOR_ASSET_LIST: readonly GameAssetEntry[] = Object.freeze([
  GAME_ASSETS.interiors,
]);

export const ALL_GAME_ASSET_LIST: readonly GameAssetEntry[] = Object.freeze([
  ...GAME_ASSET_LIST,
  ...INTERIOR_ASSET_LIST,
]);

export function metadataKey(key: string): string {
  return `${key}:meta`;
}
