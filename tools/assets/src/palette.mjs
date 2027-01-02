/**
 * Paleta provisional del mundo para generación de placeholders.
 *
 * ADVERTENCIA DE GOBERNANZA: esta paleta NO es la paleta final aprobada del
 * producto. Doc 24 §3 describe la dirección («turquesa/azul profundo,
 * vegetación palma/botella/lima, arquitectura crema, coral, ocre…») y el
 * parámetro `ART-001` está PENDING_OWNER en
 * `docs/status/44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md`. Los valores de este
 * archivo son TEST_ONLY: sirven para generar placeholders deterministas y para
 * avisar de desviaciones, nunca para aprobar arte.
 *
 * Los colores de UI no viven aquí: la autoridad visual de la interfaz es
 * `packages/design-system/tokens.css` y no se mezcla con el renderizado.
 */

export const WORLD_PALETTE_STATUS = 'provisional-test-only';

/** Familias cromáticas descritas en doc 24 §3. */
export const WORLD_PALETTE = Object.freeze({
  turquoise: ['#1f5f6b', '#2e7f8c', '#3fa3ad', '#6cc6c9'],
  deepBlue: ['#132238', '#1c3550', '#274b6d', '#35668f'],
  vegetation: ['#22401f', '#2f5a28', '#3f7d3b', '#5a9a44', '#7fb069', '#a8c96b'],
  cream: ['#efe3c8', '#f5e6c8', '#d9c7a3', '#b9a184'],
  coral: ['#8c3a2e', '#b4473f', '#d06a5a', '#e08a72'],
  ochre: ['#7a5320', '#9b6a1f', '#c28a3b', '#d9b44a'],
  indigo: ['#232c4a', '#33406b', '#4a5b8c'],
  terracotta: ['#6d3a27', '#8a4a33', '#a35b3f', '#c07a52'],
  colonialPink: ['#b57a72', '#d19a90', '#e3b8ad'],
  shadowPetrol: ['#0f1c22', '#172a33', '#203a45'],
  shadowViolet: ['#2a2438', '#3a324c', '#4e4460'],
  wine: ['#5a1f2a', '#7d2b3a', '#a13b4c'],
  agedGold: ['#8a6a24', '#b08a33', '#d0ab4f'],
  soil: ['#3d3326', '#5b4a35', '#6d5a41', '#8a7452'],
  sand: ['#b9a179', '#d9c39a', '#e7d7b8'],
  water: ['#1d4f66', '#2e6f8e', '#4a90a8', '#7fb6c4'],
  asphalt: ['#1b1f24', '#252a31', '#2b2f35', '#3a4048'],
  stone: ['#6d6a63', '#8b877e', '#a8a49a', '#c4c0b6'],
  nightIndigo: ['#0b1020', '#141d33', '#1f2b4a', '#2c3b5e'],
  warmWindow: ['#f5c76b', '#f7d9a0', '#ffe7bf', '#ffd08a'],
  white: ['#f6f1e5', '#e7f0e7', '#ffffff'],
});

/** Lista plana de colores permitidos, en hexadecimal. */
export function paletteColors(palette = WORLD_PALETTE) {
  return Object.values(palette).flat();
}

/**
 * Color de una familia con índice comprobado.
 *
 * `WORLD_PALETTE.familia[n]` fuera de rango devolvía `undefined`, que
 * `hexToRgb` convertía en negro sin avisar. Aquí falla al cargar el módulo.
 */
export function worldColor(family, index) {
  const colors = WORLD_PALETTE[family];
  if (!Array.isArray(colors)) throw new Error(`familia de paleta desconocida: ${family}`);
  const color = colors[index];
  if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
    throw new Error(`color fuera de rango: ${family}[${index}]`);
  }
  return color;
}

export function hexToRgb(hex) {
  const text = String(hex).replace('#', '');
  const value = Number.parseInt(text, 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

export function rgbToHex(rgb) {
  return `#${rgb
    .slice(0, 3)
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * Comprueba si los colores de una imagen pertenecen a la paleta provisional.
 *
 * Es un aviso, no un rechazo: la aprobación artística es humana y la paleta
 * final sigue pendiente (`ART-001`). Se compara con tolerancia porque una
 * entrega puede venir con ruido de compresión previo.
 */
export function compareToPalette(colorStats, options = {}) {
  const tolerance = options.tolerance ?? 18;
  const palette = paletteColors().map(hexToRgb);
  const total = colorStats.length;
  if (total === 0) return { checked: false, total: 0, offPalette: 0 };
  let offPalette = 0;
  for (const color of colorStats) {
    if (color.a === 0) continue;
    const near = palette.some(
      (entry) =>
        Math.abs(entry[0] - color.r) <= tolerance &&
        Math.abs(entry[1] - color.g) <= tolerance &&
        Math.abs(entry[2] - color.b) <= tolerance,
    );
    if (!near) offPalette += 1;
  }
  return { checked: true, total, offPalette, tolerance };
}
