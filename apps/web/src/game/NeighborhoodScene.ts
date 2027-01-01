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
import { actorVisualStateFor, npcVisualState, type ActorVisualState } from './actorState';
import { GAME_ASSETS } from './assets';
import { assetLoadFailures, loadedAssetCount, preloadGameAssets } from './sceneAssets';
import { ensureAtlasFrames, frameIndexFor, readAtlas } from './textureAtlas';
import { perfProbe, readHeapSnapshot } from './perfProbe';
import { remainingPath, ConfirmedMotion, footDepth, smoothing } from './presentation';
import {
  AMBIENT_DUST_INTERVAL_MS,
  AMBIENT_EFFECT_FRAMES,
  ambientEffectPlan,
  ambientLoopFrame,
  leafAnchors,
  type AmbientEffectPlan,
} from './territory/ambientEffects';
import { enterableDoors, findNearbyDoor, type DoorInfo } from './interiors/interiorTemplates';
import {
  DEFAULT_APPEARANCE,
  FIRST_NEIGHBORHOOD,
  type CharacterAppearance,
  type Neighborhood,
  type PlayerPosition,
} from '@nemesis/domain';
import type { NpcView } from '../api/types';
import type { AuthoritativeMovementClient, MovementDirection } from './movementClient';
import { drawTerritoryScene } from './territory/drawTerritoryScene';
import { PILOT_PIXELS_PER_UNIT, pilotNeighborhoodScene } from './territory/pilotScene';
import type { SectorLoader, SectorPartition, SettlementSectorPayload } from '@nemesis/geography';
import { PhaserGeographyStream, type SectorViewRenderer } from './geography/phaserGeography';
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
  readonly pose: ReturnType<typeof createActor>['pose'];
  npcId: string;
  visualState: ActorVisualState;
}

interface AmbientTransient {
  readonly image: Phaser.GameObjects.Image;
  readonly born: number;
  readonly life: number;
}

interface AmbientLeaf {
  readonly image: Phaser.GameObjects.Image;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly seed: number;
}

interface AmbientRipple {
  readonly image: Phaser.GameObjects.Image;
  readonly seed: number;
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

/**
 * La puerta seleccionada debe seguir al alcance en la posición confirmada.
 * Sin puerta seleccionada no hay nada que validar (el anfitrión no pide entrada).
 */
export function isSelectedDoorInReach(
  doors: readonly DoorInfo[],
  selected: DoorInfo | null,
  x: number,
  y: number,
): boolean {
  if (selected === null) return true;
  const found = findNearbyDoor(doors, x, y);
  return found !== null && found.buildingId === selected.buildingId;
}

/**
 * Valida la puerta capturada al pedir la entrada contra la posición confirmada
 * final. Si se pidió una puerta, se valida esa misma puerta aunque la
 * proximidad mutable se haya borrado; una proximidad borrada no prueba nada.
 * Sin puerta capturada ni cercana no hay entrada que validar.
 */
export function entryDoorStillInReach(
  doors: readonly DoorInfo[],
  captured: DoorInfo | null,
  fallback: DoorInfo | null,
  x: number,
  y: number,
): boolean {
  const selected = captured ?? fallback;
  if (selected === null) return true;
  return isSelectedDoorInReach(doors, selected, x, y);
}

export interface GeographySceneVisual {
  readonly partition: SectorPartition;
  readonly loader: SectorLoader;
}

export interface InteriorRoomVisual {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  /** Coordenadas locales en miliunidades. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface InteriorDoorVisual {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly connectsTo: string;
  readonly exterior: boolean;
}

export interface InteriorSceneVisual {
  readonly buildingId: string;
  readonly buildingName: string;
  readonly interiorName: string;
  readonly rooms: readonly InteriorRoomVisual[];
  readonly doors: readonly InteriorDoorVisual[];
  readonly exit: { readonly x: number; readonly y: number };
}

export interface NeighborhoodSceneOptions {
  readonly zone?: Neighborhood;
  readonly pixelsPerMilliunit?: number;
  readonly geography?: GeographySceneVisual;
  readonly interior?: InteriorSceneVisual;
}

/** Dibuja cada sector con la misma escala del paquete municipal. */
class PhaserSectorRenderer implements SectorViewRenderer {
  readonly #scene: Phaser.Scene;
  readonly #unit: number;
  readonly #objects = new Map<string, Phaser.GameObjects.GameObject[]>();

  constructor(scene: Phaser.Scene, pixelsPerUnit: number) {
    this.#scene = scene;
    this.#unit = pixelsPerUnit;
  }

  addSector(payload: SettlementSectorPayload): void {
    const data = payload.data;
    const graphics = this.#scene.add.graphics().setDepth(2);
    for (const road of data.roads) {
      graphics.fillStyle(0x35302a, 1);
      if (road.orientation === 'vertical') {
        graphics.fillRect(
          road.at * this.#unit,
          data.sector.bounds.y * this.#unit,
          road.width * this.#unit,
          data.sector.bounds.height * this.#unit,
        );
      } else {
        graphics.fillRect(
          data.sector.bounds.x * this.#unit,
          road.at * this.#unit,
          data.sector.bounds.width * this.#unit,
          road.width * this.#unit,
        );
      }
    }
    graphics.fillStyle(0x2f4a2e, 1);
    for (const park of data.parks) {
      graphics.fillEllipse(
        park.center.x * this.#unit,
        park.center.y * this.#unit,
        park.bounds.width * this.#unit,
        park.bounds.height * this.#unit,
      );
    }
    for (const building of data.buildings) {
      graphics.fillStyle(building.interactive ? 0x6f4a2f : 0x403a33, 1);
      graphics.fillRect(
        building.x * this.#unit,
        building.y * this.#unit,
        building.width * this.#unit,
        building.height * this.#unit,
      );
      graphics.lineStyle(1, building.interactive ? 0xffc46b : 0x5c554b, 1);
      graphics.strokeRect(
        building.x * this.#unit,
        building.y * this.#unit,
        building.width * this.#unit,
        building.height * this.#unit,
      );
    }
    graphics.fillStyle(0xf97316, 0.85);
    for (const portal of data.portals) {
      graphics.fillCircle(portal.point.x * this.#unit, portal.point.y * this.#unit, 5);
    }
    this.#objects.set(payload.sectorId, [graphics]);
  }

  removeSector(sectorId: string): void {
    for (const object of this.#objects.get(sectorId) ?? []) object.destroy();
    this.#objects.delete(sectorId);
  }

  setActiveSector(_sectorId: string): void {
    // La cámara del jugador ya identifica el sector activo; no se recolorea
    // cada carga para evitar parpadeos al cruzar un borde.
  }
}

export class NeighborhoodScene extends Phaser.Scene {
  readonly #client: AuthoritativeMovementClient;
  readonly #zone: Neighborhood;
  readonly #scale: number;
  readonly #geography?: GeographySceneVisual;
  readonly #interior?: InteriorSceneVisual;
  #stream?: PhaserGeographyStream;
  #streamBusy = false;
  #streamRefreshAt = 0;
  readonly #isActive: () => boolean;
  readonly #onSelect: (npc: NpcView | null) => void;
  readonly #onSelectPlace: (placeId: string | null) => void;
  readonly #onDestinationChange: (status: DestinationStatus, point: PlayerPosition | null) => void;
  readonly #onCameraChange: (state: CameraUiState) => void;
  readonly #onDoorChange: (door: DoorInfo | null) => void;
  readonly #onEnterDoor: (door: DoorInfo) => void;
  #player?: Phaser.GameObjects.Container;
  #actor?: ReturnType<typeof createActor>;
  #appearance: CharacterAppearance = DEFAULT_APPEARANCE;
  #motion = new ConfirmedMotion();
  #lastSnapshot: AuthoritativeMovementClient['state'] = null;
  #reduced = false;
  #playerHalo?: Phaser.GameObjects.Ellipse;
  #frames = 0;
  #windowStart = 0;
  #keys?: Record<MovementDirection, Phaser.Input.Keyboard.Key[]>;
  #lastIntent = 0;
  #npcs: readonly NpcView[] = [];
  #npcSprites = new Map<string, NpcSprite>();
  #selectedNpcId: string | null = null;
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
  #doors: readonly DoorInfo[] = [];
  #nearDoor: DoorInfo | null = null;
  #interactKey?: Phaser.Input.Keyboard.Key;
  #interacting = false;
  #phoneOpen = false;
  /** Entrada a interior en curso: no se aceptan destinos ni pasos nuevos. */
  #interiorEntryPending = false;
  /** Cola serial de cancelaciones de ruta pedidas antes de entrar. */
  #cancelChain: Promise<boolean> = Promise.resolve(true);
  #ambient: AmbientEffectPlan = {
    leaf: false,
    ripple: false,
    dust: false,
    sparkle: false,
    vehicleShadow: false,
    reduceMotion: false,
  };
  #effectsReady = false;
  /** IDs declarados del atlas de efectos → nombre de frame registrado por Phaser. */
  #effectFrames = new Map<string, string>();
  #leaves: AmbientLeaf[] = [];
  #ripples: AmbientRipple[] = [];
  #transients: AmbientTransient[] = [];
  #lastDust = 0;

  constructor(
    client: AuthoritativeMovementClient,
    isActive: () => boolean = () => true,
    onSelect: (npc: NpcView | null) => void = () => undefined,
    npcs: readonly NpcView[] = [],
    onSelectPlace: (placeId: string | null) => void = () => undefined,
    onDestinationChange: (status: DestinationStatus, point: PlayerPosition | null) => void = () =>
      undefined,
    onCameraChange: (state: CameraUiState) => void = () => undefined,
    onDoorChange: (door: DoorInfo | null) => void = () => undefined,
    onEnterDoor: (door: DoorInfo) => void = () => undefined,
    options: NeighborhoodSceneOptions = {},
  ) {
    super('Neighborhood');
    this.#client = client;
    this.#zone = options.zone ?? FIRST_NEIGHBORHOOD;
    this.#scale = options.pixelsPerMilliunit ?? PILOT_PIXELS_PER_UNIT;
    this.#geography = options.geography;
    this.#interior = options.interior;
    this.#isActive = isActive;
    this.#onSelect = onSelect;
    this.#npcs = npcs;
    this.#onSelectPlace = onSelectPlace;
    this.#onDestinationChange = onDestinationChange;
    this.#onCameraChange = onCameraChange;
    this.#onDoorChange = onDoorChange;
    this.#onEnterDoor = onEnterDoor;
  }

  /** `true` mientras el jugador está usando una puerta u objeto. */
  setInteracting(interacting: boolean): void {
    this.#interacting = interacting;
    // La entrada terminó (abierta o fallida) o el interior se cerró: el
    // exterior vuelve a aceptar destinos y pasos.
    if (!interacting) this.#interiorEntryPending = false;
  }

  /** El teléfono está abierto: estado visual real del actor. */
  setPhoneOpen(phoneOpen: boolean): void {
    this.#phoneOpen = phoneOpen;
  }

  /** Puerta que el jugador tiene al alcance en este momento. */
  get nearbyDoor(): DoorInfo | null {
    return this.#nearDoor;
  }

  preload(): void {
    preloadGameAssets(this);
  }

  /** Apariencia confirmada por el servidor para el personaje del jugador. */
  setPlayerAppearance(appearance: CharacterAppearance): void {
    if (
      appearance.skin === this.#appearance.skin &&
      appearance.hairStyle === this.#appearance.hairStyle &&
      appearance.hairColor === this.#appearance.hairColor &&
      appearance.outfit === this.#appearance.outfit &&
      appearance.accessory === this.#appearance.accessory
    ) {
      return;
    }
    this.#appearance = appearance;
    if (this.#actor === undefined || this.#player === undefined) return;
    const x = this.#player.x;
    const y = this.#player.y;
    const visible = this.#player.visible;
    this.#actor.container.destroy();
    this.#actor = createActor(this, x, y, 0xf97316, 'Tú', 'Tu personaje', { appearance });
    this.#actor.activity.setVisible(false);
    this.#player = this.#actor.container
      .setVisible(visible)
      .setPosition(x, y)
      .setDepth(footDepth(y));
    if (this.#cameraMode === 'follow') {
      const lerp = followLerp(this.#reduced);
      this.cameras.main.startFollow(this.#player, true, lerp, lerp);
    }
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
    this.#reduced = prefersReducedMotion();

    // En el municipio generado el contenido llega por sectores; el barrio
    // piloto conserva su configuración local autoritativa. El interior es un
    // plano local dibujado aquí, sin streaming municipal.
    if (this.#interior !== undefined) {
      this.#drawInterior(this.#interior, width, height);
    } else if (this.#geography === undefined) {
      const config = pilotNeighborhoodScene();
      this.#placeLabels = drawTerritoryScene(this, config).map((text) => ({
        text,
        bounds: text.getBounds(),
      }));
      this.#ambient = ambientEffectPlan(config, this.#reduced);
      this.#effectsReady =
        ensureAtlasFrames(this, GAME_ASSETS.effects.key) &&
        readAtlas(this, GAME_ASSETS.effects.key) !== null;
      this.#effectFrames = this.#resolveEffectFrames();
      this.#doors = enterableDoors(config);
      this.#createDoorMarkers();
      this.#createAmbient(config);
    } else {
      this.add.rectangle(width / 2, height / 2, width, height, 0x16120f).setDepth(-10);
    }

    this.events.once('shutdown', () => {
      this.#stream?.dispose();
      this.#stream = undefined;
      this.#pointers.clear();
      this.#npcSprites.clear();
      this.#placeMarkers.clear();
      this.#placeLabels = [];
      this.#pendingCancel = null;
      this.#nearDoor = null;
      this.#doors = [];
      this.#leaves = [];
      this.#ripples = [];
      this.#transients = [];
      this.#effectFrames = new Map();
      this.#onDoorChange(null);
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
      this.#zone.spawn.x * this.#scale,
      this.#zone.spawn.y * this.#scale,
      0xf97316,
      'Tú',
      'Tu personaje',
      { appearance: this.#appearance },
    );
    this.#actor.activity.setVisible(false);
    const canvasData = this.game?.canvas?.dataset;
    if (canvasData !== undefined) {
      canvasData['assetsLoaded'] = String(loadedAssetCount(this));
      canvasData['assetsFailed'] = assetLoadFailures(this).join(',') || 'none';
      canvasData['doors'] = String(this.#doors.length);
    }
    perfProbe.enter('neighborhood', {
      actors: this.#npcSprites.size + 1,
      assetsLoaded: loadedAssetCount(this),
      assetsFailed: assetLoadFailures(this).length,
    });
    this.#player = this.#actor.container.setVisible(false);
    this.#playerHalo = this.add
      .ellipse(
        this.#zone.spawn.x * this.#scale,
        this.#zone.spawn.y * this.#scale + 9,
        18,
        7,
        0xffedd5,
        0.25,
      )
      .setDepth(3.5)
      .setVisible(false);

    // Seguimiento suave dentro de los límites. A 1× el barrio completo cabe en
    // la escena, así que el encuadre es estable; con zoom, la cámara acompaña.
    // Con movimiento reducido el encuadre se actualiza sin suavizado.
    const lerp = followLerp(prefersReducedMotion());
    camera.startFollow(this.#player, true, lerp, lerp);
    this.#emitCamera();
    if (this.#interior === undefined) this.#startGeographyStream();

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
    this.#interactKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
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
    // Una pulsación breve puede empezar y terminar entre dos frames (más aún
    // con pocos FPS). Capturar el inicio envía la intención de inmediato, tenga
    // o no una ruta activa; update gestiona la tecla mantenida.
    for (const direction of ['north', 'south', 'east', 'west'] as const) {
      for (const key of this.#keys[direction]) {
        key.on('down', () => {
          if (!this.#isActive() || !this.#pressedDirection()) return;
          this.#lastIntent = this.time.now;
          this.manualStep(direction);
        });
      }
    }
  }

  /**
   * Plano interior: suelo, habitaciones, puertas y salida. Las coordenadas del
   * visual ya vienen normalizadas a miliunidades locales por `zoneClient`; la
   * colisión y la posición siguen viniendo del servidor.
   */
  #drawInterior(visual: InteriorSceneVisual, width: number, height: number): void {
    const scale = this.#scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x2a241e).setDepth(-10);
    const roomColors: Readonly<Record<string, number>> = {
      hall: 0x8a7658,
      living: 0x9a8060,
      kitchen: 0x8f7a5a,
      bedroom: 0x80705a,
      bathroom: 0x71808a,
      counter: 0x8a6f4a,
      ward: 0x84959a,
      office: 0x7d725e,
      classroom: 0x8f8668,
      storage: 0x6f6658,
    };
    for (const room of visual.rooms) {
      const color = roomColors[room.kind] ?? 0x7d725e;
      this.add
        .rectangle(
          (room.x + room.width / 2) * scale,
          (room.y + room.height / 2) * scale,
          room.width * scale,
          room.height * scale,
          color,
          1,
        )
        .setDepth(-8);
      this.add
        .rectangle(
          (room.x + room.width / 2) * scale,
          (room.y + room.height / 2) * scale,
          room.width * scale,
          room.height * scale,
          0x000000,
          0,
        )
        .setStrokeStyle(3, 0xd7c5a3, 0.85)
        .setDepth(-6);
      this.add
        .text((room.x + room.width / 2) * scale, (room.y + room.height / 2) * scale, room.name, {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: '#2b2117',
          align: 'center',
        })
        .setOrigin(0.5)
        .setDepth(-4);
    }
    for (const door of visual.doors) {
      const color = door.exterior ? 0x7cb342 : 0xe0b060;
      this.add
        .circle(door.x * scale, door.y * scale, 7, color, 0.95)
        .setStrokeStyle(2, 0x2b2117, 1)
        .setDepth(2);
    }
    this.add
      .circle(visual.exit.x * scale, visual.exit.y * scale, 14, 0x7cb342, 0.25)
      .setStrokeStyle(3, 0x7cb342, 1)
      .setDepth(3);
    this.add
      .text(12, 12, visual.buildingName, {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#ffe7bf',
        backgroundColor: '#1b1209cc',
        padding: { x: 6, y: 3 },
      })
      .setDepth(40);
  }

  #startGeographyStream(): void {
    const geography = this.#geography;
    if (geography === undefined) return;
    this.#stream = new PhaserGeographyStream({
      loader: geography.loader,
      partition: geography.partition,
      renderer: new PhaserSectorRenderer(this, this.#scale * 1_000),
      initialPoint: {
        x: this.#zone.spawn.x / 1_000,
        y: this.#zone.spawn.y / 1_000,
      },
    });
    this.#refreshStream();
  }

  #refreshStream(): void {
    if (this.#stream === undefined || this.#streamBusy) return;
    const state = this.#client.state;
    const point =
      state === null
        ? { x: this.#zone.spawn.x / 1_000, y: this.#zone.spawn.y / 1_000 }
        : { x: state.x / 1_000, y: state.y / 1_000 };
    this.#stream.setPlayerPosition(point);
    this.#streamBusy = true;
    void this.#stream
      .update()
      .catch(() => undefined)
      .finally(() => {
        this.#streamBusy = false;
      });
  }

  /**
   * Marcadores visibles de los siete lugares.
   *
   * Se dibujan con `this.#zone.places` (el mismo catálogo que valida el
   * servidor y que la escena ya pinta). No hay una segunda tabla de
   * coordenadas: `pilotNeighborhoodScene()` comprueba que cada punto de
   * interacción coincide con el dominio antes de dibujar.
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

  /** Marcadores de puerta con el icono real `door` del atlas ui-icons-v001. */
  #createDoorMarkers(): void {
    const key = GAME_ASSETS.icons.key;
    const ready = ensureAtlasFrames(this, key) && readAtlas(this, key) !== null;
    const atlas = ready ? readAtlas(this, key) : null;
    const frame = atlas === null ? null : frameIndexFor(atlas, 'door');
    const texture = ready ? this.textures.get(key) : null;
    for (const door of this.#doors) {
      if (texture !== null && frame !== null && texture.has(String(frame))) {
        this.add
          .image(door.x, door.y - 1, key, String(frame))
          .setOrigin(0.5, 1)
          .setScale(2)
          .setDepth(footDepth(door.y) + 0.05);
        continue;
      }
      // Fallback geométrico: umbral visible si falta el atlas de iconos.
      const g = this.add.graphics().setDepth(footDepth(door.y) + 0.05);
      g.fillStyle(0xf5c76b, 0.85).fillRect(door.x - 8, door.y - 12, 16, 12);
      g.fillStyle(0x3a2c22, 1).fillRect(door.x - 6, door.y - 10, 12, 10);
    }
  }

  /**
   * Resuelve los IDs del JSON de efectos (`leaf-a`, `ripple-a`…) al nombre de
   * frame que Phaser registró realmente (`String(frame)` numérico). Un ID sin
   * frame registrado no se dibuja: no se pide a la textura un nombre ausente.
   */
  #resolveEffectFrames(): Map<string, string> {
    const map = new Map<string, string>();
    const key = GAME_ASSETS.effects.key;
    if (!this.#effectsReady || !this.textures.exists(key)) return map;
    const atlas = readAtlas(this, key);
    if (atlas === null) return map;
    const texture = this.textures.get(key);
    const ids = [
      ...AMBIENT_EFFECT_FRAMES.leaf,
      ...AMBIENT_EFFECT_FRAMES.ripple,
      ...AMBIENT_EFFECT_FRAMES.dust,
      ...AMBIENT_EFFECT_FRAMES.sparkle,
      ...AMBIENT_EFFECT_FRAMES.shadow,
    ];
    for (const id of ids) {
      const index = frameIndexFor(atlas, id);
      if (index === null) continue;
      const name = String(index);
      if (texture.has(name)) map.set(id, name);
    }
    return map;
  }

  /** Efectos ambientales reales: hojas junto a vegetación y ondas si hay mar. */
  #createAmbient(config: ReturnType<typeof pilotNeighborhoodScene>): void {
    if (!this.#effectsReady) return;
    const key = GAME_ASSETS.effects.key;
    const leafFrame = this.#effectFrames.get('leaf-a');
    if (this.#ambient.leaf && leafFrame !== undefined) {
      for (const anchor of leafAnchors(config)) {
        const image = this.add
          .image(anchor.x, anchor.y, key, leafFrame)
          .setScale(2)
          .setAlpha(0.7)
          .setDepth(footDepth(anchor.y));
        this.#leaves.push({ image, anchorX: anchor.x, anchorY: anchor.y, seed: anchor.seed });
      }
    }
    const rippleFrame = this.#effectFrames.get('ripple-a');
    if (this.#ambient.ripple && rippleFrame !== undefined) {
      let seaIndex = 0;
      for (const feature of config.coastal) {
        if (feature.kind !== 'sea') continue;
        for (let index = 0; index < 3; index += 1) {
          const x = (feature.x + feature.width * (0.25 + 0.25 * index)) * config.pixelsPerUnit;
          const y = (feature.y + feature.height * 0.55) * config.pixelsPerUnit;
          const image = this.add
            .image(x, y, key, rippleFrame)
            .setScale(2)
            .setAlpha(0.55)
            .setDepth(footDepth(y));
          this.#ripples.push({ image, seed: index + seaIndex * 3 });
        }
        seaIndex += 1;
      }
    }
  }

  #spawnTransient(frameId: string, x: number, y: number, life: number, alpha = 1): void {
    if (!this.#effectsReady) return;
    const frame = this.#effectFrames.get(frameId);
    if (frame === undefined) return;
    const image = this.add
      .image(x, y, GAME_ASSETS.effects.key, frame)
      .setScale(2)
      .setAlpha(alpha)
      .setDepth(footDepth(y) - 0.01);
    this.#transients.push({ image, born: this.time.now, life });
  }

  #enterDoor(): void {
    if (this.#nearDoor === null || this.resting || this.#interiorEntryPending) return;
    this.setInteracting(true);
    this.#onEnterDoor(this.#nearDoor);
  }

  #updateDoor(x: number, y: number): void {
    const door = findNearbyDoor(this.#doors, x, y);
    if (door?.buildingId !== this.#nearDoor?.buildingId) {
      this.#nearDoor = door;
      this.#onDoorChange(door);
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
   * (`#worldPerCssPixel`), píxel de escena → miliunidad (`#scale`) y se divide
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
    if (this.resting || this.#interiorEntryPending) return;
    // Si un comando cardinal se está procesando no se encola otro paso. Un
    // comando retenido tras fallo de transporte se reanuda con la misma clave;
    // la tecla no genera un paso adicional.
    if (this.#client.processing) return;
    if (this.#client.pendingWork?.commandRetained) {
      void this.#client.resume();
      return;
    }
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
    if (this.#interiorEntryPending) return;
    if (this.resting && point) return;
    if (point === null) {
      if (this.#destination === null || this.#pendingCancel !== null) return;
      this.#awaitCancellation(this.#client.cancelTravel());
      return;
    }
    const state = this.#client.state;
    // La ruta del cliente es solo previsualización. El servidor calcula la
    // ruta canónica al recibir la intención de destino.
    const preview = planRoute(this.#zone, state, point);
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

  /**
   * `true` si hay una ruta exterior activa o trabajo exterior pendiente
   * (propio, pendiente de cancelar, confirmado por el servidor o aún en la
   * cadena del cliente). Un interior no se abre con ruta activa: el servidor
   * la seguiría avanzando con tiempo real.
   */
  get hasActiveRoute(): boolean {
    return (
      this.#destination !== null ||
      this.#pendingCancel !== null ||
      this.#client.state?.route?.status === 'active' ||
      this.#client.hasPendingWork
    );
  }

  /**
   * Barrera serializada de entrada: espera pasos cardinales en vuelo, destinos
   * y cancelaciones previas, descarta trabajo exterior aún no enviado y
   * confirma con el servidor que no queda una ruta activa. Devuelve `true`
   * solo entonces. Las llamadas concurrentes se encadenan en orden.
   */
  cancelActiveRoute(door?: DoorInfo): Promise<boolean> {
    this.#interiorEntryPending = true;
    const run = this.#cancelChain.then(() => this.#settleRouteForInterior(door));
    this.#cancelChain = run.then(
      () => true,
      () => true,
    );
    return run;
  }

  async #settleRouteForInterior(capturedDoor?: DoorInfo): Promise<boolean> {
    const settled = await this.#client.settleForInteriorEntry();
    const state = this.#client.state;
    const route = state?.route;
    if (route?.status === 'active') return false;
    if (!settled) return false;
    // La barrera pudo confirmar una posición fuera del radio de la puerta
    // seleccionada (por ejemplo un paso hacia fuera ya en vuelo): no se entra.
    // Se valida la puerta capturada al pedir la entrada, no la proximidad
    // mutable, que puede haberse borrado con la nueva posición.
    if (
      state !== undefined &&
      state !== null &&
      !entryDoorStillInReach(
        this.#doors,
        capturedDoor ?? null,
        this.#nearDoor,
        state.x * this.#scale,
        state.y * this.#scale,
      )
    ) {
      this.#updateDoor(state.x * this.#scale, state.y * this.#scale);
      return false;
    }
    if (this.#destination !== null || this.#pendingCancel !== null) {
      this.#pendingCancel = null;
      this.#clearDestination(
        route?.status === 'arrived' ? 'arrived' : 'cancelled',
        route?.destination ?? this.#destination,
      );
    }
    return true;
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
    if (status === 'arrived' && point !== null && this.#ambient.sparkle) {
      this.#spawnTransient('sparkle', point.x * this.#scale, point.y * this.#scale - 10, 520, 0.9);
    }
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
    for (const npc of npcs) {
      const sprite = this.#npcSprites.get(npc.npcId);
      if (sprite !== undefined) sprite.visualState = npcVisualState(npc.activityLabel);
    }
    if (this.#selectedNpcId !== null && !seen.has(this.#selectedNpcId)) {
      this.#selectedNpcId = null;
      this.#onSelect(null);
    }
  }

  #upsertNpc(npc: NpcView, index = this.#npcSprites.size): void {
    const x = npc.positionX * this.#scale;
    const y = npc.positionY * this.#scale;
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
    const { container, label, activity, pose } = createActor(
      this,
      x,
      y,
      colorForNpc(index),
      npc.displayName,
      npc.activityLabel,
      { variantIndex: index },
    );
    activity.setVisible(this.#selectedNpcId === npc.npcId);
    label.setVisible(this.#selectedNpcId === npc.npcId);
    this.#npcSprites.set(npc.npcId, {
      container,
      label,
      activity,
      halo,
      pose,
      npcId: npc.npcId,
      visualState: npcVisualState(npc.activityLabel),
    });
    if (this.#selectedNpcId === npc.npcId) halo.setAlpha(0.35).setPosition(x, y - 8);
  }

  #heldDirection(): MovementDirection | null {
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

  #pressedDirection(): MovementDirection | null {
    if (
      typeof document !== 'undefined' &&
      document.activeElement?.matches('input, textarea, select, [contenteditable]')
    )
      return null;
    return this.#heldDirection();
  }

  override update(time: number, delta = 1000 / 60): void {
    // Estado real de las teclas de Phaser para el arnés E2E, también cuando la
    // escena no procesa intenciones (app oculta o foco en un campo). Si una
    // tecla quedara pulsada, el arnés debe verlo y liberarla antes de seguir.
    const rawData = this.game?.canvas?.dataset;
    if (rawData !== undefined) {
      const held = this.#heldDirection() ?? '';
      if (rawData['movementPressed'] !== held) rawData['movementPressed'] = held;
    }
    if (!this.#isActive()) {
      this.#windowStart = 0;
      this.#frames = 0;
      return;
    }
    perfProbe.recordFrame(time);
    if (!this.#windowStart) this.#windowStart = time;
    if (this.game?.canvas && time - this.#windowStart >= 1000) {
      const data = this.game.canvas.dataset;
      data['sceneFps'] = String(Math.round((this.#frames * 1000) / (time - this.#windowStart)));
      data['actors'] = String(this.#npcSprites.size + 1);
      const frames = perfProbe.frameStats();
      if (frames !== null) {
        data['frameMsP50'] = frames.frameMsP50.toFixed(1);
        data['frameMsP95'] = frames.frameMsP95.toFixed(1);
        data['frameMsMax'] = frames.frameMsMax.toFixed(1);
        data['longFrames'] = String(frames.longFrames);
        data['frameSamples'] = String(frames.samples);
      }
      const heap = readHeapSnapshot();
      if (heap !== null) data['jsHeapUsedBytes'] = String(heap.usedBytes);
      else delete data['jsHeapUsedBytes'];
      perfProbe.setDetails({
        actors: this.#npcSprites.size + 1,
        assetsLoaded: loadedAssetCount(this),
        assetsFailed: assetLoadFailures(this).length,
      });
      this.#frames = 0;
      this.#windowStart = time;
    }
    this.#frames++;
    // Estado de la cola de movimiento para que el arnés E2E espere a que no
    // quede ninguna intención en vuelo entre pasos.
    const canvasData = this.game?.canvas?.dataset;
    if (canvasData !== undefined) {
      const pending = String(this.#client.pending ?? 0);
      if (canvasData['movementPending'] !== pending) canvasData['movementPending'] = pending;
    }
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
      const pose = this.#motion.sample(state, delta, this.#reduced);
      const x = pose.x * this.#scale,
        y = pose.y * this.#scale;
      if (!this.#player.visible || this.#player.x !== x || this.#player.y !== y) {
        this.#player.setVisible(true).setPosition(x, y).setDepth(footDepth(y));
        this.#playerHalo?.setVisible(true).setPosition(x, y);
        // El rótulo es informativo. Al cruzarlo, conservar el marcador y
        // su radio táctil sin ocultar el cuerpo ni el nombre del jugador.
        const playerBounds = this.#player.getBounds();
        for (const { text, bounds } of this.#placeLabels) {
          text.setVisible(!Phaser.Geom.Intersects.RectangleToRectangle(playerBounds, bounds));
        }
      }
      this.#actor?.pose(
        actorVisualStateFor({
          walking: pose.walking && !this.#reduced,
          resting: this.resting,
          interacting: this.#interacting,
          phone: this.#phoneOpen,
        }),
        pose.facing,
        time,
        !this.#reduced,
      );
      // La cercanía a la puerta usa la posición confirmada, no la
      // interpolación del render (contrato de FIRST_NEIGHBORHOOD.md).
      this.#updateDoor(state.x * this.#scale, state.y * this.#scale);
      if (
        this.#ambient.dust &&
        pose.walking &&
        !this.#reduced &&
        time - this.#lastDust >= AMBIENT_DUST_INTERVAL_MS
      ) {
        this.#lastDust = time;
        this.#spawnTransient('dust', x, y + 4, 420, 0.7);
      }
    }

    // Los NPC no son estatuas: respiran en reposo y se sientan cuando el
    // servidor confirma una actividad de descanso o comida.
    for (const sprite of this.#npcSprites.values()) {
      sprite.pose(sprite.visualState, 'south', time, !this.#reduced);
    }

    // Efectos ambientales: hojas, ondas y partículas de duración corta.
    for (const leaf of this.#leaves) {
      const seconds = time * 0.001;
      const frame = this.#effectFrames.get(ambientLoopFrame('leaf', time + leaf.seed * 130));
      leaf.image.setPosition(
        leaf.anchorX + Math.sin(seconds * 0.9 + leaf.seed) * 12,
        leaf.anchorY + ((seconds * 14 + leaf.seed * 9) % 36) - 10,
      );
      if (frame !== undefined) leaf.image.setFrame(frame);
    }
    for (const ripple of this.#ripples) {
      const frame = this.#effectFrames.get(ambientLoopFrame('ripple', time + ripple.seed * 150));
      if (frame !== undefined) ripple.image.setFrame(frame);
      ripple.image.setAlpha(0.4 + 0.25 * Math.sin(time / 700 + ripple.seed));
    }
    if (this.#transients.length > 0) {
      for (let index = this.#transients.length - 1; index >= 0; index -= 1) {
        const transient = this.#transients[index]!;
        const age = time - transient.born;
        if (age >= transient.life) {
          transient.image.destroy();
          this.#transients.splice(index, 1);
        } else {
          transient.image.setAlpha(1 - age / transient.life);
        }
      }
    }
    if (
      this.#interactKey !== undefined &&
      Phaser.Input.Keyboard.JustDown(this.#interactKey) &&
      this.#nearDoor !== null &&
      !this.resting
    ) {
      this.#enterDoor();
    }

    if (state === null) {
      return;
    }
    if (time - this.#streamRefreshAt >= 450) {
      this.#streamRefreshAt = time;
      this.#refreshStream();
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
      // Un paso por confirmación: si la intención anterior se está procesando
      // (en cola o con petición en vuelo) no se encola otra. Mantener la tecla
      // con red lenta llenaba la cola del cliente (queue_full). Un comando
      // retenido tras fallo de transporte no bloquea: la tecla lo reanuda.
      if (this.#client.processing) {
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
