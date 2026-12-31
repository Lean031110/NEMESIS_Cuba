/**
 * Escena Phaser de un interior de edificio.
 *
 * Se lanza encima del barrio, que queda pausado: así se conservan la posición
 * confirmada, la cámara, los NPC y la selección del lugar. El mobiliario se
 * carga de forma perezosa al entrar (`preloadInteriorAssets`) y se libera al
 * salir (`releaseInteriorAssets`). El movimiento es local y con colisiones
 * reales contra paredes y muebles; las acciones reutilizan contratos del
 * juego mediante callbacks.
 */
import Phaser from 'phaser';
import type { CharacterAppearance } from '@nemesis/domain';
import { createActor } from '../actor';
import { actorVisualStateFor } from '../actorState';
import { GAME_ASSETS, INTERIOR_ASSET_LIST } from '../assets';
import { footDepth } from '../presentation';
import {
  assetLoadFailures,
  loadedAssetCount,
  preloadInteriorAssets,
  releaseInteriorAssets,
} from '../sceneAssets';
import { ensureAtlasFrames, readAtlas } from '../textureAtlas';
import { perfProbe } from '../perfProbe';
import {
  INTERIOR_TEMPLATES,
  INTERIOR_ZOOM,
  buildInteriorLayout,
  exitTriggered,
  findInteriorInteractable,
  findInteriorPath,
  isWalkable,
  moveInInterior,
  planInteriorFloor,
  planInteriorFurniture,
  type InteriorAction,
  type InteriorLayout,
  type InteriorPoint,
  type InteriorTemplateId,
} from './interiorTemplates';
import type { MovementDirection } from '../movementClient';

const PLAYER_SPEED_PX_S = 135;

export interface InteriorUiState {
  readonly templateId: InteriorTemplateId;
  readonly label: string;
  readonly nearby: { readonly id: string; readonly label: string } | null;
}

export interface InteriorLaunchData {
  readonly templateId: InteriorTemplateId;
  readonly buildingId?: string;
  readonly appearance?: CharacterAppearance;
}

export interface InteriorSceneCallbacks {
  readonly onState: (state: InteriorUiState | null) => void;
  readonly onExit: () => void;
  readonly onInteract: (action: InteriorAction) => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const FLOOR_FALLBACK: Readonly<Record<string, number>> = Object.freeze({
  'interior-wood': 0x7a5a3a,
  'commercial-tile': 0x9a9488,
});

export class InteriorScene extends Phaser.Scene {
  readonly #callbacks: InteriorSceneCallbacks;
  #templateId: InteriorTemplateId = 'bodega';
  #appearance: CharacterAppearance | undefined;
  #layout!: InteriorLayout;
  #player?: Phaser.GameObjects.Container;
  #actor?: ReturnType<typeof createActor>;
  #position: InteriorPoint = { x: 0, y: 0 };
  #facing: MovementDirection = 'north';
  #path: InteriorPoint[] = [];
  #keys?: {
    up: Phaser.Input.Keyboard.Key[];
    down: Phaser.Input.Keyboard.Key[];
    left: Phaser.Input.Keyboard.Key[];
    right: Phaser.Input.Keyboard.Key[];
    interact: Phaser.Input.Keyboard.Key;
    exit: Phaser.Input.Keyboard.Key;
  };
  #reduced = false;
  #lastEmittedNearby: { readonly id: string; readonly label: string } | null | undefined =
    undefined;
  #exiting = false;
  #shutdown = true;
  #suspended = false;
  #resting = false;
  #pointerHandler?: (pointer: Phaser.Input.Pointer) => void;

  constructor(callbacks: InteriorSceneCallbacks) {
    super('Interior');
    this.#callbacks = callbacks;
  }

  init(data: InteriorLaunchData): void {
    this.#templateId = data.templateId in INTERIOR_TEMPLATES ? data.templateId : 'bodega';
    this.#appearance = data.appearance;
    this.#exiting = false;
    this.#path = [];
    this.#lastEmittedNearby = undefined;
    this.#shutdown = true;
    if (this.#suspended || this.#resting) this.#resetKeys();
  }

  /**
   * Suspende la entrada y el movimiento cuando Mundo deja de estar activo (por
   * ejemplo, al abrir otra app del teléfono). La escena, la posición y el
   * estado se conservan; al reanudar se vuelve a leer el teclado y el puntero.
   */
  setSuspended(suspended: boolean): void {
    if (this.#suspended === suspended) return;
    this.#suspended = suspended;
    if (suspended) this.#stopMovement();
  }

  /** `true` mientras la entrada está suspendida. */
  get suspended(): boolean {
    return this.#suspended;
  }

  /**
   * Aplica el estado autoritativo de descanso: sin movimiento manual ni ruta
   * BFS pendiente; la salida (botón, Escape o vano) sigue disponible.
   */
  setResting(resting: boolean): void {
    if (this.#resting === resting) return;
    this.#resting = resting;
    if (resting) this.#stopMovement();
  }

  /** `true` mientras el personaje descansa según el servidor. */
  get resting(): boolean {
    return this.#resting;
  }

  #stopMovement(): void {
    this.#path = [];
    this.#resetKeys();
  }

  #resetKeys(): void {
    if (this.#keys === undefined) return;
    const all = [
      ...this.#keys.up,
      ...this.#keys.down,
      ...this.#keys.left,
      ...this.#keys.right,
      this.#keys.interact,
      this.#keys.exit,
    ];
    for (const key of all) {
      const reset = (key as { reset?: () => void }).reset;
      if (typeof reset === 'function') reset.call(key);
    }
  }

  /**
   * Publica el estado visible del interior una sola vez por cambio real.
   * Se ignora después del apagado para no actualizar React sobre una escena
   * ya destruida.
   */
  #publishState(nearby: { readonly id: string; readonly label: string } | null): void {
    if (this.#shutdown) return;
    if (
      this.#lastEmittedNearby !== undefined &&
      this.#lastEmittedNearby?.id === nearby?.id &&
      this.#lastEmittedNearby?.label === nearby?.label
    ) {
      return;
    }
    this.#lastEmittedNearby = nearby;
    this.#callbacks.onState({
      templateId: this.#templateId,
      label: INTERIOR_TEMPLATES[this.#templateId].label,
      nearby,
    });
  }

  #writeDatasetPosition(): void {
    const data = this.game?.canvas?.dataset;
    if (data === undefined) return;
    data['interiorX'] = String(Math.round(this.#position.x));
    data['interiorY'] = String(Math.round(this.#position.y));
  }

  preload(): void {
    preloadInteriorAssets(this);
  }

  create(): void {
    this.#shutdown = false;
    this.#lastEmittedNearby = undefined;
    const layout = buildInteriorLayout(this.#templateId);
    const template = layout.template;
    this.#layout = layout;
    this.#reduced = prefersReducedMotion();
    this.#position = { x: template.entry.x, y: template.entry.y };
    this.#facing = template.entry.facing;

    const camera = this.cameras.main;
    camera.setBackgroundColor('#16120f');
    camera.setBounds(0, 0, layout.widthPx, layout.heightPx);
    camera.setZoom(INTERIOR_ZOOM);

    this.#drawFloor();
    this.#drawWalls();
    this.#drawFurniture();
    this.#drawExit(template.label);

    const actor = createActor(
      this,
      this.#position.x,
      this.#position.y,
      0xf97316,
      'Tú',
      template.label,
      { ...(this.#appearance !== undefined ? { appearance: this.#appearance } : {}) },
    );
    actor.activity.setVisible(false);
    actor.label.setVisible(false);
    this.#actor = actor;
    this.#player = actor.container;
    camera.startFollow(this.#player, true, 0.18, 0.18);

    const canvasData = this.game?.canvas?.dataset;
    if (canvasData !== undefined) {
      canvasData['interior'] = template.id;
      canvasData['interiorAssetsLoaded'] = String(loadedAssetCount(this, INTERIOR_ASSET_LIST));
      canvasData['interiorAssetsFailed'] = assetLoadFailures(this).join(',') || 'none';
    }
    perfProbe.enter('interior', {
      template: template.id,
      interiorAssetsLoaded: loadedAssetCount(this, INTERIOR_ASSET_LIST),
      interiorAssetsFailed: assetLoadFailures(this).length,
    });
    this.#writeDatasetPosition();

    this.#bindInput();
    // El HUD debe aparecer en cuanto se entra, sin esperar a un mueble cercano.
    this.#publishState(null);
    this.events.once('shutdown', () => {
      this.#shutdown = true;
      if (this.#pointerHandler !== undefined && this.input !== undefined) {
        this.input.off('pointerdown', this.#pointerHandler);
        this.#pointerHandler = undefined;
      }
      this.#keys = undefined;
      this.#player = undefined;
      this.#actor = undefined;
      this.#path = [];
      this.#lastEmittedNearby = undefined;
      releaseInteriorAssets(this);
      // Al volver al barrio se abre una ventana nueva: no se mezclan los
      // tiempos de fotograma del interior con los del barrio.
      perfProbe.enter('neighborhood');
      const data = this.game?.canvas?.dataset;
      if (data !== undefined) {
        delete data['interior'];
        delete data['interiorAssetsLoaded'];
        delete data['interiorAssetsFailed'];
        delete data['interiorX'];
        delete data['interiorY'];
      }
      this.#callbacks.onState(null);
    });
  }

  #drawFloor(): void {
    const plan = planInteriorFloor(this.#templateId);
    const key = GAME_ASSETS.terrain.key;
    const ready = ensureAtlasFrames(this, key) && readAtlas(this, key) !== null;
    const texture = ready ? this.textures.get(key) : null;
    if (texture !== null && plan.stamps.every((stamp) => texture.has(stamp.frame))) {
      const renderTexture = this.add
        .renderTexture(0, 0, plan.widthPx, plan.heightPx)
        .setOrigin(0, 0)
        .setDepth(0);
      for (const stamp of plan.stamps) {
        renderTexture.stamp(key, stamp.frame, stamp.column * plan.cellPx, stamp.row * plan.cellPx, {
          originX: 0,
          originY: 0,
          scale: plan.cellPx / 16,
        });
      }
      return;
    }
    // Fallback: suelo plano del color del material si falta el atlas de terreno.
    const g = this.add.graphics().setDepth(0);
    g.fillStyle(FLOOR_FALLBACK[plan.material] ?? 0x7a5a3a, 1).fillRect(
      0,
      0,
      plan.widthPx,
      plan.heightPx,
    );
    g.lineStyle(1, 0x000000, 0.12);
    for (let y = 0; y < plan.heightPx; y += plan.cellPx) {
      g.lineBetween(0, y, plan.widthPx, y);
    }
    for (let x = 0; x < plan.widthPx; x += plan.cellPx) {
      g.lineBetween(x, 0, x, plan.heightPx);
    }
  }

  #drawWalls(): void {
    const layout = this.#layout;
    const { widthPx, heightPx, wall, exitRect } = layout;
    const g = this.add.graphics().setDepth(footDepth(heightPx - wall) + 1);
    g.fillStyle(layout.template.wallColor, 1);
    g.fillRect(0, 0, widthPx, wall);
    g.fillRect(0, 0, wall, heightPx);
    g.fillRect(widthPx - wall, 0, wall, heightPx);
    g.fillRect(0, heightPx - wall, exitRect.x, wall);
    g.fillRect(
      exitRect.x + exitRect.width,
      heightPx - wall,
      widthPx - (exitRect.x + exitRect.width),
      wall,
    );
    // Zócalo claro y marco del vano de salida.
    g.fillStyle(0xf5e6c8, 0.16);
    g.fillRect(0, wall - 2, widthPx, 2);
    g.fillRect(wall - 2, 0, 2, heightPx);
    g.fillRect(widthPx - wall, 0, 2, heightPx);
    g.fillStyle(0xf5c76b, 0.85);
    g.fillRect(exitRect.x - 2, heightPx - wall, 2, wall);
    g.fillRect(exitRect.x + exitRect.width, heightPx - wall, 2, wall);
  }

  #drawFurniture(): void {
    const key = GAME_ASSETS.interiors.key;
    const ready = ensureAtlasFrames(this, key);
    const atlas = readAtlas(this, key);
    const texture = ready ? this.textures.get(key) : null;
    for (const plan of planInteriorFurniture(this.#templateId)) {
      const frame = String(plan.spec.frame);
      if (texture !== null && atlas !== null && texture.has(frame)) {
        this.add
          .image(plan.x, plan.y, key, frame)
          .setOrigin(0.5, 28 / 32)
          .setDepth(footDepth(plan.y))
          .setScale(1);
        continue;
      }
      // Fallback geométrico: bloque del tamaño real de la huella del mueble.
      const g = this.add.graphics().setDepth(footDepth(plan.y));
      const width = plan.spec.footprint.width;
      const height = plan.spec.footprint.height;
      g.fillStyle(0x1a1410, 0.3).fillEllipse(plan.x, plan.y, width, 4);
      g.fillStyle(0x8a6a4a, 1).fillRoundedRect(
        plan.x - width / 2,
        plan.y - height,
        width,
        height,
        2,
      );
      g.fillStyle(0xd7b184, 0.7).fillRect(plan.x - width / 2, plan.y - height, width, 2);
    }
  }

  #drawExit(label: string): void {
    const exit = this.#layout.exitRect;
    const centerX = exit.x + exit.width / 2;
    const g = this.add.graphics().setDepth(6);
    g.fillStyle(0xf5c76b, 0.35).fillRect(exit.x + 10, exit.y - 6, exit.width - 20, 6);
    g.fillStyle(0xfff1d2, 0.5).fillRect(centerX - 10, exit.y + 12, 20, 8);
    this.add
      .text(centerX, exit.y - 12, 'Salida', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#fff1d2',
        backgroundColor: '#1b1209cc',
        padding: { x: 3, y: 1 },
      })
      .setOrigin(0.5, 1)
      .setDepth(30);
    this.add
      .text(this.#layout.wall + 8, this.#layout.wall + 6, label, {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#f7d9a0',
        backgroundColor: '#1b1209aa',
        padding: { x: 3, y: 1 },
      })
      .setDepth(30);
  }

  #bindInput(): void {
    this.#pointerHandler = (pointer: Phaser.Input.Pointer) => {
      if (this.#shutdown || this.#exiting || this.#suspended || this.#resting) return;
      const target = { x: pointer.worldX, y: pointer.worldY };
      if (!isWalkable(this.#layout, target.x, target.y)) return;
      const path = findInteriorPath(this.#layout, this.#position, target);
      if (path !== null) this.#path = [...path];
    };
    this.input.on('pointerdown', this.#pointerHandler);
    const keyboard = this.input.keyboard;
    if (keyboard === null) return;
    this.#keys = {
      up: [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      ],
      down: [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      ],
      left: [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      ],
      right: [
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      ],
      interact: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      exit: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC),
    };
  }

  /** Acción del botón táctil o de la tecla E. */
  interact(): void {
    if (this.#shutdown || this.#exiting || this.#suspended || this.#resting) return;
    const hit = findInteriorInteractable(this.#layout, this.#position);
    if (hit === null) return;
    this.#callbacks.onInteract(hit.interactable.action);
  }

  /** Salir del interior (botón, Escape o vano de salida). */
  exitInterior(): void {
    if (this.#shutdown || this.#exiting || this.#suspended) return;
    this.#exiting = true;
    this.#callbacks.onExit();
  }

  #pressedDirection(): { x: number; y: number; facing: MovementDirection } | null {
    if (this.#keys === undefined) return null;
    if (
      typeof document !== 'undefined' &&
      document.activeElement?.matches('input, textarea, select, [contenteditable]')
    ) {
      return null;
    }
    let x = 0;
    let y = 0;
    if (this.#keys.left.some((key) => key.isDown)) x -= 1;
    if (this.#keys.right.some((key) => key.isDown)) x += 1;
    if (this.#keys.up.some((key) => key.isDown)) y -= 1;
    if (this.#keys.down.some((key) => key.isDown)) y += 1;
    if (x === 0 && y === 0) return null;
    const facing: MovementDirection =
      Math.abs(x) > Math.abs(y) ? (x < 0 ? 'west' : 'east') : y < 0 ? 'north' : 'south';
    const length = Math.hypot(x, y) || 1;
    return { x: x / length, y: y / length, facing };
  }

  override update(time: number, delta = 1000 / 60): void {
    if (this.#shutdown || this.#exiting || this.#player === undefined) return;
    // Oculta para el jugador: no se procesan teclas, puntero ni movimiento.
    // Se limpia el estado de las teclas para que una pulsación oculta no se
    // ejecute al volver a Mundo.
    if (this.#suspended) {
      this.#resetKeys();
      return;
    }
    perfProbe.recordFrame(time);
    const keys = this.#keys;
    if (keys !== undefined) {
      if (Phaser.Input.Keyboard.JustDown(keys.interact)) this.interact();
      if (Phaser.Input.Keyboard.JustDown(keys.exit)) {
        this.exitInterior();
        return;
      }
    }
    if (this.#resting) {
      this.#path = [];
      this.#resetKeys();
      if (this.#actor !== undefined) {
        this.#actor.pose(actorVisualStateFor({ walking: false }), this.#facing, time, false);
      }
      const sleepingHit = findInteriorInteractable(this.#layout, this.#position);
      const sleepingNearby =
        sleepingHit === null
          ? null
          : { id: sleepingHit.interactable.id, label: sleepingHit.interactable.label };
      this.#publishState(sleepingNearby);
      return;
    }
    const step = (PLAYER_SPEED_PX_S * Math.min(delta, 100)) / 1000;
    const manual = this.#pressedDirection();
    let moved = false;
    let facing = this.#facing;
    if (manual !== null) {
      this.#path = [];
      const before = this.#position;
      const next = moveInInterior(this.#layout, before, manual.x * step, manual.y * step);
      moved = next.x !== before.x || next.y !== before.y;
      this.#position = next;
      facing = manual.facing;
    } else if (this.#path.length > 0) {
      let remaining = step;
      while (remaining > 0 && this.#path.length > 0) {
        const target = this.#path[0]!;
        const deltaX = target.x - this.#position.x;
        const deltaY = target.y - this.#position.y;
        const distance = Math.hypot(deltaX, deltaY);
        if (distance <= 0.001) {
          this.#path.shift();
          continue;
        }
        const travel = Math.min(remaining, distance);
        const moveX = (deltaX / distance) * travel;
        const moveY = (deltaY / distance) * travel;
        const before = this.#position;
        const next = moveInInterior(this.#layout, before, moveX, moveY);
        this.#position = next;
        moved = moved || next.x !== before.x || next.y !== before.y;
        if (Math.abs(moveX) > Math.abs(moveY)) facing = moveX < 0 ? 'west' : 'east';
        else facing = moveY < 0 ? 'north' : 'south';
        if (next.x === before.x && next.y === before.y) {
          this.#path = [];
          break;
        }
        remaining -= travel;
        if (Math.hypot(target.x - next.x, target.y - next.y) <= 0.75) this.#path.shift();
      }
    }
    this.#facing = facing;
    if (moved) {
      this.#player
        .setPosition(this.#position.x, this.#position.y)
        .setDepth(footDepth(this.#position.y));
      this.#writeDatasetPosition();
    }
    if (this.#actor !== undefined) {
      this.#actor.pose(
        actorVisualStateFor({ walking: moved && !this.#reduced }),
        this.#facing,
        time,
        !this.#reduced,
      );
    }
    if (exitTriggered(this.#layout, this.#position.x, this.#position.y)) {
      this.exitInterior();
      return;
    }
    const hit = findInteriorInteractable(this.#layout, this.#position);
    const nearby = hit === null ? null : { id: hit.interactable.id, label: hit.interactable.label };
    this.#publishState(nearby);
  }
}
