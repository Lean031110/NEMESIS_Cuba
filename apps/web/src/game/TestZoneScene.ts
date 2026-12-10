/**
 * Escena Phaser 4 de la zona de prueba.
 *
 * Dibuja el mundo y el personaje; **no** calcula la posición autoritativa. La
 * posición mostrada es la última confirmada por el servidor, suavizada
 * visualmente. Si no hay estado confirmado, el personaje aparece en el punto de
 * aparición de la zona TEST_ONLY pero la interfaz lo marca como no confirmado.
 */
import Phaser from 'phaser';
import {
  TEST_ZONE,
  composeAvatar,
  DEFAULT_APPEARANCE,
  type CharacterAppearance,
} from '@nemesis/domain';
import type { AuthoritativeMovementClient, MovementDirection } from './movementClient';

/** Escala de presentación: 1 px = 25 miliunidades. */
const SCALE = 0.04;
const INTENT_INTERVAL_MS = 180;

export class TestZoneScene extends Phaser.Scene {
  readonly #client: AuthoritativeMovementClient;
  readonly #appearance: CharacterAppearance;
  #player?: Phaser.GameObjects.Image;
  #status?: Phaser.GameObjects.Text;
  #keys?: Record<MovementDirection, Phaser.Input.Keyboard.Key[]>;
  #lastIntent = 0;

  constructor(
    client: AuthoritativeMovementClient,
    appearance: CharacterAppearance = DEFAULT_APPEARANCE,
  ) {
    super('TestZone');
    this.#client = client;
    this.#appearance = appearance;
  }

  #avatarTexture(): string {
    const key = `avatar-${this.#appearance.skin}-${this.#appearance.hairStyle}-${this.#appearance.hairColor}-${this.#appearance.outfit}-${this.#appearance.accessory}`;
    if (this.textures.exists(key)) return key;
    const sprite = composeAvatar(this.#appearance);
    const canvas = document.createElement('canvas');
    canvas.width = sprite.width;
    canvas.height = sprite.height;
    const context = canvas.getContext('2d');
    if (context === null) return key;
    context.imageSmoothingEnabled = false;
    for (let y = 0; y < sprite.height; y += 1) {
      for (let x = 0; x < sprite.width; x += 1) {
        const pixel = sprite.pixels[y]?.[x];
        const color = pixel === undefined ? undefined : sprite.palette[pixel];
        if (color !== undefined) {
          context.fillStyle = color;
          context.fillRect(x, y, 1, 1);
        }
      }
    }
    this.textures.addCanvas(key, canvas);
    return key;
  }

  create(): void {
    const width = TEST_ZONE.width * SCALE;
    const height = TEST_ZONE.height * SCALE;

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
    for (const obstacle of TEST_ZONE.obstacles) {
      walls.fillRect(
        obstacle.x * SCALE,
        obstacle.y * SCALE,
        obstacle.width * SCALE,
        obstacle.height * SCALE,
      );
    }

    this.add
      .text(8, 8, 'ZONA DE PRUEBA · TEST_ONLY', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#7dd3fc',
      })
      .setDepth(10);

    this.#status = this.add
      .text(8, height - 22, 'sin posición confirmada', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#fbbf24',
      })
      .setDepth(10);

    this.#player = this.add.image(
      TEST_ZONE.spawn.x * SCALE,
      TEST_ZONE.spawn.y * SCALE,
      this.#avatarTexture(),
    );
    this.#player.setScale(2);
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
