/**
 * Escena del primer barrio jugable.
 *
 * Dibuja la geometría autoritativa de `@nemesis/domain` y representa a los NPC
 * con la posición, actividad y nombre que confirma el servidor. El cliente no
 * calcula posiciones, rutinas ni colisiones autoritativas: interpola la
 * posición confirmada y, para NC-103, usa la geometría compartida (`findPath`)
 * solo para previsualizar la ruta de un destino. Cada paso cardinal lo valida
 * el servidor.
 *
 * NC-103: tocar o hacer clic en terreno caminable fija el destino. No hay
 * cruceta ni joystick virtual. WASD/flechas quedan como alternativa de teclado.
 * NC-105: cámara con seguimiento (por defecto), modo libre por arrastre y zoom
 * gradual (rueda / pellizco), siempre dentro de los límites del barrio.
 */
import Phaser from 'phaser';
import {
  FIRST_NEIGHBORHOOD,
  findPath,
  pathIsClear,
  type MovementDirection,
  type PlayerPosition,
} from '@nemesis/domain';
import type { NpcView } from '../api/types';
import type { AuthoritativeMovementClient } from './movementClient';
import { drawTerritoryScene } from './territory/drawTerritoryScene';
import { PILOT_PIXELS_PER_UNIT, pilotNeighborhoodScene } from './territory/pilotScene';

const SCALE = PILOT_PIXELS_PER_UNIT;
const INTENT_INTERVAL_MS = 120;
/** Aro visible y zona táctil mínima de cada marcador de lugar. */
const PLACE_RING_PX = 15;
const PLACE_TOUCH_PX = 26;
const PLACE_COLOR = 0x38bdf8;
const PLACE_SELECTED = 0xfff1d2;
const PLACE_AVAILABLE = 0x7cb342;
const PATH_STEP = 400;
const WAYPOINT_TOLERANCE = 500;
const TAP_MAX_DISTANCE_PX = 12;
const TAP_MAX_DURATION_MS = 600;
const MIN_ZOOM = 0.75;
const MAX_ZOOM = 1.9;
const ZOOM_SPEED = 0.0012;

export type CameraMode = 'follow' | 'free';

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
  #destinationMarker?: Phaser.GameObjects.Arc;
  #pathLine?: Phaser.GameObjects.Graphics;
  #keys?: Record<MovementDirection, Phaser.Input.Keyboard.Key[]>;
  #lastIntent = 0;
  #npcs: readonly NpcView[] = [];
  #npcSprites = new Map<string, NpcSprite>();
  #selectedNpcId: string | null = null;
  #placeMarkers = new Map<string, PlaceMarker>();
  #selectedPlaceId: string | null = null;
  #placeAvailable = false;
  readonly #onSelectPlace: (placeId: string | null) => void;
  #destination: PlayerPosition | null = null;
  #path: readonly PlayerPosition[] | null = null;
  #pathIndex = 1;
  #cameraMode: CameraMode = 'follow';
  #pointerDownAt: { x: number; y: number; time: number } | null = null;
  #dragLast: { x: number; y: number } | null = null;
  #pinchDistance: number | null = null;
  #suppressTap = false;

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
    const width = FIRST_NEIGHBORHOOD.width * SCALE;
    const height = FIRST_NEIGHBORHOOD.height * SCALE;
    this.cameras.main.setBackgroundColor('#16120f');
    this.cameras.main.setBounds(0, 0, width, height);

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

    this.#pathLine = this.add.graphics().setDepth(16);
    this.#destinationMarker = this.add
      .circle(0, 0, 7, 0x7cb342, 0.35)
      .setStrokeStyle(2, 0x7cb342, 0.9)
      .setDepth(23)
      .setVisible(false);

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

    // NC-105: seguimiento suave por defecto y límites del mundo.
    this.cameras.main.startFollow(this.#player, true, 0.15, 0.15);
    this.cameras.main.setZoom(1);

    for (const npc of this.#npcs) this.#upsertNpc(npc);
    this.#createPlaceMarkers();
    this.setPlaceSelection(this.#selectedPlaceId, this.#placeAvailable);
    this.#registerInput();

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

  #registerInput(): void {
    // Rueda del ratón: zoom gradual.
    this.input.on(
      'wheel',
      (_pointer: Phaser.Input.Pointer, _objects: unknown, _dx: number, deltaY: number) => {
        this.#zoomBy(-deltaY * ZOOM_SPEED);
      },
    );

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.#suppressTap = false;
      this.#pointerDownAt = { x: pointer.x, y: pointer.y, time: this.time.now };
      this.#dragLast = this.#cameraMode === 'free' ? { x: pointer.x, y: pointer.y } : null;
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      // Pellizco de dos dedos: cambia solo el zoom, nunca fija destino.
      const p1 = this.input.pointer1;
      const p2 = this.input.pointer2;
      if (p1.isDown && p2.isDown) {
        const distance = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (this.#pinchDistance !== null && distance > 0) {
          this.#zoomBy((distance - this.#pinchDistance) * 0.003);
          this.#suppressTap = true;
        }
        this.#pinchDistance = distance;
        return;
      }
      this.#pinchDistance = null;
      // NC-105: en modo libre el arrastre desplaza la cámara, no mueve al personaje.
      if (this.#cameraMode === 'free' && pointer.isDown && this.#dragLast !== null) {
        const dx = pointer.x - this.#dragLast.x;
        const dy = pointer.y - this.#dragLast.y;
        if (Math.hypot(dx, dy) > 0) {
          this.#suppressTap = true;
          this.#dragLast = { x: pointer.x, y: pointer.y };
          const camera = this.cameras.main;
          camera.scrollX -= dx / camera.zoom;
          camera.scrollY -= dy / camera.zoom;
        }
      }
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      const down = this.#pointerDownAt;
      this.#pointerDownAt = null;
      this.#dragLast = null;
      this.#pinchDistance = null;
      if (down === null || this.#suppressTap) return;
      const moved = Math.hypot(pointer.x - down.x, pointer.y - down.y);
      const elapsed = this.time.now - down.time;
      if (moved > TAP_MAX_DISTANCE_PX || elapsed > TAP_MAX_DURATION_MS) return;
      // NC-103: toque/clic en terreno caminable fija o cambia el destino.
      const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.#setDestination({ x: world.x / SCALE, y: world.y / SCALE });
    });
  }

  #zoomBy(delta: number): void {
    const camera = this.cameras.main;
    const next = Phaser.Math.Clamp(camera.zoom + delta, MIN_ZOOM, MAX_ZOOM);
    if (next !== camera.zoom) camera.zoomTo(next, 120, 'Sine.easeOut');
  }

  /** Fija una intención de destino. Valida el punto y la ruta completa. */
  #setDestination(destination: PlayerPosition): void {
    const zone = FIRST_NEIGHBORHOOD;
    const x = Math.round(destination.x);
    const y = Math.round(destination.y);
    if (x < 0 || y < 0 || x > zone.width || y > zone.height) {
      this.#cancelPath();
      this.#status?.setText('destino fuera del barrio');
      return;
    }
    if (!pathIsClear(zone, { x, y }, { x, y })) {
      this.#cancelPath();
      this.#status?.setText('destino no caminable: elige suelo libre');
      return;
    }
    const state = this.#client.state;
    const from = state === null ? FIRST_NEIGHBORHOOD.spawn : { x: state.x, y: state.y };
    const path = findPath(zone, from, { x, y }, PATH_STEP);
    if (path === null) {
      this.#cancelPath();
      this.#status?.setText('sin ruta transitable hasta el destino');
      return;
    }
    this.#destination = { x, y };
    this.#path = path;
    this.#pathIndex = Math.min(1, path.length - 1);
    this.#lastIntent = 0;
    this.#drawPath(path);
    this.#destinationMarker?.setPosition(x * SCALE, y * SCALE).setVisible(true);
    this.#status?.setText('destino fijado · ruta validada, pasos por confirmar');
  }

  #cancelPath(): void {
    this.#destination = null;
    this.#path = null;
    this.#pathIndex = 0;
    this.#pathLine?.clear();
    this.#destinationMarker?.setVisible(false);
  }

  #drawPath(path: readonly PlayerPosition[]): void {
    const graphics = this.#pathLine;
    if (graphics === undefined) return;
    graphics.clear();
    const start = path[0];
    if (start === undefined || path.length < 2) return;
    graphics.lineStyle(2, 0x7cb342, 0.55);
    graphics.beginPath();
    graphics.moveTo(start.x * SCALE, start.y * SCALE);
    for (const point of path.slice(1)) {
      graphics.lineTo(point.x * SCALE, point.y * SCALE);
    }
    graphics.strokePath();
  }

  /** NC-105: cambia entre seguimiento del jugador y cámara libre. */
  setCameraMode(mode: CameraMode): void {
    this.#cameraMode = mode;
    if (this.cameras === undefined || this.#player === undefined) return;
    this.#dragLast = null;
    if (mode === 'follow') {
      this.cameras.main.startFollow(this.#player, true, 0.15, 0.15);
    } else {
      this.cameras.main.stopFollow();
    }
  }

  getCameraMode(): CameraMode {
    return this.#cameraMode;
  }

  /** Recentra la cámara en el jugador y vuelve a seguimiento suave. */
  centerCamera(): void {
    this.setCameraMode('follow');
    this.cameras.main.centerOn(this.#player?.x ?? 0, this.#player?.y ?? 0);
  }

  zoomBy(delta: number): void {
    this.#zoomBy(delta);
  }

  /**
   * Marcadores interactivos de los siete lugares.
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
      const zone = this.add
        .zone(x, y, PLACE_TOUCH_PX * 2, PLACE_TOUCH_PX * 2)
        .setDepth(24)
        .setInteractive({ useHandCursor: true });
      zone.on(
        'pointerdown',
        (
          _pointer: Phaser.Input.Pointer,
          _localX: number,
          _localY: number,
          event: Phaser.Types.Input.EventData,
        ) => {
          event.stopPropagation();
          this.#suppressTap = true;
          this.#selectedPlaceId = place.id;
          this.#onSelectPlace(place.id);
          // Acercarse: fijar como destino el punto de interacción del lugar.
          this.#setDestination({ x: place.x, y: place.y });
        },
      );
      this.#placeMarkers.set(place.id, { ring, radiusCircle });
    }
  }

  /**
   * Refleja la selección del lugar y si el jugador está dentro de su radio.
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
    container.on(
      'pointerdown',
      (
        _pointer: Phaser.Input.Pointer,
        _localX: number,
        _localY: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        event.stopPropagation();
        this.#suppressTap = true;
        this.#selectedNpcId = npc.npcId;
        const current = this.#npcs.find((item) => item.npcId === npc.npcId) ?? npc;
        this.#onSelect(current);
        for (const [, other] of this.#npcSprites) other.halo.setAlpha(0);
        halo.setAlpha(0.35).setPosition(x, y - 8);
      },
    );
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

  #advancePath(time: number, state: { x: number; y: number }): void {
    const path = this.#path;
    if (path === null || this.#destination === null) return;
    const target = path[this.#pathIndex];
    if (target === undefined) {
      this.#cancelPath();
      this.#status?.setText('destino alcanzado · posición confirmada');
      return;
    }
    const distance = Math.hypot(target.x - state.x, target.y - state.y);
    if (distance <= WAYPOINT_TOLERANCE) {
      this.#pathIndex += 1;
      if (this.#pathIndex >= path.length) {
        this.#cancelPath();
        this.#status?.setText('destino alcanzado · posición confirmada');
      }
      return;
    }
    // Si el estado confirmado se apartó de la ruta (retraso, rechazo o
    // cambio de geometría), se recalcula con la geometría compartida.
    if (!pathIsClear(FIRST_NEIGHBORHOOD, state, target)) {
      const recalculated = findPath(FIRST_NEIGHBORHOOD, state, this.#destination, PATH_STEP);
      if (recalculated === null) {
        this.#cancelPath();
        this.#status?.setText('ruta bloqueada: conserva la última posición confirmada');
        return;
      }
      this.#path = recalculated;
      this.#pathIndex = Math.min(1, recalculated.length - 1);
      this.#drawPath(recalculated);
      return;
    }
    if (time - this.#lastIntent < INTENT_INTERVAL_MS) return;
    const dx = target.x - state.x;
    const dy = target.y - state.y;
    const direction: MovementDirection =
      Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : dy > 0 ? 'south' : 'north';
    this.#lastIntent = time;
    void this.#client.intend(direction);
  }

  override update(time: number): void {
    const state = this.#client.state;
    if (state !== null && this.#player !== undefined) {
      const x = Phaser.Math.Linear(this.#player.x, state.x * SCALE, 0.2);
      const y = Phaser.Math.Linear(this.#player.y, state.y * SCALE, 0.2);
      this.#layoutPlayer(x, y);
      if (this.#path === null) {
        this.#status?.setText(
          `confirmado · v${state.version} · seq ${state.sequence} · (${state.x}, ${state.y})`,
        );
      }
    }

    if (!this.#isActive() || state === null) return;

    // WASD/flechas: alternativa accesible; cancelan el destino automático.
    if (this.#keys !== undefined && time - this.#lastIntent >= INTENT_INTERVAL_MS) {
      for (const direction of ['north', 'south', 'east', 'west'] as const) {
        const keys = this.#keys[direction];
        if (keys.some((key) => key.isDown)) {
          if (this.#path !== null) this.#cancelPath();
          this.#lastIntent = time;
          void this.#client.intend(direction);
          return;
        }
      }
    }

    if (this.#path !== null) {
      this.#advancePath(time, state);
    }
  }
}
