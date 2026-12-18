/**
 * Escena del primer barrio jugable.
 *
 * Dibuja la geometría autoritativa de `@nemesis/domain` y representa a los NPC
 * con la posición, actividad y nombre que confirma el servidor. El cliente no
 * calcula posiciones, rutinas ni colisiones: solo interpola visualmente la
 * posición confirmada, envía intenciones cardinales y dibuja la ruta hacia el
 * destino que el jugador toca.
 *
 * Movimiento por destino (docs 16 §1 y 47 §6.4):
 * - Tocar la calle fija un destino, nunca una posición.
 * - `planRoute` usa el mismo planificador ortogonal del dominio y cada paso se
 *   envía como intención cardinal; el servidor valida ruta, obstáculos, zona y
 *   tiempo antes de confirmar.
 * - Un control direccional cancela el destino automático.
 *
 * Cámara (doc 47 §6.4):
 * - Sigue al personaje con suavidad, respeta los límites de la escena y usa
 *   niveles de zoom discretos. El nivel se conserva al abrir y cerrar el
 *   teléfono.
 */
import Phaser from 'phaser';
import { FIRST_NEIGHBORHOOD, type PlayerPosition } from '@nemesis/domain';
import type { NpcView } from '../api/types';
import type { AuthoritativeMovementClient, MovementDirection } from './movementClient';
import { drawTerritoryScene } from './territory/drawTerritoryScene';
import { PILOT_PIXELS_PER_UNIT, pilotNeighborhoodScene } from './territory/pilotScene';
import { findPlaceAtPoint, touchRadiusInWorld } from './placeInteraction';
import { destinationTick, planRoute, type RouteProgress } from './routePlan';
import {
  followLerp,
  recalledZoomIndex,
  rememberZoomIndex,
  stepZoomIndex,
  zoomFactor,
  zoomTweenMs,
} from './cameraView';

const SCALE = PILOT_PIXELS_PER_UNIT;
const INTENT_INTERVAL_MS = 180;
/** Aro visible de cada marcador de lugar. */
const PLACE_RING_PX = 15;
/**
 * Objetivo táctil de un marcador, en píxeles CSS (doc 47 §2.3 y guía
 * responsive §2). Se convierte a unidades de mundo según el tamaño real del
 * canvas: los píxeles internos de la escena no son píxeles CSS.
 */
const PLACE_TOUCH_CSS_PX = 44;
const PLACE_COLOR = 0x38bdf8;
const PLACE_SELECTED = 0xfff1d2;
const PLACE_AVAILABLE = 0x7cb342;
const DESTINATION_COLOR = 0xf97316;
const ROUTE_COLOR = 0x7dd3fc;
/** Resultado visible de un destino pedido por el jugador. */
export type DestinationStatus =
  'none' | 'walking' | 'arrived' | 'cancelled' | 'unreachable' | 'not_synchronized';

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

/** Preferencia del sistema por menos animación; sin navegador, anima. */
function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function colorForNpc(index: number): number {
  return [0xe06b4f, 0x4f9ad6, 0x7cb342, 0xc28a3b, 0x9b6bc3, 0xd05b8f][index % 6] ?? 0xe06b4f;
}

export class NeighborhoodScene extends Phaser.Scene {
  readonly #client: AuthoritativeMovementClient;
  readonly #isActive: () => boolean;
  readonly #onSelect: (npc: NpcView | null) => void;
  readonly #onSelectPlace: (placeId: string | null) => void;
  readonly #onDestinationChange: (status: DestinationStatus, point: PlayerPosition | null) => void;
  #player?: Phaser.GameObjects.Container;
  #playerHalo?: Phaser.GameObjects.Ellipse;
  #status?: Phaser.GameObjects.Text;
  #keys?: Record<MovementDirection, Phaser.Input.Keyboard.Key[]>;
  #lastIntent = 0;
  #npcs: readonly NpcView[] = [];
  #npcSprites = new Map<string, NpcSprite>();
  #selectedNpcId: string | null = null;
  #placeMarkers = new Map<string, PlaceMarker>();
  #selectedPlaceId: string | null = null;
  #placeAvailable = false;
  #destination: PlayerPosition | null = null;
  #route: readonly PlayerPosition[] = [];
  /** Avance sobre la ruta planificada; no la distancia en línea recta. */
  #progress: RouteProgress | null = null;
  /** Última posición confirmada, para saber si un paso cruzó el destino. */
  #previousPosition: PlayerPosition | null = null;
  #routeGraphics?: Phaser.GameObjects.Graphics;
  #destinationMarker?: Phaser.GameObjects.Arc;
  #destinationLabel?: Phaser.GameObjects.Text;
  #zoomIndex = recalledZoomIndex();

  constructor(
    client: AuthoritativeMovementClient,
    isActive: () => boolean = () => true,
    onSelect: (npc: NpcView | null) => void = () => undefined,
    npcs: readonly NpcView[] = [],
    onSelectPlace: (placeId: string | null) => void = () => undefined,
    onDestinationChange: (status: DestinationStatus, point: PlayerPosition | null) => void = () =>
      undefined,
  ) {
    super('Neighborhood');
    this.#client = client;
    this.#isActive = isActive;
    this.#onSelect = onSelect;
    this.#npcs = npcs;
    this.#onSelectPlace = onSelectPlace;
    this.#onDestinationChange = onDestinationChange;
  }

  create(): void {
    const width = FIRST_NEIGHBORHOOD.width * SCALE;
    const height = FIRST_NEIGHBORHOOD.height * SCALE;
    const camera = this.cameras.main;
    camera.setBackgroundColor('#16120f');
    // La cámara nunca muestra terreno fuera de la escena, con cualquier zoom.
    camera.setBounds(0, 0, width, height);
    this.#zoomIndex = recalledZoomIndex();
    camera.setZoom(zoomFactor(this.#zoomIndex));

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

    this.#routeGraphics = this.add.graphics().setDepth(19);
    this.#destinationMarker = this.add
      .circle(0, 0, 12, DESTINATION_COLOR, 0.18)
      .setStrokeStyle(2, DESTINATION_COLOR, 1)
      .setDepth(25)
      .setVisible(false);
    this.#destinationLabel = this.add
      .text(0, 0, 'destino', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#ffe7bf',
        backgroundColor: '#1b1209cc',
        padding: { x: 2, y: 0 },
      })
      .setOrigin(0.5, 1)
      .setDepth(31)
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

    // Seguimiento suave dentro de los límites. A 1× el barrio completo cabe en
    // la escena, así que el encuadre es estable; con zoom, la cámara acompaña.
    // Con movimiento reducido el encuadre se actualiza sin suavizado.
    const lerp = followLerp(prefersReducedMotion());
    camera.startFollow(this.#player, true, lerp, lerp);

    for (const npc of this.#npcs) this.#upsertNpc(npc);
    this.#createPlaceMarkers();
    this.setPlaceSelection(this.#selectedPlaceId, this.#placeAvailable);

    // Un solo manejador resuelve el toque de la escena: primero un marcador de
    // lugar, después un vecino (que tiene su propia zona) y si no, un destino.
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.#handlePointerDown(pointer);
    });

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

  /**
   * Marcadores visibles de los siete lugares.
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
      this.#placeMarkers.set(place.id, { ring, radiusCircle });
    }
  }

  /**
   * Unidad de mundo por píxel CSS del canvas mostrado.
   *
   * Se mide el canvas real: el HUD y la maquetación del teléfono cambian su
   * tamaño, y `scale.displaySize` no siempre refleja el tamaño final aplicado
   * por CSS.
   */
  #worldPerCssPixel(): number {
    const canvas = this.game.canvas as HTMLCanvasElement | undefined;
    const rect =
      canvas !== undefined && typeof canvas.getBoundingClientRect === 'function'
        ? canvas.getBoundingClientRect()
        : null;
    const cssWidth = rect?.width ?? this.scale.displaySize.width;
    if (!(cssWidth > 0)) {
      return 1;
    }
    return this.scale.width / cssWidth;
  }

  /**
   * Radio de acierto de un marcador, en unidades del dominio, para un objetivo
   * táctil de 44 px CSS. Se convierte píxel CSS → píxel de escena
   * (`#worldPerCssPixel`), píxel de escena → miliunidad (`SCALE`) y se divide
   * por el zoom efectivo: al ampliar, un píxel de pantalla cubre menos mundo.
   */
  #placeTouchRadius(): number {
    return touchRadiusInWorld({
      touchCssPx: PLACE_TOUCH_CSS_PX,
      scenePixelsPerCssPixel: this.#worldPerCssPixel(),
      unitsPerScenePixel: SCALE,
      zoom: this.cameras.main.zoom,
    });
  }

  #handlePointerDown(pointer: Phaser.Input.Pointer): void {
    // Phaser entrega píxeles de escena; el dominio trabaja en miliunidades.
    // Convertir aquí evita comparar dos espacios de coordenadas distintos.
    const scenePoint = { x: pointer.worldX, y: pointer.worldY };
    const point = { x: scenePoint.x / SCALE, y: scenePoint.y / SCALE };
    const hit = findPlaceAtPoint(FIRST_NEIGHBORHOOD.places, point, this.#placeTouchRadius());
    if (hit !== null) {
      if (this.#destination !== null) {
        this.#clearDestination('cancelled');
      }
      this.#selectedPlaceId = hit.id;
      this.#onSelectPlace(hit.id);
      return;
    }
    if (this.#npcNear(scenePoint)) {
      return;
    }
    this.setDestination(point);
  }

  #npcNear(point: PlayerPosition): boolean {
    for (const [, sprite] of this.#npcSprites) {
      if (Math.hypot(sprite.container.x - point.x, sprite.container.y - point.y) < 24) {
        return true;
      }
    }
    return false;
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

  /**
   * Fija o cancela el destino del jugador. La posición de destino es solo una
   * petición de ruta: no se envía al servidor como coordenada.
   */
  /**
   * Paso manual desde los controles táctiles. Igual que el teclado, cancela
   * cualquier recorrido automático antes de enviar la intención.
   */
  manualStep(direction: MovementDirection): void {
    if (this.#destination !== null) {
      this.#clearDestination('cancelled');
    }
    void this.#client.intend(direction);
  }

  setDestination(point: PlayerPosition | null): void {
    if (point === null) {
      this.#clearDestination('cancelled');
      return;
    }
    const state = this.#client.state;
    const plan = planRoute(FIRST_NEIGHBORHOOD, state, point);
    if (!plan.ok) {
      this.#clearDestination(
        plan.reason === 'not_synchronized' ? 'not_synchronized' : 'unreachable',
        point,
      );
      return;
    }
    this.#destination = { x: Math.round(point.x), y: Math.round(point.y) };
    this.#route = plan.path;
    this.#progress = null;
    this.#previousPosition = state === null ? null : { x: state.x, y: state.y };
    this.#drawDestination(state === null ? null : { x: state.x, y: state.y });
    this.#onDestinationChange('walking', this.#destination);
  }

  /** `true` mientras hay un destino activo. */
  get hasDestination(): boolean {
    return this.#destination !== null;
  }

  /** Nivel de zoom actual (índice de la lista publicada). */
  get zoomIndexValue(): number {
    return this.#zoomIndex;
  }

  /** Sube un nivel de zoom y lo recuerda para la próxima apertura. */
  zoomIn(): number {
    return this.#applyZoom(stepZoomIndex(this.#zoomIndex, 1));
  }

  /** Baja un nivel de zoom y lo recuerda. */
  zoomOut(): number {
    return this.#applyZoom(stepZoomIndex(this.#zoomIndex, -1));
  }

  #applyZoom(index: number): number {
    this.#zoomIndex = rememberZoomIndex(index);
    const factor = zoomFactor(this.#zoomIndex);
    const ms = zoomTweenMs(prefersReducedMotion());
    if (ms === 0) {
      // Movimiento reducido: el nivel se aplica de inmediato, sin transición.
      this.cameras.main.setZoom(factor);
    } else {
      this.cameras.main.zoomTo(factor, ms, 'Sine.easeInOut');
    }
    return this.#zoomIndex;
  }

  #clearDestination(status: DestinationStatus, point: PlayerPosition | null = null): void {
    this.#destination = null;
    this.#route = [];
    this.#progress = null;
    this.#previousPosition = null;
    this.#routeGraphics?.clear();
    this.#destinationMarker?.setVisible(false);
    this.#destinationLabel?.setVisible(false);
    this.#onDestinationChange(status, point);
  }

  #drawDestination(from: PlayerPosition | null): void {
    const graphics = this.#routeGraphics;
    const destination = this.#destination;
    if (graphics === undefined || destination === null) {
      return;
    }
    graphics.clear();
    this.#destinationMarker
      ?.setPosition(destination.x * SCALE, destination.y * SCALE)
      .setVisible(true);
    this.#destinationLabel
      ?.setPosition(destination.x * SCALE, destination.y * SCALE - 14)
      .setVisible(true);
    graphics.lineStyle(2, ROUTE_COLOR, 0.6);
    let previous = from === null ? null : { x: from.x * SCALE, y: from.y * SCALE };
    for (const waypoint of this.#route) {
      const next = { x: waypoint.x * SCALE, y: waypoint.y * SCALE };
      if (previous !== null) {
        graphics.lineBetween(previous.x, previous.y, next.x, next.y);
      }
      previous = next;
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
    // Movimiento reducido: el personaje se queda quieto, sin animación de
    // respiración (doc 47 §12).
    if (!prefersReducedMotion()) {
      this.tweens.add({
        targets: [head, hair, body],
        y: '-=1',
        duration: 700 + (Math.round(x) % 200),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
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

  #pressedDirection(): MovementDirection | null {
    if (this.#keys === undefined) {
      return null;
    }
    for (const direction of ['north', 'south', 'east', 'west'] as const) {
      if (this.#keys[direction].some((key) => key.isDown)) {
        return direction;
      }
    }
    return null;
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

    if (!this.#isActive() || state === null) {
      return;
    }
    // El control manual siempre manda: cancela el destino automático.
    const pressed = this.#pressedDirection();
    if (pressed !== null) {
      if (this.#destination !== null) {
        this.#clearDestination('cancelled');
      }
      if (time - this.#lastIntent < INTENT_INTERVAL_MS) {
        return;
      }
      this.#lastIntent = time;
      void this.#client.intend(pressed);
      return;
    }
    if (this.#destination !== null) {
      this.#advanceTowardsDestination(time, state);
    }
  }

  /**
   * Aplica la decisión del planificador: una intención cardinal por vez, la
   * siguiente calculada con la posición ya confirmada por el servidor.
   */
  #advanceTowardsDestination(time: number, state: { x: number; y: number }): void {
    const destination = this.#destination;
    if (destination === null) {
      return;
    }
    const action = destinationTick({
      zone: FIRST_NEIGHBORHOOD,
      state,
      destination,
      previous: this.#previousPosition,
      progress: this.#progress,
      manualDirection: null,
      pending: this.#client.pending,
      now: time,
      lastIntentAt: this.#lastIntent,
      intervalMs: INTENT_INTERVAL_MS,
    });
    switch (action.kind) {
      case 'wait':
        return;
      case 'cancelled':
        this.#clearDestination('cancelled');
        return;
      case 'not_synchronized':
        this.#clearDestination('not_synchronized', action.point);
        return;
      case 'arrived':
        this.#clearDestination('arrived', action.point);
        return;
      case 'unreachable':
        this.#clearDestination('unreachable', action.point);
        return;
      case 'walk':
        this.#previousPosition = { x: state.x, y: state.y };
        this.#progress = action.progress;
        this.#route = action.route;
        this.#drawDestination({ x: state.x, y: state.y });
        this.#lastIntent = time;
        void this.#client.intend(action.direction);
    }
  }
}
