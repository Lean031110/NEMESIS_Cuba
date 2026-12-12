/**
 * Catálogo de apariencia inicial del personaje.
 *
 * Es la única fuente de claves válidas para la API y para la interfaz. Cada
 * clave es estable y recuperable: la vista previa se dibuja de forma
 * determinista a partir de estos valores, no de imágenes externas.
 *
 * No se añade una clave sin una representación real en la interfaz.
 */

export interface AppearanceOption {
  readonly key: string;
  readonly label: string;
  /** Valor CSS usado por la vista previa; nunca se guarda en el servidor. */
  readonly preview: string;
}

export interface AppearanceCategory {
  readonly id: AppearanceCategoryId;
  readonly label: string;
  readonly options: readonly AppearanceOption[];
}

export type AppearanceCategoryId = 'skin' | 'hairStyle' | 'hairColor' | 'outfit' | 'accessory';

export interface CharacterAppearance {
  readonly skin: string;
  readonly hairStyle: string;
  readonly hairColor: string;
  readonly outfit: string;
  readonly accessory: string;
}

export const APPEARANCE_CATEGORIES: readonly AppearanceCategory[] = Object.freeze([
  {
    id: 'skin',
    label: 'Tono de piel',
    options: [
      { key: 'skin-mamey', label: 'Mamey', preview: '#8a5a3b' },
      { key: 'skin-canela', label: 'Canela', preview: '#b07a52' },
      { key: 'skin-trigueno', label: 'Trigueño', preview: '#c99a72' },
      { key: 'skin-jaguey', label: 'Jagüey', preview: '#e0b894' },
      { key: 'skin-ebano', label: 'Ébano', preview: '#5a3826' },
    ],
  },
  {
    id: 'hairStyle',
    label: 'Peinado',
    options: [
      { key: 'hair-corto', label: 'Corto', preview: 'corto' },
      { key: 'hair-afro', label: 'Afro', preview: 'afro' },
      { key: 'hair-trenzas', label: 'Trenzas', preview: 'trenzas' },
      { key: 'hair-mono', label: 'Mono alto', preview: 'mono' },
      { key: 'hair-rapado', label: 'Rapado', preview: 'rapado' },
    ],
  },
  {
    id: 'hairColor',
    label: 'Color de cabello',
    options: [
      { key: 'haircolor-negro', label: 'Negro', preview: '#1b1410' },
      { key: 'haircolor-castano', label: 'Castaño', preview: '#4a2c1a' },
      { key: 'haircolor-rubio', label: 'Rubio', preview: '#b98b4e' },
      { key: 'haircolor-cano', label: 'Cano', preview: '#cfc9bf' },
      { key: 'haircolor-tinte', label: 'Tinte caribeño', preview: '#8a3d5a' },
    ],
  },
  {
    id: 'outfit',
    label: 'Ropa',
    options: [
      { key: 'outfit-guayabera', label: 'Guayabera', preview: '#e8e1cf' },
      { key: 'outfit-camiseta', label: 'Camiseta', preview: '#3fb8a8' },
      { key: 'outfit-vestido', label: 'Vestido', preview: '#e8764f' },
      { key: 'outfit-uniforme', label: 'Uniforme de trabajo', preview: '#5b7f8c' },
      { key: 'outfit-deportivo', label: 'Ropa deportiva', preview: '#d9a441' },
    ],
  },
  {
    id: 'accessory',
    label: 'Accesorio',
    options: [
      { key: 'accessory-ninguno', label: 'Ninguno', preview: 'ninguno' },
      { key: 'accessory-gorra', label: 'Gorra', preview: 'gorra' },
      { key: 'accessory-espejuelos', label: 'Espejuelos', preview: 'espejuelos' },
      { key: 'accessory-panuelo', label: 'Pañuelo', preview: 'panuelo' },
    ],
  },
]);

export const DEFAULT_APPEARANCE: CharacterAppearance = Object.freeze({
  skin: 'skin-canela',
  hairStyle: 'hair-corto',
  hairColor: 'haircolor-negro',
  outfit: 'outfit-camiseta',
  accessory: 'accessory-ninguno',
});

const OPTIONS_BY_CATEGORY = new Map<AppearanceCategoryId, ReadonlySet<string>>(
  APPEARANCE_CATEGORIES.map((category) => [
    category.id,
    new Set(category.options.map((option) => option.key)),
  ]),
);

export function isAppearanceOption(category: AppearanceCategoryId, key: unknown): boolean {
  return typeof key === 'string' && (OPTIONS_BY_CATEGORY.get(category)?.has(key) ?? false);
}

export type AppearanceValidation =
  | { readonly ok: true; readonly appearance: CharacterAppearance }
  | {
      readonly ok: false;
      readonly field: AppearanceCategoryId;
      readonly reason: 'invalid_option';
    };

export function validateAppearance(input: unknown): AppearanceValidation {
  const source =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const appearance = {} as Record<AppearanceCategoryId, string>;
  for (const category of APPEARANCE_CATEGORIES) {
    const value = source[category.id];
    if (!isAppearanceOption(category.id, value)) {
      return { ok: false, field: category.id, reason: 'invalid_option' };
    }
    appearance[category.id] = value as string;
  }
  return { ok: true, appearance: appearance as unknown as CharacterAppearance };
}

export function appearanceOption(
  category: AppearanceCategoryId,
  key: string,
): AppearanceOption | null {
  return (
    APPEARANCE_CATEGORIES.find((entry) => entry.id === category)?.options.find(
      (option) => option.key === key,
    ) ?? null
  );
}
