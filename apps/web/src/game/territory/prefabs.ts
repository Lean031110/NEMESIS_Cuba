/**
 * Prefabs visuales compartidos a escala nacional (VIS-001).
 *
 * Un mismo arquetipo usa el mismo prefab en todas las provincias: el banco de
 * Camagüey se dibuja igual que el de La Habana. La diferencia local se expresa
 * con datos (nombre, servicios, estado), nunca con una fachada provincial.
 *
 * Los componentes de juego piden el prefab por `prefabFor(archetype)`, no por
 * nombre de archivo. Sustituir un sprite más adelante no obliga a reescribir
 * las escenas.
 */
import type Phaser from 'phaser';
import {
  PREFAB_BY_ARCHETYPE as CONTRACT_PREFAB_BY_ARCHETYPE,
  HOUSING_VISUAL_PROFILES,
  type ArchetypeId,
  type ArchetypePrefabId,
  type HousingPrefabId,
  type HousingVisualTier,
} from './sceneModel';

export type PrefabId = ArchetypePrefabId;
export const PREFAB_BY_ARCHETYPE = CONTRACT_PREFAB_BY_ARCHETYPE;

export function prefabFor(archetype: ArchetypeId): PrefabId {
  return PREFAB_BY_ARCHETYPE[archetype];
}

/**
 * Resolución tipada de los cinco perfiles residenciales VIS-001.
 *
 * Cada categoría tiene un prefab registrado, una huella y una plantilla de
 * interior. Mientras no exista arte aprobado, el dibujo es un placeholder de
 * código con estado `draft`; no se presenta como fachada final.
 */
export interface HousingPrefabResolution {
  readonly tier: HousingVisualTier;
  readonly prefabId: HousingPrefabId;
  readonly footprintId: string;
  readonly interiorTemplateId: string;
  readonly archetype: ArchetypeId;
  readonly width: number;
  readonly height: number;
}

export function housingPrefabFor(tier: HousingVisualTier): HousingPrefabResolution {
  const profile = HOUSING_VISUAL_PROFILES[tier];
  return Object.freeze({
    tier: profile.housingVisualTier,
    prefabId: profile.visualPrefabId,
    footprintId: profile.footprintId,
    interiorTemplateId: profile.interiorTemplateId,
    archetype: profile.archetype,
    width: profile.placementRules.width,
    height: profile.placementRules.height,
  });
}

/** Color del placeholder por categoría; la fachada sigue siendo una por categoría. */
export const HOUSING_PREFAB_COLORS: Readonly<Record<HousingVisualTier, number>> = Object.freeze({
  ECONOMY: 0xc98f6a,
  STANDARD: 0xd58b72,
  FAMILY: 0xcf9b84,
  UPPER: 0xd9ac90,
  LUXURY: 0xe0bd9e,
});

export function drawHousingPrefab(
  g: Phaser.GameObjects.Graphics,
  tier: HousingVisualTier,
  rect: PixelRect,
): void {
  const profile = HOUSING_VISUAL_PROFILES[tier];
  drawPrefab(g, profile.archetype, rect);
  // Banda de categoría: identifica la fachada compartida sin personificarla.
  g.fillStyle(HOUSING_PREFAB_COLORS[tier], 0.85).fillRect(rect.x, rect.y + 7, rect.width, 3);
}

/** Color de referencia del arquetipo, común a todo el país. */
export const PREFAB_COLORS: Readonly<Record<ArchetypeId, number>> = Object.freeze({
  bodega: 0xe8a33d,
  cadeca: 0xd9b44a,
  consultorio: 0x5bb7c9,
  escuela: 0xc38b4f,
  parque: 0x6f9a57,
  mercado: 0xd06a5a,
  casa: 0xd58b72,
  delegacion: 0x7f8fa6,
  banco: 0x6d8fb8,
  hospital: 0xe4e6e8,
  farmacia: 0x62a86b,
  postal: 0x4d7fae,
  restaurante: 0xc46a45,
  cafeteria: 0xa8785a,
  transporte: 0x7d8a8f,
});

export interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Dibuja la estructura del arquetipo. Solo hay una implementación por arquetipo. */
export function drawPrefab(
  g: Phaser.GameObjects.Graphics,
  archetype: ArchetypeId,
  rect: PixelRect,
): void {
  const { x, y, width: w, height: h } = rect;
  const base = PREFAB_COLORS[archetype];
  const trim = 0xf5e6c8;
  const roof = 0x7b3f2d;

  g.fillStyle(0x1a1410, 0.45).fillEllipse(x + w / 2, y + h + 3, w + 10, 8);
  g.fillStyle(base, 1).fillRect(x, y + 5, w, h - 5);
  g.fillStyle(trim, 0.85).fillRect(x, y + 5, w, 2);
  g.fillStyle(0x2d1f17, 0.8).fillRect(x - 4, y, w + 8, 6);
  g.fillStyle(roof, 1).fillRect(x - 4, y, w + 8, 4);
  // Tanque de agua y antena: silueta reconocible de azotea cubana.
  g.fillStyle(0x3b3f45, 1).fillRect(x + w - 16, y - 5, 5, 5);
  g.fillStyle(0x2c2924, 1).fillRect(x + 5, y - 4, 1, 6);
  g.fillStyle(0xb4473f, 0.9).fillRect(x + 2, y - 6, 7, 2);

  // Relieve, zócalo y vanos dentro de la huella del prefab compartido.
  if (w >= 64 && h >= 60) {
    g.fillStyle(0x2d1f17, 0.18).fillRect(x + w - 6, y + 6, 6, h - 6);
    g.fillStyle(roof, 0.35).fillRect(x, y + h - 6, w, 6);
    g.fillStyle(0x2d1f17, 0.18).fillRect(x, y + 7, w, 6);
    const center = x + Math.floor(w / 2);
    g.fillStyle(trim, 1).fillRect(center - 12, y + h - 36, 24, 36);
    g.fillStyle(roof, 1).fillRect(center - 10, y + h - 34, 20, 34);
    g.fillStyle(0x2d1f17, 1).fillRect(center - 1, y + h - 34, 2, 34);
    g.fillStyle(trim, 1).fillRect(center + 3, y + h - 15, 2, 2);
    for (const offset of [-1, 1]) {
      const left = center + offset * Math.floor(w / 4) - 9;
      g.fillStyle(trim, 1).fillRect(left - 2, y + h - 35, 22, 22);
      g.fillStyle(0x3e6c72, 1).fillRect(left, y + h - 33, 18, 18);
      for (let row = 0; row < 4; row++)
        g.fillStyle(0x9bc7cd, 0.65).fillRect(left, y + h - 32 + row * 4, 18, 2);
      g.fillStyle(roof, 1).fillRect(left + 8, y + h - 33, 2, 18);
    }
  }
  switch (archetype) {
    case 'bodega': {
      g.fillStyle(0xf6f1e5, 1).fillRect(x + 4, y + 10, w - 8, 7);
      for (let i = 0; i < 8; i += 1) {
        g.fillStyle(i % 2 === 0 ? 0xd94d3f : 0xf4e6c8, 1).fillRect(
          x + 5 + i * ((w - 10) / 8),
          y + 9,
          (w - 10) / 8,
          4,
        );
      }
      g.fillStyle(0x5b3824, 1).fillRect(x + 6, y + h - 16, 10, 16);
      g.fillStyle(0x6d7f8d, 1).fillRect(x + w - 19, y + 13, 11, 9);
      g.lineStyle(1, 0xf2d18b, 0.7).strokeRect(x + w - 19, y + 13, 11, 9);
      g.fillStyle(0xe8dcc3, 1).fillRect(x + w / 2 - 12, y + h - 12, 24, 5);
      break;
    }
    case 'escuela': {
      g.fillStyle(0x9f6a3a, 1).fillRect(x + 2, y + h - 9, w - 4, 9);
      for (let i = 0; i < 4; i += 1) {
        g.fillStyle(0xe9d6b2, 1).fillRect(x + 7 + i * ((w - 14) / 4), y + 12, 3, h - 22);
      }
      g.fillStyle(0x7c8a96, 1).fillTriangle(x + w / 2 - 10, y, x + w / 2, y - 7, x + w / 2 + 10, y);
      g.fillStyle(0xd9b44a, 1).fillRect(x + w / 2 + 13, y + 2, 2, 13);
      g.fillStyle(0xc84a3c, 1).fillRect(x + w / 2 + 15, y + 2, 8, 5);
      break;
    }
    case 'consultorio': {
      g.fillStyle(0xe7f0e7, 0.95).fillRect(x + w / 2 - 2, y + 12, 4, 10);
      g.fillRect(x + w / 2 - 7, y + 15, 14, 4);
      g.fillStyle(0x3e6c72, 1).fillRect(x + 5, y + 25, w - 10, 2);
      g.fillStyle(0x5e7f86, 1).fillRect(x + 7, y + h - 14, 10, 14);
      g.fillStyle(0x9bc7cd, 1).fillRect(x + w - 20, y + 12, 12, 8);
      break;
    }
    case 'mercado': {
      for (let i = 0; i < 4; i += 1) {
        const stallX = x + 4 + i * ((w - 8) / 4);
        g.fillStyle(i % 2 === 0 ? 0xd9b44a : 0xb4473f, 1).fillRect(stallX, y + 8, (w - 8) / 4, 4);
        g.fillStyle(0x7b4b2d, 1).fillRect(stallX + 2, y + 12, 2, 9);
        g.fillStyle(0x5d8b46, 1).fillCircle(stallX + 8, y + 13, 3);
      }
      g.fillStyle(0x6d4d32, 1).fillRect(x + 3, y + h - 8, w - 6, 8);
      break;
    }
    case 'delegacion': {
      g.fillStyle(0xd8d1c2, 1).fillRect(x + 4, y + 12, w - 8, 5);
      for (let i = 0; i < 3; i += 1) {
        g.fillStyle(0xe9e2d4, 1).fillRect(x + 8 + i * ((w - 16) / 3), y + 13, 4, h - 22);
      }
      g.fillStyle(0x435a7a, 1).fillRect(x + w / 2 - 2, y - 1, 2, 14);
      g.fillStyle(0xd64545, 1).fillRect(x + w / 2, y, 9, 6);
      g.fillStyle(0x8a3b2f, 1).fillRect(x + 6, y + h - 13, 10, 13);
      break;
    }
    case 'banco': {
      // Fachada única del banco nacional: columnas, cornisa y rótulo.
      g.fillStyle(0xe4e6e8, 1).fillRect(x + 4, y + 12, w - 8, 5);
      for (let i = 0; i < 4; i += 1) {
        g.fillStyle(0xf1f2f3, 1).fillRect(x + 8 + i * ((w - 16) / 4), y + 13, 4, h - 22);
      }
      g.fillStyle(0x2f5f8f, 1).fillRect(x + w / 2 - 12, y + 19, 24, 5);
      g.fillStyle(0xd7b047, 1).fillRect(x + w / 2 - 14, y + 18, 28, 1);
      g.fillStyle(0x55606c, 1).fillRect(x + 6, y + h - 14, 12, 14);
      g.fillStyle(0x8fa6bd, 1).fillRect(x + w - 22, y + 18, 14, 9);
      break;
    }
    case 'cadeca': {
      g.fillStyle(0xf6f1e5, 1).fillRect(x + 5, y + 9, w - 10, 6);
      g.fillStyle(0x9b6a1f, 1).fillRect(x + 8, y + 16, 10, 3);
      g.fillTriangle(x + 19, y + 14, x + 25, y + 19, x + 19, y + 24);
      g.fillStyle(0x9b6a1f, 1).fillRect(x + w - 18, y + 16, 10, 3);
      g.fillTriangle(x + w - 9, y + 14, x + w - 15, y + 19, x + w - 9, y + 24);
      g.fillStyle(0x6d4d32, 1).fillRect(x + 6, y + h - 14, 10, 14);
      break;
    }
    case 'hospital': {
      g.fillStyle(0xb4473f, 1).fillRect(x + 4, y + 11, w - 8, 4);
      g.fillStyle(0xc84a3c, 1).fillRect(x + w / 2 - 2, y + 15, 4, 12);
      g.fillRect(x + w / 2 - 7, y + 19, 14, 4);
      g.fillStyle(0x8a9aa6, 1).fillRect(x + 7, y + h - 16, 12, 16);
      g.fillStyle(0xd9e4ea, 1).fillRect(x + w - 22, y + 16, 12, 8);
      break;
    }
    case 'farmacia': {
      g.fillStyle(0xf2f7f2, 1).fillRect(x + 5, y + 9, w - 10, 5);
      g.fillStyle(0x3f7d3b, 1).fillRect(x + w / 2 - 2, y + 16, 4, 11);
      g.fillRect(x + w / 2 - 7, y + 19, 14, 4);
      g.fillStyle(0x4f6b3f, 1).fillRect(x + 7, y + h - 14, 11, 14);
      break;
    }
    case 'postal': {
      g.fillStyle(0xf4f1e6, 1).fillRect(x + 6, y + 11, w - 12, 9);
      g.lineStyle(1, 0x4d7fae, 0.9).strokeRect(x + 6, y + 11, w - 12, 9);
      g.lineBetween(x + 6, y + 11, x + w / 2, y + 17);
      g.lineBetween(x + w - 6, y + 11, x + w / 2, y + 17);
      g.fillStyle(0x6d4d32, 1).fillRect(x + 7, y + h - 14, 10, 14);
      break;
    }
    case 'restaurante': {
      for (let i = 0; i < 5; i += 1) {
        g.fillStyle(i % 2 === 0 ? 0xf4e6c8 : 0xb4473f, 1).fillRect(
          x + 4 + i * ((w - 8) / 5),
          y + 9,
          (w - 8) / 5,
          5,
        );
      }
      g.fillStyle(0xf6f1e5, 1).fillRect(x + w / 2 - 10, y + 16, 20, 5);
      g.fillStyle(0x5b3824, 1).fillRect(x + 7, y + h - 15, 11, 15);
      g.fillStyle(0x3f6d4a, 1).fillRect(x + w - 20, y + 18, 12, 8);
      break;
    }
    case 'cafeteria': {
      g.fillStyle(0x7b4b2d, 1).fillRect(x + 4, y + 9, w - 8, 4);
      g.fillStyle(0xf4e6c8, 1).fillRect(x + w / 2 - 10, y + 15, 20, 4);
      g.fillStyle(0x6d4d32, 1).fillRect(x + 6, y + h - 14, 10, 14);
      g.fillStyle(0xe7d7b8, 1).fillRect(x + w - 22, y + 16, 12, 7);
      break;
    }
    case 'transporte': {
      g.fillStyle(0x3b4a52, 1).fillRect(x + 4, y + 10, w - 8, h - 18);
      g.fillStyle(0x9bc7cd, 1).fillRect(x + 8, y + 14, w - 16, 8);
      g.fillStyle(0xd9b44a, 1).fillRect(x + w / 2 - 9, y + h - 15, 18, 6);
      g.fillStyle(0xe7d7b8, 1).fillRect(x + 5, y + 26, w - 10, 2);
      break;
    }
    case 'parque': {
      drawParkPrefab(g, rect);
      break;
    }
    case 'casa':
    default: {
      g.fillStyle(0x9e4f3b, 1).fillTriangle(x - 4, y + 6, x + w / 2, y - 6, x + w + 4, y + 6);
      for (let i = 0; i < 4; i += 1) {
        g.fillStyle(0xb65d44, 1).fillRect(x + 3 + i * ((w - 6) / 4), y - 1, (w - 6) / 4 - 1, 4);
      }
      g.fillStyle(0x5b3824, 1).fillRect(x + w / 2 - 6, y + h - 15, 12, 15);
      g.fillStyle(0xf5c76b, 1).fillRect(x + 8, y + 14, 10, 8);
      g.fillRect(x + w - 18, y + 14, 10, 8);
      g.lineStyle(1, 0x3d2a1e, 1).strokeRect(x + 8, y + 14, 10, 8);
      g.strokeRect(x + w - 18, y + 14, 10, 8);
      g.fillStyle(0x8f6b4f, 1).fillRect(x + 5, y + 28, w - 10, 2);
      g.fillStyle(0xd7b184, 1).fillRect(x + 5, y + 30, w - 10, 2);
      break;
    }
  }

  if (
    archetype === 'consultorio' ||
    archetype === 'escuela' ||
    archetype === 'delegacion' ||
    archetype === 'hospital'
  ) {
    g.fillStyle(0x26333a, 1);
    for (let i = 0; i < 3; i += 1) {
      g.fillRect(x + 8 + i * ((w - 16) / 3), y + h - 23, 8, 7);
    }
  }
}

/** Parque compartido: bancos, glorieta y vegetación. */
export function drawParkPrefab(g: Phaser.GameObjects.Graphics, rect: PixelRect): void {
  const { x, y, width: w, height: h } = rect;
  g.fillStyle(0x4f6d3b, 1).fillRoundedRect(x, y, w, h, 6);
  g.fillStyle(0xd6bd8a, 0.8).fillRect(x + w / 2 - 4, y + h / 2 - 2, w / 2 + 2, 4);
  g.fillRect(x + w / 2 - 2, y + 4, 4, h - 8);
  g.fillStyle(0x7fb069, 0.9).fillCircle(x + 8, y + 6, 7);
  g.fillCircle(x + w - 10, y + h - 9, 6);
  g.fillCircle(x + 16, y + h - 7, 5);
  g.fillStyle(0x9ccf8f, 0.8).fillCircle(x + w - 10, y + 6, 4);
  g.fillStyle(0xd8e6e8, 0.9).fillCircle(x + w / 2, y + h / 2, 8);
  g.fillStyle(0x74b3c4, 1).fillCircle(x + w / 2, y + h / 2, 5);
  g.fillStyle(0x8b5e3c, 1).fillRect(x + 6, y + h / 2 - 8, 8, 2);
  g.fillRect(x + w - 20, y + h / 2 + 7, 8, 2);
  g.fillRect(x + 8, y + h / 2 - 6, 2, 5);
  g.fillRect(x + w - 12, y + h / 2 + 9, 2, 5);
}
