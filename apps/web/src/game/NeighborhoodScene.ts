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
 * - El plan local solo anticipa la línea. El servidor calcula y avanza la ruta.
 * - Un control direccional cancela el destino automático.
 *
 * Cámara (doc 47 §6.4):
 * - Sigue al personaje con suavidad, respeta los límites de la escena y usa
 *   niveles de zoom discretos. El nivel se conserva al abrir y cerrar el
 *   teléfono.
 */
import Phaser from 'phaser';
import { createActor } from './actor';
import { remainingPath, ConfirmedMotion, footDepth, smoothing } from './presentation';
import {
  FIRST_NEIGHBORHOOD,
  lookupZone,
  type Neighborhood,
  type PlayerPosition,
} from '@nemesis/domain';
import type { NpcView } from '../api/types';
import type { AuthoritativeMovementClient, MovementDirection } from './movementClient';
import { manifest } from 'virtual:pilot-world';
import { sectorStream } from './sectorStream';
import { drawSector, drawTerritoryScene } from './territory/drawTerritoryScene';
import { PILOT_PIXELS_PER_UNIT, pilotNeighborhoodScene } from './territory/pilotScene';
import { findPlaceAtPoint, touchRadiusInWorld } from './placeInteraction';
import { planRoute } from './routePlan';
import {
  DRAG_THRESHOLD_CSS_PX,
  clampZoomFactor,
  classifyPointerGesture,
  followLerp,
  nearestZoomIndex,
  recalledZoomIndex,
  rememberZoomIndex,
  stepZoomIndex,
  zoomByPinch,
  zoomByWheel,
  zoomFactor,
  zoomFactorLabel,
} from './cameraView';

const SCALE = PILOT_PIXELS_PER_UNIT;
const INTENT_INTERVAL_MS = 180;
/** El servidor avanza la ruta; se consulta como máximo ~2 veces/s, no por frame. */
const ROUTE_REFRESH_MS = 550;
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
  | 'none'
  | 'requesting'
  | 'cancelling'
  | 'walking'
  | 'arrived'
  | 'cancelled'
  | 'unreachable'
  | 'not_synchronized';

export type CameraMode = 'follow' | 'free';

export interface CameraUiState {
  readonly mode: CameraMode;
  readonly zoom: number;
  readonly zoomIndex: number;
  readonly zoomLabel: string;
  readonly canZoomIn: boolean;
  readonly canZoomOut: boolean;
}

interface PointerTrack {
  x: number;
  y: number;
  startX: number;
  startY: number;
  dragging: boolean;
}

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
  readonly #onCameraChange: (state: CameraUiState) => void;
  #player?: Phaser.GameObjects.Container;
  #actor?: ReturnType<typeof createActor>;
  #motion = new ConfirmedMotion();
  #lastSnapshot: AuthoritativeMovementClient['state'] = null;
  #reduced = false;
  #playerHalo?: Phaser.GameObjects.Ellipse;
  #stream?: ReturnType<typeof sectorStream>;
  #frames = 0;
  #windowStart = 0;
  #keys?: Record<MovementDirection, Phaser.Input.Keyboard.Key[]>;
  #lastIntent = 0;
  #npcs: readonly NpcView[] = [];
  #npcSprites = new Map<string, NpcSprite>();
  #selectedNpcId: string | null = null;
  #detail = false;
  #placeLabels: { text: Phaser.GameObjects.Text; bounds: Phaser.Geom.Rectangle }[] = [];
  #placeMarkers = new Map<string, PlaceMarker>();
  #selectedPlaceId: string | null = null;
  #placeAvailable = false;
  #destination: PlayerPosition | null = null;
  #route: readonly PlayerPosition[] = [];
  #pendingCancel: Promise<void> | null = null;
  #shownRouteId: string | null = null;
  #routeGraphics?: Phaser.GameObjects.Graphics;
  #destinationMarker?: Phaser.GameObjects.Arc;
  #destinationLabel?: Phaser.GameObjects.Text;
  #zoomIndex = recalledZoomIndex();
  #zoomTarget = zoomFactor(recalledZoomIndex());
  #cameraMode: CameraMode = 'follow';
  #pointers = new Map<number, PointerTrack>();
  #pinchStartDistance: number | null = null;
  #pinchStartZoom = 1;
  #pinchActive = false;
  #lastRefresh = 0;
  #refreshing = false;

  constructor(
    client: AuthoritativeMovementClient,
    isActive: () => boolean = () => true,
    onSelect: (npc: NpcView | null) => void = () => undefined,
    npcs: readonly NpcView[] = [],
    onSelectPlace: (placeId: string | null) => void = () => undefined,
    onDestinationChange: (status: DestinationStatus, point: PlayerPosition | null) => void = () =>
      undefined,
    onCameraChange: (state: CameraUiState) => void = () => undefined,
    readonly zone: Neighborhood = FIRST_NEIGHBORHOOD,
  ) {
    super('Neighborhood');
    this.#client = client;
    this.#isActive = isActive;
    this.#onSelect = onSelect;
    this.#npcs = npcs;
    this.#onSelectPlace = onSelectPlace;
    this.#onDestinationChange = onDestinationChange;
    this.#onCameraChange = onCameraChange;
  }

  create(): void {
    const width = this.zone.width * SCALE;
    const height = this.zone.height * SCALE;
    const camera = this.cameras.main;
    camera.setBackgroundColor('#16120f');
    // La cámara nunca muestra terreno fuera de la escena, con cualquier zoom.
    camera.setBounds(0, 0, width, height);
    this.#zoomIndex = recalledZoomIndex();
    this.#zoomTarget = zoomFactor(this.#zoomIndex);
    camera.setZoom(this.#zoomTarget);

    // Capas y elementos vienen del config de la escena, no de este archivo.
    const venue = lookupZone(this.zone.id)?.venue;
    if (venue) {
      // Mosaicos y mobiliario originales, alineados con los rectángulos P2.
      const floor = this.add.graphics();
      for (let y = 0; y < height; y += 40)
        for (let x = 0; x < width; x += 40) {
          floor.fillStyle((x + y) % 80 === 0 ? venue.floor : 0xf6deb4).fillRect(x, y, 39, 39);
          floor.fillStyle(0xa65a3a).fillCircle(x + 20, y + 20, 3);
        }
      for (const rect of this.zone.obstacles) {
        const x = rect.x * SCALE,
          y = rect.y * SCALE,
          w = rect.width * SCALE,
          h = rect.height * SCALE;
        floor.fillStyle(0x432817, 0.35).fillRoundedRect(x + 5, y + 7, w, h, 5);
        floor.fillStyle(0x743e25).fillRoundedRect(x, y, w, h, 5);
        floor.fillStyle(venue.furniture).fillRoundedRect(x + 3, y + 3, w - 6, h - 14, 4);
        if (rect.visualId?.startsWith('banco-')) {
          for (let i = 8; i < w - 32; i += 40)
            floor.fillStyle(0xdbefec).fillRoundedRect(x + i, y + 5, 31, 19, 4);
          continue;
        }
        for (let i = 12; i < w - 12; i += 22)
          for (let j = 10; j < h - 20; j += 28) {
            floor
              .fillStyle(i % 3 === 0 ? 0x398377 : 0xf2be58)
              .fillRoundedRect(x + i, y + j, 13, 16, 3);
            floor.fillStyle(0xffefca).fillRect(x + i, y + j + 5, 13, 4);
          }
      }
      this.add
        .text(width / 2, 70, this.zone.name.split(' · ')[0]!, {
          fontSize: '26px',
          color: '#fff3db',
          backgroundColor: '#21554c',
          padding: { x: 16, y: 8 },
        })
        .setOrigin(0.5);
      this.add
        .text(width / 2, height - 16, '↓ Salida', { fontSize: '18px', backgroundColor: '#21554c' })
        .setOrigin(0.5);
    } else
      this.#placeLabels = drawTerritoryScene(this, pilotNeighborhoodScene()).map((text) => ({
        text,
        bounds: text.getBounds(),
      }));

    const data = this.game.canvas.dataset;
    data['zone'] = this.zone.id;
    data['zoneHash'] = manifest.zones.find((z) => z.id === this.zone.id)?.contentHash ?? '';
    delete data['sectors'];
    if (this.zone.id === manifest.zoneId) {
      const stream = sectorStream(manifest, (features) => drawSector(this, features, SCALE));
      this.#stream = stream;
      window.addEventListener('online', stream.reconnect);
      const release = () => {
        window.removeEventListener('online', stream.reconnect);
        stream.destroy();
      };
      this.events.once('destroy', release);
      this.events.once('shutdown', release);
    }
    this.events.once('shutdown', () => {
      this.#stream = undefined;
      this.#pointers.clear();
      this.#npcSprites.clear();
      this.#placeMarkers.clear();
      this.#placeLabels = [];
      this.#pendingCancel = null;
    });
    this.#routeGraphics = this.add.graphics().setDepth(3.4);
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

    this.#actor = createActor(
      this,
      this.zone.spawn.x * SCALE,
      this.zone.spawn.y * SCALE,
      0xf97316,
      'Tú',
      'Tu personaje',
    );
    this.#actor.activity.setVisible(false);
    this.#player = this.#actor.container.setVisible(false);
    this.#reduced = prefersReducedMotion();
    this.#playerHalo = this.add
      .ellipse(this.zone.spawn.x * SCALE, this.zone.spawn.y * SCALE + 9, 18, 7, 0xffedd5, 0.25)
      .setDepth(3.5)
      .setVisible(false);

    // Seguimiento suave dentro de los límites. A 1× el barrio completo cabe en
    // la escena, así que el encuadre es estable; con zoom, la cámara acompaña.
    // Con movimiento reducido el encuadre se actualiza sin suavizado.
    const lerp = followLerp(prefersReducedMotion());
    camera.startFollow(this.#player, true, lerp, lerp);
    this.#emitCamera();

    for (const npc of this.#npcs) this.#upsertNpc(npc);
    this.#createPlaceMarkers();
    this.setPlaceSelection(this.#selectedPlaceId, this.#placeAvailable);

    // Toque/clic, arrastre y pellizco se distinguen por puntero. Un arrastre o
    // pellizco nunca fija destino; los controles HTML no llegan a Phaser.
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.#handlePointerDown(pointer);
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.#handlePointerMove(pointer);
    });
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      this.#handlePointerUp(pointer, true);
    });
    // Un puntero que termina fuera del lienzo no es un toque en el terreno:
    // sus coordenadas de mundo pueden ser (0, 0) y fijarían un destino falso.
    this.input.on('pointerupoutside', (pointer: Phaser.Input.Pointer) => {
      this.#handlePointerUp(pointer, false);
    });
    this.input.on(
      'wheel',
      (_pointer: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
        if (this.#isActive()) this.#applyContinuousZoom(zoomByWheel(this.#zoomTarget, dy));
      },
    );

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
    // Una pulsación breve puede empezar y terminar entre dos frames. Capturar
    // el inicio para interrumpir la ruta; update gestiona la tecla mantenida.
    for (const direction of ['north', 'south', 'east', 'west'] as const) {
      for (const key of this.#keys[direction]) {
        key.on('down', () => {
          if (!this.#isActive() || this.#destination === null || !this.#pressedDirection()) return;
          this.#lastIntent = this.time.now;
          this.manualStep(direction);
        });
      }
    }
  }

  /**
   * Marcadores visibles de los siete lugares.
   *
   * Se dibujan con `this.zone.places` (el mismo catálogo que valida el
   * servidor y que la escena ya pinta). No hay una segunda tabla de
   * coordenadas: `pilotNeighborhoodScene()` comprueba que cada punto de
   * interacción coincide con el dominio antes de dibujar.
   */
  #createPlaceMarkers(): void {
    for (const place of this.zone.places) {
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
    if (!this.#isActive()) return;
    this.#pointers.set(pointer.id, {
      x: pointer.x,
      y: pointer.y,
      startX: pointer.x,
      startY: pointer.y,
      dragging: false,
    });
    if (this.#pointers.size >= 2) {
      const [first, second] = [...this.#pointers.values()];
      if (first !== undefined && second !== undefined) {
        this.#pinchStartDistance = Math.hypot(second.x - first.x, second.y - first.y);
        this.#pinchStartZoom = this.#zoomTarget;
        this.#pinchActive = true;
        // Un pellizco es un gesto de cámara: no mueve al personaje ni fija
        // destino, y deja la cámara en modo libre coherente con el HUD.
        this.setCameraMode('free');
      }
    }
  }

  #handlePointerMove(pointer: Phaser.Input.Pointer): void {
    const tracked = this.#pointers.get(pointer.id);
    if (tracked === undefined) return;
    const previousX = tracked.x;
    const previousY = tracked.y;
    tracked.x = pointer.x;
    tracked.y = pointer.y;
    if (this.#pointers.size >= 2) {
      const [first, second] = [...this.#pointers.values()];
      if (first !== undefined && second !== undefined && this.#pinchStartDistance !== null) {
        const distance = Math.hypot(second.x - first.x, second.y - first.y);
        this.#applyContinuousZoom(
          zoomByPinch(this.#pinchStartZoom, this.#pinchStartDistance, distance),
        );
        for (const item of this.#pointers.values()) item.dragging = true;
      }
      return;
    }
    if (!tracked.dragging) {
      const gesture = classifyPointerGesture({
        pointers: this.#pointers.size,
        threshold: DRAG_THRESHOLD_CSS_PX * this.#worldPerCssPixel(),
        start: { x: tracked.startX, y: tracked.startY },
        current: { x: pointer.x, y: pointer.y },
      });
      if (gesture !== 'drag') return;
      tracked.dragging = true;
      // Arrastrar siempre pasa a cámara libre y actualiza el HUD: el modo y el
      // seguimiento real no pueden contradecirse.
      this.setCameraMode('free');
    }
    const camera = this.cameras.main;
    const zoom = camera.zoom > 0 ? camera.zoom : 1;
    camera.setScroll(
      camera.clampX(camera.scrollX - (pointer.x - previousX) / zoom),
      camera.clampY(camera.scrollY - (pointer.y - previousY) / zoom),
    );
  }

  #handlePointerUp(pointer: Phaser.Input.Pointer, insideCanvas: boolean): void {
    const tracked = this.#pointers.get(pointer.id);
    if (tracked === undefined) return;
    this.#pointers.delete(pointer.id);
    if (this.#pointers.size < 2) this.#pinchStartDistance = null;
    if (this.#pointers.size > 0) return;
    const wasPinch = this.#pinchActive;
    this.#pinchActive = false;
    if (!insideCanvas || !this.#isActive()) return;
    // La decisión no depende del modo de cámara ni de que el arrastre se haya
    // procesado: un puntero que se desplazó nunca fija destino.
    const gesture = classifyPointerGesture({
      pointers: 1,
      threshold: DRAG_THRESHOLD_CSS_PX * this.#worldPerCssPixel(),
      start: { x: tracked.startX, y: tracked.startY },
      current: { x: pointer.x, y: pointer.y },
    });
    if (tracked.dragging || wasPinch || gesture !== 'tap') return;
    this.#handleTap(pointer);
  }

  #handleTap(pointer: Phaser.Input.Pointer): void {
    // Phaser ya convierte pantalla → mundo con zoom y scroll de la cámara.
    const scenePoint = { x: pointer.worldX, y: pointer.worldY };
    const point = { x: scenePoint.x / SCALE, y: scenePoint.y / SCALE };
    const hit = findPlaceAtPoint(this.zone.places, point, this.#placeTouchRadius());
    if (hit !== null) {
      if (this.#destination !== null) {
        this.setDestination(null);
      }
      this.#selectedPlaceId = hit.id;
      this.#onSelectPlace(hit.id);
      return;
    }
    // Seleccionar solo al soltar: arrastrar desde un NPC sigue siendo cámara.
    let hitNpc: NpcSprite | undefined;
    for (const sprite of this.#npcSprites.values()) {
      const { x, y } = sprite.container;
      if (
        Math.abs(scenePoint.x - x) <= 11 &&
        scenePoint.y >= y - 32 &&
        scenePoint.y <= y + 3 &&
        (!hitNpc || y > hitNpc.container.y)
      )
        hitNpc = sprite;
    }
    if (hitNpc) {
      this.selectNpc(hitNpc.npcId);
      this.#onSelect(this.#npcs.find((npc) => npc.npcId === hitNpc.npcId) ?? null);
      return;
    }
    this.setDestination(point);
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
    if (this.resting) return;
    const command = this.#client.intend(direction);
    if (this.#destination !== null) this.#awaitCancellation(command);
  }

  #awaitCancellation(pending: Promise<void>): void {
    this.#clearDestination('cancelling');
    this.#pendingCancel = pending;
    void pending.then(() => {
      // Otro destino puede haber sustituido esta intención durante la espera.
      if (this.#pendingCancel !== pending) return;
      this.#pendingCancel = null;
      const state = this.#client.state;
      const route = state?.route;
      if (state && route?.status === 'active') {
        this.#syncServerRoute(state);
      } else if (route) {
        this.#clearDestination(
          route.status === 'arrived' ? 'arrived' : 'cancelled',
          route.destination,
        );
      } else {
        this.#clearDestination('not_synchronized');
      }
    });
  }

  resting = false;

  setDestination(point: PlayerPosition | null): void {
    if (this.resting && point) return;
    if (point === null) {
      if (this.#destination === null || this.#pendingCancel !== null) return;
      this.#awaitCancellation(this.#client.cancelTravel());
      return;
    }
    const state = this.#client.state;
    // La ruta del cliente es solo previsualización. El servidor calcula la
    // ruta canónica al recibir la intención de destino.
    const preview = planRoute(this.zone, state, point);
    if (!preview.ok) {
      // El servidor aún conserva el recorrido anterior; no perder su sondeo.
      if (this.#destination !== null || this.#pendingCancel !== null) return;
      this.#clearDestination(
        preview.reason === 'not_synchronized' ? 'not_synchronized' : 'unreachable',
        point,
      );
      return;
    }
    this.#pendingCancel = null;
    this.#destination = { x: Math.round(point.x), y: Math.round(point.y) };
    this.#route = preview.path;
    this.#shownRouteId = null;
    this.#drawDestination(state === null ? null : { x: state.x, y: state.y });
    this.#onDestinationChange('requesting', this.#destination);
    void this.#client.travelTo(this.#destination);
  }

  /** El servidor rechazó el destino (pared, borde o falta de sincronía). */
  notifyDestinationRejected(reason: string): void {
    if (this.#destination === null) return;
    const status: DestinationStatus =
      reason === 'not_synchronized' ? 'not_synchronized' : 'unreachable';
    this.#clearDestination(status, this.#destination);
    this.#lastSnapshot = null;
  }

  /** `true` mientras hay un destino activo. */
  get hasDestination(): boolean {
    return this.#destination !== null;
  }

  /** Nivel de zoom actual (índice de la lista publicada). */
  get zoomIndexValue(): number {
    return this.#zoomIndex;
  }

  get cameraModeValue(): CameraMode {
    return this.#cameraMode;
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
    this.#zoomTarget = zoomFactor(this.#zoomIndex);
    const camera = this.cameras.main;
    if (prefersReducedMotion()) {
      camera.setZoom(this.#zoomTarget);
      this.#clampFreeCamera();
    }
    this.#emitCamera();
    return this.#zoomIndex;
  }

  #applyContinuousZoom(factor: number): void {
    this.#zoomTarget = clampZoomFactor(factor);
    // La rueda y el pellizco también se recuerdan al reabrir el teléfono.
    this.#zoomIndex = rememberZoomIndex(nearestZoomIndex(this.#zoomTarget));
    if (prefersReducedMotion()) {
      this.cameras.main.setZoom(this.#zoomTarget);
      this.#clampFreeCamera();
    }
    this.#emitCamera();
  }

  #emitCamera(): void {
    this.#onCameraChange({
      mode: this.#cameraMode,
      zoom: this.#zoomTarget,
      zoomIndex: this.#zoomIndex,
      zoomLabel: zoomFactorLabel(this.#zoomTarget),
      canZoomIn: this.#zoomTarget < 3,
      canZoomOut: this.#zoomTarget > 1,
    });
  }

  /** Cambia entre seguimiento y cámara libre sin tocar la posición del jugador. */
  setCameraMode(mode: CameraMode): void {
    if (this.#cameraMode === mode) return;
    this.#cameraMode = mode;
    const camera = this.cameras.main;
    if (mode === 'free') {
      camera.stopFollow();
      this.#clampFreeCamera();
    } else if (this.#player !== undefined) {
      const lerp = followLerp(prefersReducedMotion());
      camera.startFollow(this.#player, true, lerp, lerp);
    }
    this.#emitCamera();
  }

  toggleCameraMode(): CameraMode {
    this.setCameraMode(this.#cameraMode === 'follow' ? 'free' : 'follow');
    return this.#cameraMode;
  }

  returnToFollow(): void {
    this.setCameraMode('follow');
  }

  #clampFreeCamera(): void {
    if (this.#cameraMode !== 'free') return;
    const camera = this.cameras.main;
    camera.setScroll(camera.clampX(camera.scrollX), camera.clampY(camera.scrollY));
  }

  #clearDestination(status: DestinationStatus, point: PlayerPosition | null = null): void {
    this.#destination = null;
    this.#route = [];
    this.#shownRouteId = null;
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

  selectNpc(id: string | null): void {
    this.#selectedNpcId = id;
    for (const [npcId, sprite] of this.#npcSprites) {
      sprite.halo.setAlpha(npcId === id ? 0.35 : 0);
      sprite.label.setVisible(npcId === id);
      sprite.activity.setVisible(npcId === id);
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
        sprite.container.destroy();
        sprite.halo.destroy();
        this.#npcSprites.delete(npcId);
      }
    }
    if (this.#selectedNpcId !== null && !seen.has(this.#selectedNpcId)) {
      this.#selectedNpcId = null;
      this.#onSelect(null);
    }
  }

  #upsertNpc(npc: NpcView, index = this.#npcSprites.size): void {
    const x = npc.positionX * SCALE;
    const y = npc.positionY * SCALE;
    const existing = this.#npcSprites.get(npc.npcId);
    if (existing !== undefined) {
      existing.container.setPosition(x, y).setDepth(footDepth(y));
      existing.label.setText(npc.displayName);
      existing.activity.setText(npc.activityLabel);
      existing.halo.setPosition(x, y - 8);
      return;
    }
    const halo = this.add
      .circle(x, y - 8, 12, 0xffe7bf, 1)
      .setDepth(3.5)
      .setAlpha(0);
    const { container, label, activity } = createActor(
      this,
      x,
      y,
      colorForNpc(index),
      npc.displayName,
      npc.activityLabel,
    );
    activity.setVisible(this.#selectedNpcId === npc.npcId);
    label.setVisible(this.#selectedNpcId === npc.npcId);
    this.#npcSprites.set(npc.npcId, { container, label, activity, halo, npcId: npc.npcId });
    if (this.#selectedNpcId === npc.npcId) halo.setAlpha(0.35).setPosition(x, y - 8);
  }

  #pressedDirection(): MovementDirection | null {
    if (
      typeof document !== 'undefined' &&
      document.activeElement?.matches('input, textarea, select, [contenteditable]')
    )
      return null;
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

  override update(time: number, delta = 1000 / 60): void {
    if (!this.#isActive()) {
      this.#windowStart = 0;
      this.#frames = 0;
      return;
    }
    if (!this.#windowStart) this.#windowStart = time;
    if (this.game?.canvas && time - this.#windowStart >= 1000) {
      const data = this.game.canvas.dataset;
      if (this.#stream) data['sectors'] = JSON.stringify(this.#stream.stats());
      data['sceneFps'] = String(Math.round((this.#frames * 1000) / (time - this.#windowStart)));
      data['actors'] = String(this.#npcSprites.size + 1);
      this.#frames = 0;
      this.#windowStart = time;
    }
    this.#frames++;
    const camera = this.cameras.main;
    const zoomDelta = this.#zoomTarget - camera.zoom;
    if (Math.abs(zoomDelta) > 0.001) {
      camera.setZoom(
        this.#reduced ? this.#zoomTarget : camera.zoom + zoomDelta * smoothing(delta, 0.22),
      );
    } else if (camera.zoom !== this.#zoomTarget) {
      camera.setZoom(this.#zoomTarget);
    }
    this.#clampFreeCamera();

    const state = this.#client.state;
    if (state !== null && this.#player !== undefined) {
      if (state.zoneId && state.zoneId !== this.zone.id) return;
      this.#stream?.follow(state.x, state.y);
      const pose = this.#motion.sample(state, delta, this.#reduced);
      const x = pose.x * SCALE,
        y = pose.y * SCALE;
      const detail = camera.zoom >= 1.5;
      if (
        detail !== this.#detail ||
        !this.#player.visible ||
        this.#player.x !== x ||
        this.#player.y !== y
      ) {
        this.#detail = detail;
        this.#player.setVisible(true).setPosition(x, y).setDepth(footDepth(y));
        this.#playerHalo?.setVisible(true).setPosition(x, y);
        // El rótulo es informativo. Al cruzarlo, conservar el marcador y
        // su radio táctil sin ocultar el cuerpo ni el nombre del jugador.
        const playerBounds = this.#player.getBounds();
        for (const { text, bounds } of this.#placeLabels) {
          // En vista general se conservan los marcadores y los nombres cercanos.
          const nearby = Math.hypot(bounds.centerX - x, bounds.centerY - y) <= camera.width / 2;
          text.setVisible(
            (detail || nearby) &&
              !Phaser.Geom.Intersects.RectangleToRectangle(playerBounds, bounds),
          );
        }
      }
      this.#actor?.pose(pose.facing, pose.walking && !this.#reduced, time);
    }

    if (state === null) {
      return;
    }
    // La ruta autoritativa viene del servidor; el cliente solo la dibuja y
    // consulta su avance a un ritmo acotado, nunca por frame.
    if (!this.#pendingCancel && this.#lastSnapshot !== state) {
      this.#lastSnapshot = state;
      this.#syncServerRoute(state);
    }

    // El control manual de teclado siempre manda: el servidor cancela la ruta
    // activa al recibir la intención cardinal.
    const pressed = this.#pressedDirection();
    if (pressed !== null) {
      if (time - this.#lastIntent < INTENT_INTERVAL_MS) {
        return;
      }
      this.#lastIntent = time;
      this.manualStep(pressed);
      return;
    }
    if (this.#destination !== null && time - this.#lastRefresh >= ROUTE_REFRESH_MS) {
      this.#lastRefresh = time;
      if (!this.#refreshing) {
        this.#refreshing = true;
        void this.#client.refresh().finally(() => {
          this.#refreshing = false;
        });
      }
    }
  }

  #syncServerRoute(state: {
    readonly x: number;
    readonly y: number;
    readonly route?: {
      readonly routeId: string;
      readonly travelled?: number;
      readonly status: 'active' | 'arrived' | 'cancelled' | 'replaced';
      readonly destination: { readonly x: number; readonly y: number };
      readonly path: readonly PlayerPosition[];
    } | null;
  }): void {
    const route = state.route;
    if (route === undefined || route === null) return;
    if (this.#destination === null) {
      if (route.status === 'active') {
        // Recarga o reconexión: se retoma la ruta persistida del servidor.
        this.#destination = { x: route.destination.x, y: route.destination.y };
        this.#route = remainingPath(route.path, route.travelled ?? 0);
        this.#shownRouteId = route.routeId;
        this.#drawDestination({ x: state.x, y: state.y });
        this.#onDestinationChange('walking', this.#destination);
      }
      return;
    }
    if (route.status === 'replaced') {
      // Otra sesión sustituyó la ruta: no se puede seguir mostrando la anterior.
      this.#clearDestination('cancelled', route.destination);
      return;
    }
    if (route.routeId !== this.#shownRouteId) {
      if (route.status !== 'active') {
        if (
          route.status === 'arrived' &&
          route.destination.x === this.#destination.x &&
          route.destination.y === this.#destination.y
        )
          this.#clearDestination('arrived', route.destination);
        return;
      }
      this.#shownRouteId = route.routeId;
      this.#destination = { x: route.destination.x, y: route.destination.y };
      this.#onDestinationChange('walking', this.#destination);
    }
    if (route.status === 'active') {
      this.#route = remainingPath(route.path, route.travelled ?? 0);
      this.#drawDestination({ x: state.x, y: state.y });
    } else if (route.status === 'arrived') {
      this.#clearDestination('arrived', route.destination);
    } else if (route.status === 'cancelled') {
      this.#clearDestination('cancelled', route.destination);
    }
  }
}
