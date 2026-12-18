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
import { drawTerritoryScene } from './territory/drawTerritoryScene';
import { PILOT_PIXELS_PER_UNIT, pilotNeighborhoodScene } from './territory/pilotScene';

const SCALE = PILOT_PIXELS_PER_UNIT;
const INTENT_INTERVAL_MS = 180;
/** Aro visible y zona táctil mínima de cada marcador de lugar. */
const PLACE_RING_PX = 15;
const PLACE_TOUCH_PX = 26;
const PLACE_COLOR = 0x38bdf8;
const PLACE_SELECTED = 0xfff1d2;
const PLACE_AVAILABLE = 0x7cb342;

interface PlaceMarker {
  readonly ring: Phaser.GameObjects.Arc;
  readonly radiusCircle: Phaser.GameObjects.Arc;
}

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
  #following = true;
  #targetZoom = 1;
  #gesture = false;
  #pinch = 0;
  #npcs: readonly NpcView[] = [];
  #npcSprites = new Map<string, NpcSprite>();
  #selectedNpcId: string | null = null;
  #placeMarkers = new Map<string, PlaceMarker>();
  #selectedPlaceId: string | null = null;
  #placeAvailable = false;
  readonly #onSelectPlace: (placeId: string | null) => void;

  constructor(
    client: AuthoritativeMovementClient,
    isActive: () => boolean = () => true,
    onSelect: (npc: NpcView | null) => void = () => undefined,
    npcs: readonly NpcView[] = [],
    onSelectPlace: (placeId: string | null) => void = () => undefined,
  ) {
    super('Neighborhood');
    this.#client = client;
    this.#isActive = isActive;
    this.#onSelect = onSelect;
    this.#npcs = npcs;
    this.#onSelectPlace = onSelectPlace;
  }

  create(): void {
    const height = FIRST_NEIGHBORHOOD.height * SCALE;
    this.cameras.main.setBackgroundColor('#16120f');

    // Capas y elementos vienen del config de la escena, no de este archivo.
    drawTerritoryScene(this, pilotNeighborhoodScene());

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
    this.#createPlaceMarkers();
    this.setPlaceSelection(this.#selectedPlaceId, this.#placeAvailable);

    this.#bindCamera();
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

  setFollowing(follow: boolean): void {
    this.#following = follow;
    if (!follow && this.#targetZoom === 1) this.#targetZoom = 1.5;
  }

  zoomBy(change: number): void {
    this.#targetZoom = Phaser.Math.Clamp(this.#targetZoom + change, 1, 3);
  }

  #bindCamera(): void {
    const camera = this.cameras.main;
    camera.setBounds(0, 0, FIRST_NEIGHBORHOOD.width * SCALE, FIRST_NEIGHBORHOOD.height * SCALE);
    const distance = () => {
      const { pointer1: a, pointer2: b } = this.input;
      return a.isDown && b.isDown ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    this.input.on('pointerdown', () => {
      this.#pinch = distance();
      this.#gesture = this.#pinch > 0;
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.isDown || !this.#isActive()) return;
      const span = distance();
      if (span) {
        this.#gesture = true;
        if (this.#pinch) this.zoomBy((span - this.#pinch) / 240);
        this.#pinch = span;
        return;
      }
      // El dedo que queda tras el pellizco no debe arrastrar ni seleccionar.
      if (this.#pinch || (!this.#gesture && pointer.getDistance() < 12)) return;
      this.#gesture = true;
      if (this.#following) return;
      camera.scrollX -= (pointer.x - pointer.prevPosition.x) / camera.zoom;
      camera.scrollY -= (pointer.y - pointer.prevPosition.y) / camera.zoom;
    });
    const canvas = this.game.canvas;
    const wheel = (event: WheelEvent) => {
      if (!this.#isActive() || event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      this.zoomBy(-Math.sign(event.deltaY) * 0.15);
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      canvas.removeEventListener('wheel', wheel),
    );
  }

  #updateCamera(player: Phaser.GameObjects.Container, delta: number): void {
    const camera = this.cameras.main;
    const blend = 1 - Math.exp(-delta / 110);
    const next = Phaser.Math.Linear(camera.zoom, this.#targetZoom, blend);
    camera.setZoom(Math.abs(next - this.#targetZoom) < 0.001 ? this.#targetZoom : next);
    if (this.#following) {
      camera.scrollX = Phaser.Math.Linear(camera.scrollX, player.x - camera.width / 2, blend);
      camera.scrollY = Phaser.Math.Linear(camera.scrollY, player.y - camera.height / 2, blend);
    }
    for (const sprite of this.#npcSprites.values()) {
      sprite.activity.setVisible(camera.zoom >= 1.25 || sprite.npcId === this.#selectedNpcId);
    }
  }

  /**
   * Marcadores interactivos de los siete lugares.
   *
   * Se dibujan con `FIRST_NEIGHBORHOOD.places` (el mismo catálogo que valida el
   * servidor y que la escena ya pinta). No hay una segunda tabla de
   * coordenadas: `pilotNeighborhoodScene()` comprueba que cada punto de
   * interacción coincide con el dominio antes de dibujar.
   */
  #createPlaceMarkers(): void {
    for (const place of FIRST_NEIGHBORHOOD.places) {
      const x = place.x * SCALE;
      const y = place.y * SCALE;
      const radiusCircle = this.add
        .circle(x, y, place.radius * SCALE, PLACE_COLOR, 0)
        .setStrokeStyle(1, PLACE_COLOR, 0.35)
        .setDepth(17)
        .setVisible(false);
      const ring = this.add
        .circle(x, y, PLACE_RING_PX, PLACE_COLOR, 0)
        .setStrokeStyle(2, PLACE_COLOR, 0.75)
        .setDepth(23);
      // Por encima de NPC y personaje: el marcador conserva su zona táctil
      // aunque un vecino esté dibujado en el mismo punto.
      const zone = this.add
        .zone(x, y, PLACE_TOUCH_PX * 2, PLACE_TOUCH_PX * 2)
        .setDepth(24)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerup', (pointer: Phaser.Input.Pointer) => {
        if (!this.#isActive() || this.#gesture || pointer.getDistance() >= 12) return;
        this.#selectedPlaceId = place.id;
        this.#onSelectPlace(place.id);
      });
      this.#placeMarkers.set(place.id, { ring, radiusCircle });
    }
  }

  /**
   * Refleja la selección del lugar y si el jugador está dentro de su radio.
   * `available` lo decide la posición confirmada, no la escena.
   */
  setPlaceSelection(placeId: string | null, available = false): void {
    this.#selectedPlaceId = placeId;
    this.#placeAvailable = available;
    if (this.#placeMarkers.size === 0) return;
    const stateColor = available ? PLACE_AVAILABLE : PLACE_COLOR;
    for (const [id, marker] of this.#placeMarkers) {
      const selected = id === placeId;
      marker.ring
        .setStrokeStyle(
          selected ? 3 : 2,
          selected ? PLACE_SELECTED : PLACE_COLOR,
          selected ? 1 : 0.75,
        )
        .setFillStyle(stateColor, selected ? 0.25 : 0)
        .setScale(selected ? 1.2 : 1);
      marker.radiusCircle
        .setVisible(selected)
        .setStrokeStyle(selected ? 2 : 1, stateColor, selected ? 0.6 : 0.35);
    }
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
    container.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (!this.#isActive() || this.#gesture || pointer.getDistance() >= 12) return;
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

  override update(time: number, delta: number): void {
    const state = this.#client.state;
    if (state !== null && this.#player !== undefined) {
      const x = Phaser.Math.Linear(this.#player.x, state.x * SCALE, 0.2);
      const y = Phaser.Math.Linear(this.#player.y, state.y * SCALE, 0.2);
      this.#layoutPlayer(x, y);
      this.#updateCamera(this.#player, delta);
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
