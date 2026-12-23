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
import {
  FIRST_NEIGHBORHOOD,
  authoritativeNeighborhoodById,
  type Neighborhood,
  type PlayerPosition,
} from '@nemesis/domain';
import type { NpcView } from '../api/types';
import type { AuthoritativeMovementClient, MovementDirection } from './movementClient';
import { drawTerritoryScene } from './territory/drawTerritoryScene';
import { pilotNeighborhoodScene } from './territory/pilotScene';
import { loadPlayableScene } from './territory/playableScenes';
import { findPlaceAtPoint, touchRadiusInWorld } from './placeInteraction';
import { planRoute } from './routePlan';
import {
  clampCameraScroll,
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

/** Escala de dibujo del piloto (histórica); cada zona usa la de su config. */
const PILOT_SCALE = 0.04;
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
  'none' | 'cancelling' | 'walking' | 'arrived' | 'cancelled' | 'unreachable' | 'not_synchronized';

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
  /** Zona autoritativa activa y su config de contenido ya comprobada. */
  #zone: Neighborhood = FIRST_NEIGHBORHOOD;
  #zoneConfig = pilotNeighborhoodScene();
  /** Píxeles de escena por miliunidad de la zona activa. */
  #scale = PILOT_SCALE;
  readonly #isActive: () => boolean;
  readonly #onSelect: (npc: NpcView | null) => void;
  readonly #onSelectPlace: (placeId: string | null) => void;
  readonly #onDestinationChange: (status: DestinationStatus, point: PlayerPosition | null) => void;
  readonly #onCameraChange: (state: CameraUiState) => void;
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

  /** Id de la zona autoritativa dibujada ahora mismo. */
  get zoneId(): string {
    return this.#zone.id;
  }

  /**
   * Cambia la zona dibujada (D/E2). Solo se acepta una zona del registro
   * cerrado del dominio cuya escena de contenido coincida en tamaño,
   * edificios y lugares (paridad por id estable, como el piloto). La
   * posición la sigue mandando el servidor: la escena no se mueve sola.
   * Devuelve `false` si la zona no existe o la paridad falla, sin tocar nada.
   */
  setZone(zoneId: string): boolean {
    if (zoneId === this.#zone.id) return true;
    const zone = authoritativeNeighborhoodById(zoneId);
    if (zone === undefined) return false;
    let config;
    try {
      config =
        zone.id === FIRST_NEIGHBORHOOD.id ? pilotNeighborhoodScene() : loadPlayableScene(zone.id);
    } catch {
      return false;
    }
    if (config.size.width !== zone.width || config.size.height !== zone.height) return false;
    if (config.buildings.length !== zone.obstacles.length) return false;
    for (const obstacle of zone.obstacles) {
      const building = config.buildings.find((entry) => entry.id === obstacle.visualId);
      if (
        building === undefined ||
        building.x !== obstacle.x ||
        building.y !== obstacle.y ||
        building.width !== obstacle.width ||
        building.height !== obstacle.height
      ) {
        return false;
      }
    }
    for (const place of zone.places) {
      const point = config.interactionPoints.find((entry) => entry.locationId === place.id);
      if (
        point === undefined ||
        point.x !== place.x ||
        point.y !== place.y ||
        point.radius !== place.radius ||
        point.app !== place.app ||
        point.label !== place.name
      ) {
        return false;
      }
    }
    this.#zone = zone;
    this.#zoneConfig = config;
    // El piloto dibuja a su escala histórica; el resto usa la escala de su
    // config de contenido (`pixelsPerUnit`), para que 480×360 quepa en el
    // lienzo de 960×640 con cámara como el piloto.
    this.#scale =
      zone.id === FIRST_NEIGHBORHOOD.id
        ? PILOT_SCALE
        : (960 / config.size.width) * config.pixelsPerUnit;
    if (this.sys.isActive()) {
      this.scene.restart();
    }
    return true;
  }

  create(): void {
    const width = this.#zone.width * this.#scale;
    const height = this.#zone.height * this.#scale;
    const camera = this.cameras.main;
    camera.setBackgroundColor('#16120f');
    // La cámara nunca muestra terreno fuera de la escena, con cualquier zoom.
    camera.setBounds(0, 0, width, height);
    this.#zoomIndex = recalledZoomIndex();
    this.#zoomTarget = zoomFactor(this.#zoomIndex);
    camera.setZoom(this.#zoomTarget);

    // Capas y elementos vienen del config de la escena, no de este archivo.
    drawTerritoryScene(this, this.#zoneConfig);

    this.add
      .text(8, 8, `${this.#zone.name.toUpperCase()} · ${this.#zone.municipality.toUpperCase()} · FICTICIO · TEST_ONLY`, {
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
      this.#zone.spawn.x * this.#scale,
      this.#zone.spawn.y * this.#scale,
      0xf97316,
      'Tú',
      'Tu personaje',
    );
    this.#player.setDepth(22);
    this.#playerHalo = this.add
      .ellipse(
        this.#zone.spawn.x * this.#scale,
        this.#zone.spawn.y * this.#scale + 9,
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
        this.#applyContinuousZoom(zoomByWheel(this.#zoomTarget, dy));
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
          if (!this.#isActive() || this.#destination === null) return;
          this.#lastIntent = this.time.now;
          this.manualStep(direction);
        });
      }
    }
  }

  /**
   * Marcadores visibles de los siete lugares.
   *
   * Se dibujan con los lugares de la zona activa (el mismo catálogo que
   * valida el servidor). No hay una segunda tabla de coordenadas: la config
   * de la zona se comprueba contra el dominio por id antes de dibujar.
   */
  #createPlaceMarkers(): void {
    for (const place of this.#zone.places) {
      const x = place.x * this.#scale;
      const y = place.y * this.#scale;
      const radiusCircle = this.add
        .circle(x, y, place.radius * this.#scale, PLACE_COLOR, 0)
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
      unitsPerScenePixel: this.#scale,
      zoom: this.cameras.main.zoom,
    });
  }

  #handlePointerDown(pointer: Phaser.Input.Pointer): void {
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
    const worldWidth = this.#zone.width * this.#scale;
    const worldHeight = this.#zone.height * this.#scale;
    camera.setScroll(
      clampCameraScroll(
        camera.scrollX - (pointer.x - previousX) / zoom,
        camera.width,
        zoom,
        worldWidth,
      ),
      clampCameraScroll(
        camera.scrollY - (pointer.y - previousY) / zoom,
        camera.height,
        zoom,
        worldHeight,
      ),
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
    if (!insideCanvas) return;
    // La decisión no depende del modo de cámara ni de que el arrastre se haya
    // procesado: un puntero que se desplazó nunca fija destino.
    const gesture = classifyPointerGesture({
      pointers: 1,
      start: { x: tracked.startX, y: tracked.startY },
      current: { x: pointer.x, y: pointer.y },
    });
    if (tracked.dragging || wasPinch || gesture !== 'tap') return;
    this.#handleTap(pointer);
  }

  #handleTap(pointer: Phaser.Input.Pointer): void {
    // Phaser ya convierte pantalla → mundo con zoom y scroll de la cámara.
    const scenePoint = { x: pointer.worldX, y: pointer.worldY };
    const point = { x: scenePoint.x / this.#scale, y: scenePoint.y / this.#scale };
    const hit = findPlaceAtPoint(this.#zone.places, point, this.#placeTouchRadius());
    if (hit !== null) {
      if (this.#destination !== null) {
        this.setDestination(null);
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

  /**
   * Zona muerta alrededor de un vecino, en píxeles de escena. Es pequeña a
   * propósito: el toque en el propio vecino ya lo selecciona por su área
   * interactiva, y una zona grande impedía fijar destinos de calle cercanos.
   */
  #npcNear(point: PlayerPosition): boolean {
    const zoom = this.cameras.main.zoom > 0 ? this.cameras.main.zoom : 1;
    const radius = 24 / zoom;
    for (const [, sprite] of this.#npcSprites) {
      if (Math.hypot(sprite.container.x - point.x, sprite.container.y - point.y) < radius) {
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

  setDestination(point: PlayerPosition | null): void {
    if (point === null) {
      if (this.#destination === null || this.#pendingCancel !== null) return;
      this.#awaitCancellation(this.#client.cancelTravel());
      return;
    }
    this.#pendingCancel = null;
    const state = this.#client.state;
    // La ruta del cliente es solo previsualización. El servidor calcula la
    // ruta canónica al recibir la intención de destino.
    const preview = planRoute(this.#zone, state, point);
    if (!preview.ok) {
      this.#clearDestination(
        preview.reason === 'not_synchronized' ? 'not_synchronized' : 'unreachable',
        point,
      );
      return;
    }
    this.#destination = { x: Math.round(point.x), y: Math.round(point.y) };
    this.#route = preview.path;
    this.#shownRouteId = null;
    this.#drawDestination(state === null ? null : { x: state.x, y: state.y });
    this.#onDestinationChange('walking', this.#destination);
    void this.#client.travelTo(this.#destination);
  }

  /** El servidor rechazó el destino (pared, borde o falta de sincronía). */
  notifyDestinationRejected(reason: string): void {
    if (this.#destination === null) return;
    const status: DestinationStatus =
      reason === 'not_synchronized' ? 'not_synchronized' : 'unreachable';
    this.#clearDestination(status, this.#destination);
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
    const zoom = camera.zoom > 0 ? camera.zoom : 1;
    camera.setScroll(
      clampCameraScroll(camera.scrollX, camera.width, zoom, this.#zone.width * this.#scale),
      clampCameraScroll(camera.scrollY, camera.height, zoom, this.#zone.height * this.#scale),
    );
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
      ?.setPosition(destination.x * this.#scale, destination.y * this.#scale)
      .setVisible(true);
    this.#destinationLabel
      ?.setPosition(destination.x * this.#scale, destination.y * this.#scale - 14)
      .setVisible(true);
    graphics.lineStyle(2, ROUTE_COLOR, 0.6);
    let previous = from === null ? null : { x: from.x * this.#scale, y: from.y * this.#scale };
    for (const waypoint of this.#route) {
      const next = { x: waypoint.x * this.#scale, y: waypoint.y * this.#scale };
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
    const x = npc.positionX * this.#scale;
    const y = npc.positionY * this.#scale;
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
    const camera = this.cameras.main;
    const zoomDelta = this.#zoomTarget - camera.zoom;
    if (Math.abs(zoomDelta) > 0.001) {
      camera.setZoom(prefersReducedMotion() ? this.#zoomTarget : camera.zoom + zoomDelta * 0.22);
    } else if (camera.zoom !== this.#zoomTarget) {
      camera.setZoom(this.#zoomTarget);
    }
    this.#clampFreeCamera();

    const state = this.#client.state;
    if (state !== null && this.#player !== undefined) {
      const x = Phaser.Math.Linear(this.#player.x, state.x * this.#scale, 0.2);
      const y = Phaser.Math.Linear(this.#player.y, state.y * this.#scale, 0.2);
      this.#layoutPlayer(x, y);
      this.#status?.setText(
        `confirmado · v${state.version} · seq ${state.sequence} · (${state.x}, ${state.y})`,
      );
    }

    if (!this.#isActive() || state === null) {
      return;
    }
    // La ruta autoritativa viene del servidor; el cliente solo la dibuja y
    // consulta su avance a un ritmo acotado, nunca por frame.
    if (!this.#pendingCancel) this.#syncServerRoute(state);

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
        this.#route = route.path;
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
      if (route.status !== 'active') return;
      this.#shownRouteId = route.routeId;
      this.#route = route.path;
      this.#destination = { x: route.destination.x, y: route.destination.y };
      this.#onDestinationChange('walking', this.#destination);
    }
    if (route.status === 'active') {
      this.#route = route.path;
      this.#drawDestination({ x: state.x, y: state.y });
    } else if (route.status === 'arrived') {
      this.#clearDestination('arrived', route.destination);
    } else if (route.status === 'cancelled') {
      this.#clearDestination('cancelled', route.destination);
    }
  }
}
