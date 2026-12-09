/**
 * Escena Phaser 4 de la zona de prueba.
 *
 * Dibuja el mundo y el personaje; **no** calcula la posición autoritativa. La
 * posición mostrada es la última confirmada por el servidor, suavizada
 * visualmente. Si no hay estado confirmado, el personaje aparece en el punto de
 * aparición de la zona TEST_ONLY pero la interfaz lo marca como no confirmado.
 */
import Phaser from 'phaser';
import { TEST_ZONE } from '@nemesis/domain';
import type { BarrioView } from '../api/types';
import type { AuthoritativeMovementClient, MovementDirection } from './movementClient';

/** Escala de presentación: 1 px = 25 miliunidades. */
const SCALE = 0.04;
const INTENT_INTERVAL_MS = 180;

export class TestZoneScene extends Phaser.Scene {
  readonly #client: AuthoritativeMovementClient;
  readonly #isActive: () => boolean;
  readonly #barrio?: BarrioView;
  #player?: Phaser.GameObjects.Arc;
  #status?: Phaser.GameObjects.Text;
  #keys?: Record<MovementDirection, Phaser.Input.Keyboard.Key[]>;
  #lastIntent = 0;

  constructor(
    client: AuthoritativeMovementClient,
    isActive: () => boolean = () => true,
    barrio?: BarrioView,
  ) {
    super('TestZone');
    this.#client = client;
    this.#isActive = isActive;
    this.#barrio = barrio;
  }

  create(): void {
    const zone = this.#barrio ?? TEST_ZONE;
    const width = zone.width * SCALE;
    const height = zone.height * SCALE;

    const grid = this.add.graphics();
    grid.lineStyle(1, 0x1f2a3a, 1);
    for (let x = 0; x <= width; x += 40) {
      grid.lineBetween(x, 0, x, height);
    }
    for (let y = 0; y <= height; y += 40) {
      grid.lineBetween(0, y, width, y);
    }

    const walls = this.add.graphics();
    walls.fillStyle(0x39465c, 1);
    for (const obstacle of zone.obstacles) {
      walls.fillRect(
        obstacle.x * SCALE,
        obstacle.y * SCALE,
        obstacle.width * SCALE,
        obstacle.height * SCALE,
      );
    }

    if (this.#barrio !== undefined) {
      const locationColors: Record<string, number> = {
        arrival: 0x38bdf8,
        plaza: 0xfbbf24,
        home: 0xf472b6,
        shop: 0xa3e635,
        market: 0xfb923c,
        park: 0x4ade80,
        cadeca: 0xc084fc,
        government: 0x94a3b8,
      };
      for (const location of this.#barrio.locations) {
        const marker = this.add.circle(
          location.x * SCALE,
          location.y * SCALE,
          Math.max(6, location.radius * SCALE * 0.35),
          locationColors[location.kind] ?? 0x38bdf8,
        );
        marker.setStrokeStyle(2, 0xf8fafc);
        marker.setDepth(4);
        this.add
          .text(location.x * SCALE + 8, location.y * SCALE - 6, location.name, {
            fontFamily: 'monospace',
            fontSize: '11px',
            color: '#e2e8f0',
            backgroundColor: '#0b0f16cc',
            padding: { x: 3, y: 1 },
          })
          .setDepth(6);
      }
    }
    this.add
      .text(
        8,
        8,
        this.#barrio === undefined
          ? 'ZONA DE PRUEBA · TEST_ONLY'
          : `${this.#barrio.name} · PROTOTIPO`,
        {
          fontFamily: 'monospace',
          fontSize: '12px',
          color: '#7dd3fc',
        },
      )
      .setDepth(10);

    this.#status = this.add
      .text(8, height - 22, 'sin posición confirmada', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#fbbf24',
      })
      .setDepth(10);

    this.#player = this.add.circle(zone.spawn.x * SCALE, zone.spawn.y * SCALE, 12, 0xf97316);
    this.#player.setStrokeStyle(3, 0xffedd5);
    this.#player.setDepth(5);

    const keyboard = this.input.keyboard;
    if (keyboard === null) {
      return;
    }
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
