/**
 * Escena del primer barrio jugable.
 *
 * Dibuja la geometría autoritativa de `@nemesis/domain` y representa a los NPC
 * con la posición, actividad y nombre que confirma el servidor. El cliente no
 * calcula posiciones, rutinas ni colisiones: solo interpola visualmente la
 * posición confirmada y reproduce una animación de reposo.
 */
import Phaser from 'phaser';
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import type { NpcView } from '../api/types';
import type { AuthoritativeMovementClient, MovementDirection } from './movementClient';

const SCALE = 0.04;
const INTENT_INTERVAL_MS = 180;
const ROAD = 0x252a31;
const SIDEWALK = 0x8b7c68;
const GROUND = 0x3d3326;
const SAND = 0x5b4a35;

const PLACE_COLORS: Record<string, number> = {
  bodega: 0xe8a33d,
  consultorio: 0x5bb7c9,
  escuela: 0xc38b4f,
  parque: 0x6f9a57,
  mercado: 0xd06a5a,
  casa: 0xd58b72,
  delegacion: 0x7f8fa6,
};

interface NpcSprite {
  readonly container: Phaser.GameObjects.Container;
  readonly label: Phaser.GameObjects.Text;
  readonly activity: Phaser.GameObjects.Text;
  readonly halo: Phaser.GameObjects.Arc;
  npcId: string;
}

function colorForNpc(index: number): number {
  return [0xe06b4f, 0x4f9ad6, 0x7cb342, 0xc28a3b, 0x9b6bc3, 0xd05b8f][index % 6] ?? 0xe06b4f;
}

export class NeighborhoodScene extends Phaser.Scene {
  readonly #client: AuthoritativeMovementClient;
  readonly #isActive: () => boolean;
  readonly #onSelect: (npc: NpcView | null) => void;
  #player?: Phaser.GameObjects.Container;
  #playerHalo?: Phaser.GameObjects.Ellipse;
  #status?: Phaser.GameObjects.Text;
  #keys?: Record<MovementDirection, Phaser.Input.Keyboard.Key[]>;
  #lastIntent = 0;
  #npcs: readonly NpcView[] = [];
  #npcSprites = new Map<string, NpcSprite>();
  #selectedNpcId: string | null = null;

  constructor(
    client: AuthoritativeMovementClient,
    isActive: () => boolean = () => true,
    onSelect: (npc: NpcView | null) => void = () => undefined,
    npcs: readonly NpcView[] = [],
  ) {
    super('Neighborhood');
    this.#client = client;
    this.#isActive = isActive;
    this.#onSelect = onSelect;
    this.#npcs = npcs;
  }

  create(): void {
    const width = FIRST_NEIGHBORHOOD.width * SCALE;
    const height = FIRST_NEIGHBORHOOD.height * SCALE;
    this.cameras.main.setBackgroundColor('#16120f');

    this.#drawGround(width, height);
    this.#drawRoads(width, height);
    this.#drawParks();
    this.#drawBuildings();
    this.#drawStreetFurniture();
    this.#drawPlaces();

    this.add
      .text(8, 8, 'BARRIO PRIMER ENCUENTRO · FICTICIO · TEST_ONLY', {
        fontFamily: 'monospace',
        fontSize: '18px',
        color: '#ffe7bf',
        backgroundColor: '#1b1209dd',
        padding: { x: 5, y: 3 },
      })
      .setDepth(30);

    this.#status = this.add
      .text(8, height - 22, 'sin posición confirmada', {
        fontFamily: 'monospace',
        fontSize: '18px',
        color: '#fbbf24',
        backgroundColor: '#1b1209dd',
        padding: { x: 5, y: 3 },
      })
      .setDepth(30);

    this.#player = this.#createCharacter(
      FIRST_NEIGHBORHOOD.spawn.x * SCALE,
      FIRST_NEIGHBORHOOD.spawn.y * SCALE,
      0xf97316,
      'Tú',
      'Tu personaje',
    );
    this.#player.setDepth(22);
    this.#playerHalo = this.add
      .ellipse(
        FIRST_NEIGHBORHOOD.spawn.x * SCALE,
        FIRST_NEIGHBORHOOD.spawn.y * SCALE + 9,
        18,
        7,
        0xffedd5,
        0.25,
      )
      .setDepth(21);

    for (const npc of this.#npcs) this.#upsertNpc(npc);

    const keyboard = this.input.keyboard;
    if (keyboard === null) return;
    this.#keys = {
      north: [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      ],
      south: [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      ],
      east: [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      ],
      west: [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      ],
    };
  }

  setNpcs(npcs: readonly NpcView[]): void {
    this.#npcs = npcs;
    // React puede entregar la lista antes de que Phaser ejecute `create()`.
    if (this.add === undefined) return;
    const seen = new Set<string>();
    npcs.forEach((npc, index) => {
      seen.add(npc.npcId);
      this.#upsertNpc(npc, index);
    });
    for (const [npcId, sprite] of this.#npcSprites) {
      if (!seen.has(npcId)) {
        sprite.container.destroy(true);
        this.#npcSprites.delete(npcId);
      }
    }
    if (this.#selectedNpcId !== null && !seen.has(this.#selectedNpcId)) {
      this.#selectedNpcId = null;
      this.#onSelect(null);
    }
  }

  #drawGround(width: number, height: number): void {
    const ground = this.add.graphics().setDepth(0);
    ground.fillStyle(GROUND, 1).fillRect(0, 0, width, height);
    ground.fillStyle(SAND, 1).fillRect(0, 0, width, 10);
    for (let y = 0; y < height; y += 24) {
      ground.fillStyle(0x4a3d2c, 0.18).fillRect(0, y, width, 1);
    }
    for (const obstacle of FIRST_NEIGHBORHOOD.obstacles) {
      ground
        .fillStyle(SIDEWALK, 0.5)
        .fillRoundedRect(
          obstacle.x * SCALE - 7,
          obstacle.y * SCALE - 7,
          obstacle.width * SCALE + 14,
          obstacle.height * SCALE + 14,
          3,
        );
    }
  }

  #drawRoads(width: number, height: number): void {
    const roads = this.add.graphics().setDepth(1);
    const avenueY = 7_150 * SCALE;
    const avenueH = 880 * SCALE;
    const streetX = 11_150 * SCALE;
    const streetW = 720 * SCALE;
    roads.fillStyle(0x2b2f35, 1).fillRect(0, avenueY, width, avenueH);
    roads.fillStyle(0x2b2f35, 1).fillRect(streetX, 0, streetW, height);
    roads.fillStyle(ROAD, 1).fillRect(0, avenueY + avenueH * 0.38, width, 2);
    roads.fillStyle(ROAD, 1).fillRect(streetX + streetW * 0.48, 0, 2, height);
    roads.lineStyle(1, 0xf0c674, 0.55);
    for (let x = 8; x < width; x += 34) {
      roads.lineBetween(x, avenueY + avenueH / 2, x + 16, avenueY + avenueH / 2);
    }
    for (let y = 8; y < height; y += 34) {
      roads.lineBetween(streetX + streetW / 2, y, streetX + streetW / 2, y + 16);
    }
    roads.fillStyle(0x9a8a73, 0.95).fillRect(0, avenueY - 6, width, 6);
    roads.fillRect(0, avenueY + avenueH, width, 6);
    roads.fillRect(streetX - 6, 0, 6, height);
    roads.fillRect(streetX + streetW, 0, 6, height);
    roads.fillStyle(0xe7d7b8, 0.8);
    for (let x = 12; x < width; x += 62) {
      roads.fillRect(x, avenueY - 8, 8, 3);
      roads.fillRect(x, avenueY + avenueH + 5, 8, 3);
    }
    for (let y = 12; y < height; y += 62) {
      roads.fillRect(streetX - 8, y, 3, 8);
      roads.fillRect(streetX + streetW + 5, y, 3, 8);
    }
  }

  #drawParks(): void {
    const g = this.add.graphics().setDepth(2);
    const park = FIRST_NEIGHBORHOOD.places.find((place) => place.kind === 'parque');
    if (park === undefined) return;
    const x = park.x * SCALE;
    const y = park.y * SCALE;
    g.fillStyle(0x4f6d3b, 1).fillRoundedRect(x - 34, y - 24, 68, 48, 6);
    g.fillStyle(0xd6bd8a, 0.8).fillRect(x - 28, y - 2, 56, 4);
    g.fillRect(x - 2, y - 20, 4, 40);
    g.fillStyle(0x7fb069, 0.9).fillCircle(x - 26, y - 18, 7);
    g.fillCircle(x + 24, y + 15, 6);
    g.fillCircle(x - 18, y + 17, 5);
    g.fillStyle(0x9ccf8f, 0.8).fillCircle(x + 24, y - 18, 4);
    g.fillStyle(0xd8e6e8, 0.9).fillCircle(x, y, 8);
    g.fillStyle(0x74b3c4, 1).fillCircle(x, y, 5);
    g.fillStyle(0x8b5e3c, 1).fillRect(x - 20, y - 8, 8, 2);
    g.fillRect(x + 12, y + 7, 8, 2);
    g.fillRect(x - 18, y - 6, 2, 5);
    g.fillRect(x + 18, y + 9, 2, 5);
  }

  #drawBuildings(): void {
    const kinds = ['bodega', 'consultorio', 'escuela', 'casa', 'mercado', 'delegacion'] as const;
    FIRST_NEIGHBORHOOD.obstacles.forEach((obstacle, index) => {
      const x = obstacle.x * SCALE;
      const y = obstacle.y * SCALE;
      const w = obstacle.width * SCALE;
      const h = obstacle.height * SCALE;
      this.#drawBuilding(x, y, w, h, kinds[index % kinds.length] ?? 'casa', index);
    });
  }

  #drawBuilding(x: number, y: number, w: number, h: number, kind: string, index: number): void {
    const g = this.add.graphics().setDepth(4);
    const base = PLACE_COLORS[kind] ?? 0xc38b4f;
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

    if (kind === 'bodega') {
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
    } else if (kind === 'escuela') {
      g.fillStyle(0x9f6a3a, 1).fillRect(x + 2, y + h - 9, w - 4, 9);
      for (let i = 0; i < 4; i += 1) {
        g.fillStyle(0xe9d6b2, 1).fillRect(x + 7 + i * ((w - 14) / 4), y + 12, 3, h - 22);
      }
      g.fillStyle(0x7c8a96, 1).fillTriangle(x + w / 2 - 10, y, x + w / 2, y - 7, x + w / 2 + 10, y);
      g.fillStyle(0xd9b44a, 1).fillRect(x + w / 2 + 13, y + 2, 2, 13);
      g.fillStyle(0xc84a3c, 1).fillRect(x + w / 2 + 15, y + 2, 8, 5);
    } else if (kind === 'consultorio') {
      g.fillStyle(0xe7f0e7, 0.95).fillRect(x + w / 2 - 2, y + 12, 4, 10);
      g.fillRect(x + w / 2 - 7, y + 15, 14, 4);
      g.fillStyle(0x3e6c72, 1).fillRect(x + 5, y + 25, w - 10, 2);
      g.fillStyle(0x5e7f86, 1).fillRect(x + 7, y + h - 14, 10, 14);
      g.fillStyle(0x9bc7cd, 1).fillRect(x + w - 20, y + 12, 12, 8);
    } else if (kind === 'mercado') {
      for (let i = 0; i < 4; i += 1) {
        const stallX = x + 4 + i * ((w - 8) / 4);
        g.fillStyle(i % 2 === 0 ? 0xd9b44a : 0xb4473f, 1).fillRect(stallX, y + 8, (w - 8) / 4, 4);
        g.fillStyle(0x7b4b2d, 1).fillRect(stallX + 2, y + 12, 2, 9);
        g.fillStyle(0x5d8b46, 1).fillCircle(stallX + 8, y + 13, 3);
      }
      g.fillStyle(0x6d4d32, 1).fillRect(x + 3, y + h - 8, w - 6, 8);
    } else if (kind === 'delegacion') {
      g.fillStyle(0xd8d1c2, 1).fillRect(x + 4, y + 12, w - 8, 5);
      for (let i = 0; i < 3; i += 1) {
        g.fillStyle(0xe9e2d4, 1).fillRect(x + 8 + i * ((w - 16) / 3), y + 13, 4, h - 22);
      }
      g.fillStyle(0x435a7a, 1).fillRect(x + w / 2 - 2, y - 1, 2, 14);
      g.fillStyle(0xd64545, 1).fillRect(x + w / 2, y, 9, 6);
      g.fillStyle(0x8a3b2f, 1).fillRect(x + 6, y + h - 13, 10, 13);
    } else {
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
    }

    if (kind !== 'bodega' && kind !== 'mercado' && kind !== 'casa') {
      g.fillStyle(0x26333a, 1);
      for (let i = 0; i < 3; i += 1) {
        g.fillRect(x + 8 + i * ((w - 16) / 3), y + h - 23, 8, 7);
      }
    }
    this.add
      .text(x + w / 2, y + h + 4, `${index + 1} · ${kind.toUpperCase()}`, {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#f9e7c7',
        backgroundColor: '#1b1209aa',
        padding: { x: 2, y: 1 },
      })
      .setOrigin(0.5, 0)
      .setDepth(6)
      .setAlpha(0.8);
  }

  #drawStreetFurniture(): void {
    const g = this.add.graphics().setDepth(5);
    const points = [
      [110, 300],
      [280, 210],
      [430, 300],
      [610, 220],
      [780, 305],
      [905, 240],
      [145, 500],
      [360, 520],
      [645, 500],
      [850, 525],
    ] as const;
    points.forEach(([x, y], index) => {
      this.#drawPalm(g, x, y, index);
    });
    const lamps = [
      [100, 248],
      [330, 248],
      [560, 248],
      [790, 248],
      [220, 548],
      [690, 548],
    ] as const;
    for (const [x, y] of lamps) {
      g.fillStyle(0x2c2924, 1).fillRect(x, y, 2, 14);
      g.fillStyle(0xf2c14e, 0.9).fillCircle(x + 1, y, 4);
      g.fillStyle(0xf2c14e, 0.15).fillCircle(x + 1, y, 11);
    }
    g.lineStyle(1, 0xb9a88f, 0.8);
    g.lineBetween(620, 212, 720, 218);
    const clothes = [0xe06b4f, 0x4f9ad6, 0xd9b44a, 0x7cb342];
    clothes.forEach((color, index) => {
      g.fillStyle(color, 0.9).fillRect(628 + index * 22, 214, 10, 8);
    });
    for (let i = 0; i < 5; i += 1) {
      g.fillStyle(0x9b5d3e, 1).fillRect(70 + i * 18, 444, 4, 5);
      g.fillStyle(0x6f9a57, 1).fillCircle(72 + i * 18, 442, 3);
    }
    // Carros aparcados, carrito de comida y mesa de dominó.
    this.#drawCar(g, 190, 288, 0x3f7d8c);
    this.#drawCar(g, 500, 318, 0xb4473f);
    this.#drawCar(g, 820, 296, 0xd9b44a);
    g.fillStyle(0x7b4b2d, 1).fillRect(300, 292, 18, 8);
    g.fillStyle(0xf5e6c8, 1).fillRect(300, 288, 18, 3);
    g.fillStyle(0x2c2924, 1).fillCircle(302, 301, 2).fillCircle(316, 301, 2);
    g.fillStyle(0xb4473f, 1).fillRect(304, 290, 3, 2);
    g.fillStyle(0x6d4d32, 1).fillRect(445, 326, 15, 6);
    g.fillStyle(0x2c2924, 1).fillRect(448, 332, 2, 4).fillRect(455, 332, 2, 4);
    g.fillStyle(0xe7d7b8, 1).fillCircle(452, 326, 1);
  }

  #drawCar(g: Phaser.GameObjects.Graphics, x: number, y: number, color: number): void {
    g.fillStyle(0x1a1410, 0.35).fillEllipse(x + 11, y + 7, 24, 5);
    g.fillStyle(color, 1).fillRoundedRect(x, y, 22, 6, 2);
    g.fillStyle(0x9bc7cd, 1)
      .fillRect(x + 5, y + 1, 5, 3)
      .fillRect(x + 13, y + 1, 5, 3);
    g.fillStyle(0x1f2933, 1)
      .fillCircle(x + 5, y + 7, 2)
      .fillCircle(x + 17, y + 7, 2);
  }

  #drawPalm(g: Phaser.GameObjects.Graphics, x: number, y: number, index: number): void {
    const height = 14 + (index % 3) * 4;
    g.fillStyle(0x7a5230, 1).fillRect(x, y - height, 2, height);
    g.fillStyle(0x3f7d3b, 1);
    for (let i = 0; i < 5; i += 1) {
      const angle = (Math.PI * 2 * i) / 5 + index * 0.4;
      g.fillTriangle(
        x + 1,
        y - height,
        x + 1 + Math.cos(angle) * 9,
        y - height + Math.sin(angle) * 4,
        x + 1 + Math.cos(angle + 0.45) * 7,
        y - height + Math.sin(angle + 0.45) * 4 + 3,
      );
    }
    g.fillStyle(0x5a8f4d, 1).fillCircle(x + 1, y - height, 3);
  }

  #drawPlaces(): void {
    for (const place of FIRST_NEIGHBORHOOD.places) {
      const x = place.x * SCALE;
      const y = place.y * SCALE;
      const color = PLACE_COLORS[place.kind] ?? 0x38bdf8;
      this.add.circle(x, y, 7, color, 0.9).setStrokeStyle(1, 0xfff1d2).setDepth(9);
      this.add
        .text(x + 7, y - 8, place.name, {
          fontFamily: 'monospace',
          fontSize: '15px',
          color: '#fff1d2',
          backgroundColor: '#1b1209cc',
          padding: { x: 3, y: 1 },
        })
        .setDepth(10);
    }
  }

  #createCharacter(
    x: number,
    y: number,
    shirt: number,
    name: string,
    activity: string,
  ): Phaser.GameObjects.Container {
    const container = this.add.container(x, y);
    const shadow = this.add.ellipse(0, 13, 16, 5, 0x000000, 0.35);
    const legs = this.add.rectangle(0, 8, 8, 10, 0x2f3b4a).setOrigin(0.5, 0);
    const body = this.add.rectangle(0, -2, 14, 15, shirt).setOrigin(0.5, 0);
    const head = this.add.circle(0, -7, 5, 0xd6a477);
    const hair = this.add.rectangle(0, -12, 10, 4, 0x2f2119);
    const nameText = this.add
      .text(0, -22, name, {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#fff1d2',
        backgroundColor: '#1b1209aa',
        padding: { x: 1, y: 0 },
      })
      .setOrigin(0.5, 1);
    const activityText = this.add
      .text(0, 14, activity, {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#f7d9a0',
        backgroundColor: '#1b1209aa',
        padding: { x: 1, y: 0 },
      })
      .setOrigin(0.5, 0);
    container.add([shadow, legs, body, head, hair, nameText, activityText]);
    container.setData('nameText', nameText);
    container.setData('activityText', activityText);
    container.setData('body', body);
    this.tweens.add({
      targets: [head, hair, body],
      y: '-=1',
      duration: 700 + (Math.round(x) % 200),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    return container;
  }

  #upsertNpc(npc: NpcView, index = this.#npcSprites.size): void {
    const x = npc.positionX * SCALE;
    const y = npc.positionY * SCALE;
    const existing = this.#npcSprites.get(npc.npcId);
    if (existing !== undefined) {
      existing.container.setPosition(x, y);
      existing.label.setText(npc.displayName);
      existing.activity.setText(npc.activityLabel);
      existing.container.setData('activity', npc.activityLabel);
      existing.halo.setPosition(x, y - 8);
      return;
    }
    const halo = this.add.circle(x, y - 8, 12, 0xffe7bf, 0).setDepth(18);
    const container = this.#createCharacter(
      x,
      y,
      colorForNpc(index),
      npc.displayName,
      npc.activityLabel,
    );
    container.setDepth(20);
    container.setSize(18, 30);
    container.setInteractive({ useHandCursor: true });
    container.on('pointerdown', () => {
      this.#selectedNpcId = npc.npcId;
      const current = this.#npcs.find((item) => item.npcId === npc.npcId) ?? npc;
      this.#onSelect(current);
      for (const [, other] of this.#npcSprites) other.halo.setAlpha(0);
      halo.setAlpha(0.35).setPosition(x, y - 8);
    });
    const label = container.getData('nameText') as Phaser.GameObjects.Text;
    const activity = container.getData('activityText') as Phaser.GameObjects.Text;
    this.#npcSprites.set(npc.npcId, { container, label, activity, halo, npcId: npc.npcId });
    if (this.#selectedNpcId === npc.npcId) halo.setAlpha(0.35).setPosition(x, y - 8);
  }

  #layoutPlayer(x: number, y: number): void {
    if (this.#player === undefined) return;
    this.#player.setPosition(x, y);
    this.#playerHalo?.setPosition(x, y + 9);
    const activity = this.#player.getData('activityText') as Phaser.GameObjects.Text | undefined;
    activity?.setText('Tu personaje');
  }

  override update(time: number): void {
    const state = this.#client.state;
    if (state !== null && this.#player !== undefined) {
      const x = Phaser.Math.Linear(this.#player.x, state.x * SCALE, 0.2);
      const y = Phaser.Math.Linear(this.#player.y, state.y * SCALE, 0.2);
      this.#layoutPlayer(x, y);
      this.#status?.setText(
        `confirmado · v${state.version} · seq ${state.sequence} · (${state.x}, ${state.y})`,
      );
    }

    if (
      !this.#isActive() ||
      state === null ||
      this.#keys === undefined ||
      time - this.#lastIntent < INTENT_INTERVAL_MS
    ) {
      return;
    }
    for (const direction of ['north', 'south', 'east', 'west'] as const) {
      const keys = this.#keys[direction];
      if (keys.some((key) => key.isDown)) {
        this.#lastIntent = time;
        void this.#client.intend(direction);
        return;
      }
    }
  }
}
