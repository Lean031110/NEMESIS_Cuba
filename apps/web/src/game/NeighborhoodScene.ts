/**
 * Escena del primer barrio jugable.
 *
 * Dibuja la geometría y los lugares definidos por `@nemesis/domain`; no
 * calcula posición ni colisiones. La posición mostrada es la última confirmada
 * por el servidor, suavizada visualmente.
 */
import Phaser from 'phaser';
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import type { AuthoritativeMovementClient, MovementDirection } from './movementClient';

const SCALE = 0.04;
const INTENT_INTERVAL_MS = 180;

const BUILDING_COLORS = [0x5b4636, 0x3f5361, 0x6b4b3a, 0x4a5b3f, 0x5d4a63, 0x4d4a3f];

const PLACE_COLORS: Record<string, number> = {
  bodega: 0xf59e0b,
  consultorio: 0x38bdf8,
  escuela: 0xa78bfa,
  parque: 0x22c55e,
  mercado: 0xfb7185,
  casa: 0xf97316,
  delegacion: 0xeab308,
};

export class NeighborhoodScene extends Phaser.Scene {
  readonly #client: AuthoritativeMovementClient;
  readonly #isActive: () => boolean;
  #player?: Phaser.GameObjects.Arc;
  #status?: Phaser.GameObjects.Text;
  #keys?: Record<MovementDirection, Phaser.Input.Keyboard.Key[]>;
  #lastIntent = 0;

  constructor(client: AuthoritativeMovementClient, isActive: () => boolean = () => true) {
    super('Neighborhood');
    this.#client = client;
    this.#isActive = isActive;
  }

  create(): void {
    const width = FIRST_NEIGHBORHOOD.width * SCALE;
    const height = FIRST_NEIGHBORHOOD.height * SCALE;

    this.add.rectangle(0, 0, width, height, 0x111827).setOrigin(0, 0);

    const roads = this.add.graphics();
    roads.fillStyle(0x1f2937, 1);
    roads.fillRect(0, 0, width, height);
    roads.fillStyle(0x0b1220, 1);
    for (let x = 0; x < width; x += 80) roads.fillRect(x, 0, 18, height);
    for (let y = 0; y < height; y += 80) roads.fillRect(0, y, width, 18);
    roads.fillStyle(0x334155, 0.65);
    for (let x = 0; x < width; x += 80) roads.fillRect(x, 0, 2, height);
    for (let y = 0; y < height; y += 80) roads.fillRect(0, y, width, 2);

    const buildings = this.add.graphics();
    FIRST_NEIGHBORHOOD.obstacles.forEach((obstacle, index) => {
      buildings.fillStyle(BUILDING_COLORS[index % BUILDING_COLORS.length]!, 1);
      buildings.fillRoundedRect(
        obstacle.x * SCALE,
        obstacle.y * SCALE,
        obstacle.width * SCALE,
        obstacle.height * SCALE,
        6,
      );
      buildings.lineStyle(2, 0x94a3b8, 0.35);
      buildings.strokeRoundedRect(
        obstacle.x * SCALE,
        obstacle.y * SCALE,
        obstacle.width * SCALE,
        obstacle.height * SCALE,
        6,
      );
    });

    for (const place of FIRST_NEIGHBORHOOD.places) {
      const x = place.x * SCALE;
      const y = place.y * SCALE;
      const color = PLACE_COLORS[place.kind] ?? 0x38bdf8;
      this.add.circle(x, y, 9, color).setStrokeStyle(2, 0xf8fafc).setDepth(6);
      this.add
        .text(x + 12, y - 7, place.name, {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: '#e2e8f0',
          backgroundColor: '#0b1220cc',
          padding: { x: 4, y: 2 },
        })
        .setDepth(7);
    }

    this.add
      .text(8, 8, 'BARRIO PRIMER ENCUENTRO · FICTICIO · TEST_ONLY', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#7dd3fc',
        backgroundColor: '#0b1220cc',
        padding: { x: 5, y: 3 },
      })
      .setDepth(10);

    this.#status = this.add
      .text(8, height - 22, 'sin posición confirmada', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#fbbf24',
        backgroundColor: '#0b1220cc',
        padding: { x: 5, y: 3 },
      })
      .setDepth(10);

    this.#player = this.add.circle(
      FIRST_NEIGHBORHOOD.spawn.x * SCALE,
      FIRST_NEIGHBORHOOD.spawn.y * SCALE,
      12,
      0xf97316,
    );
    this.#player.setStrokeStyle(3, 0xffedd5);
    this.#player.setDepth(9);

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

  override update(time: number): void {
    const state = this.#client.state;
    if (state !== null && this.#player !== undefined) {
      this.#player.x = Phaser.Math.Linear(this.#player.x, state.x * SCALE, 0.2);
      this.#player.y = Phaser.Math.Linear(this.#player.y, state.y * SCALE, 0.2);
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
