/**
 * Regresión del ciclo de vida real de `InteriorScene`: creación, emisión
 * inicial del HUD, movimiento, colisiones, interacciones, salida, liberación
 * del atlas y reentrada sin listeners ni escenas duplicadas.
 *
 * Phaser se sustituye por un anfitrión mínimo con texturas, caché de
 * metadatos y eventos reales en memoria; el resto de la escena (plantillas,
 * colisiones, BFS, atlas y callbacks) es el código de producción.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GAME_ASSETS, metadataKey } from '../assets';
import {
  INTERIOR_TEMPLATES,
  INTERIOR_TEMPLATE_IDS,
  buildInteriorLayout,
  type InteriorAction,
  type InteriorTemplateId,
} from './interiorTemplates';
import type { InteriorUiState } from './InteriorScene';
import { perfProbe } from '../perfProbe';

const phaserState = vi.hoisted(() => ({
  keyState: new Map<number, boolean>(),
  justPressed: new Set<number>(),
  codes: {
    W: 87,
    A: 65,
    S: 83,
    D: 68,
    UP: 38,
    DOWN: 40,
    LEFT: 37,
    RIGHT: 39,
    E: 69,
    ESC: 27,
  } as const,
}));

vi.mock('phaser', () => {
  class Scene {
    constructor(public readonly key?: string) {}
  }
  return {
    default: {
      Scene,
      Input: {
        Keyboard: {
          KeyCodes: phaserState.codes,
          JustDown: (key: { readonly code: number }) => {
            if (!phaserState.justPressed.has(key.code)) return false;
            phaserState.justPressed.delete(key.code);
            return true;
          },
        },
      },
    },
  };
});

const { InteriorScene } = await import('./InteriorScene');

type Loose = Record<string, unknown>;

interface Emitter {
  readonly listeners: Map<string, Set<(...args: unknown[]) => void>>;
  on(event: string, handler: (...args: unknown[]) => void): void;
  once(event: string, handler: (...args: unknown[]) => void): void;
  off(event: string, handler: (...args: unknown[]) => void): void;
  emit(event: string, ...args: unknown[]): void;
  count(event: string): number;
}

function createEmitter(): Emitter {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const add = (event: string, handler: (...args: unknown[]) => void) => {
    const set = listeners.get(event) ?? new Set();
    set.add(handler);
    listeners.set(event, set);
  };
  const remove = (event: string, handler: (...args: unknown[]) => void) => {
    listeners.get(event)?.delete(handler);
  };
  return {
    listeners,
    on: add,
    once: (event, handler) => {
      const wrapped = (...args: unknown[]) => {
        remove(event, wrapped);
        handler(...args);
      };
      add(event, wrapped);
    },
    off: remove,
    emit: (event, ...args) => {
      for (const handler of [...(listeners.get(event) ?? [])]) handler(...args);
    },
    count: (event) => listeners.get(event)?.size ?? 0,
  };
}

/** Objeto encadenable para los GameObject de Phaser que solo se dibujan. */
function chainable(overrides: Loose = {}): Loose {
  const target: Loose = { ...overrides };
  const proxy: Loose = new Proxy(target, {
    get(object, property) {
      if (typeof property === 'symbol') return undefined;
      if (property === 'then') return undefined;
      if (property === 'frame') return object['frame'] ?? { name: '0' };
      if (property in object) return object[property];
      return () => proxy;
    },
  });
  return proxy;
}

function imageObject(): Loose {
  const frame = { name: '0' };
  const proxy: Loose = new Proxy({} as Loose, {
    get(_object, property) {
      if (typeof property === 'symbol') return undefined;
      if (property === 'then') return undefined;
      if (property === 'frame') return frame;
      if (property === 'setFrame') {
        return (name: string) => {
          frame.name = name;
          return proxy;
        };
      }
      return () => proxy;
    },
  });
  return proxy;
}

function interiorsMetadata(): unknown {
  const raw = JSON.parse(
    readFileSync(
      new URL(
        '../../../../../assets/generated/interiors/furniture-atlas-v001.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ) as { cell: unknown; grid: unknown; frames: unknown };
  return {
    schema: 'furniture',
    cell: raw.cell,
    grid: raw.grid,
    frames: raw.frames,
  };
}

const TERRAIN_METADATA = {
  schema: 'terrain',
  cell: { width: 16, height: 16 },
  grid: { columns: 16, rows: 16 },
  frames: [],
  families: [
    { id: 'interior-wood', row: 0, centerColumns: [0, 1, 2, 3], maskColumns: {} },
    { id: 'commercial-tile', row: 1, centerColumns: [0, 1, 2, 3], maskColumns: {} },
  ],
};

const CITIZENS_METADATA = {
  schema: 'citizens',
  cell: { width: 16, height: 24 },
  grid: { columns: 29, rows: 8 },
  frames: [{ row: 0 }],
  families: [],
};

interface Harness {
  readonly scene: InstanceType<typeof InteriorScene>;
  readonly callbacks: {
    readonly onState: ReturnType<typeof vi.fn<(state: InteriorUiState | null) => void>>;
    readonly onExit: ReturnType<typeof vi.fn<() => void>>;
    readonly onInteract: ReturnType<typeof vi.fn<(action: InteriorAction) => void>>;
  };
  readonly dataset: Record<string, string>;
  readonly positions: { x: number; y: number }[];
  readonly events: Emitter;
  readonly inputEvents: Emitter;
  enter(templateId: InteriorTemplateId): void;
  shutdown(): void;
  step(frames?: number, delta?: number): void;
  setKey(code: number, down: boolean): void;
  press(code: number): void;
  tap(x: number, y: number): void;
  position(): { x: number; y: number };
  textures: Map<string, Set<string>>;
  metadata: Map<string, unknown>;
  pointerListeners(): number;
}

function createHarness(): Harness {
  const callbacks = {
    onState: vi.fn<(state: InteriorUiState | null) => void>(),
    onExit: vi.fn<() => void>(),
    onInteract: vi.fn<(action: InteriorAction) => void>(),
  };
  const scene = new InteriorScene(callbacks);
  const dataset: Record<string, string> = {};
  const positions: { x: number; y: number }[] = [];
  const textures = new Map<string, Set<string>>();
  const metadata = new Map<string, unknown>();
  const events = createEmitter();
  const inputEvents = createEmitter();
  const loadEvents = createEmitter();
  const furnitureMetadata = interiorsMetadata();

  const preloadWorld = () => {
    textures.set(GAME_ASSETS.terrain.key, new Set(['__BASE']));
    metadata.set(metadataKey(GAME_ASSETS.terrain.key), TERRAIN_METADATA);
    textures.set(GAME_ASSETS.citizens.key, new Set(['__BASE']));
    metadata.set(metadataKey(GAME_ASSETS.citizens.key), CITIZENS_METADATA);
  };
  preloadWorld();

  const add = {
    renderTexture: () => chainable(),
    graphics: () => chainable(),
    image: () => imageObject(),
    ellipse: () => chainable(),
    text: () => chainable(),
    container: () => {
      const holder: { proxy?: Loose } = {};
      holder.proxy = chainable({
        setPosition: (x: number, y: number) => {
          positions.push({ x, y });
          return holder.proxy;
        },
      });
      return holder.proxy;
    },
  };

  const host: Loose = {
    add,
    cameras: { main: chainable() },
    events,
    input: {
      on: inputEvents.on,
      off: inputEvents.off,
      keyboard: {
        addKey: (code: number) => ({
          code,
          get isDown() {
            return phaserState.keyState.get(code) === true;
          },
          reset: () => {
            phaserState.keyState.delete(code);
            phaserState.justPressed.delete(code);
          },
        }),
      },
    },
    load: {
      listenerCount: (event: string) => loadEvents.count(event),
      on: loadEvents.on,
      image: (key: string) => {
        textures.set(key, new Set());
      },
      json: (key: string) => {
        if (key === metadataKey(GAME_ASSETS.interiors.key)) {
          metadata.set(key, furnitureMetadata);
        }
      },
    },
    textures: {
      exists: (key: string) => textures.has(key),
      get: (key: string) => {
        const frames = textures.get(key);
        if (frames === undefined) throw new Error(`textura ausente: ${key}`);
        return {
          has: (name: string) => frames.has(name),
          add: (name: string) => frames.add(name),
        };
      },
      remove: (key: string) => textures.delete(key),
    },
    cache: {
      json: {
        get: (key: string) => metadata.get(key),
        remove: (key: string) => metadata.delete(key),
      },
    },
    game: { canvas: { dataset } },
  };
  Object.assign(scene as unknown as Loose, host);

  let clock = 0;
  return {
    scene,
    callbacks,
    dataset,
    positions,
    events,
    inputEvents,
    textures,
    metadata,
    pointerListeners: () => inputEvents.count('pointerdown'),
    enter: (templateId) => {
      scene.init({ templateId });
      scene.preload();
      scene.create();
    },
    shutdown: () => {
      events.emit('shutdown');
    },
    step: (frames = 1, delta = 100) => {
      for (let index = 0; index < frames; index += 1) {
        clock += delta;
        scene.update(clock, delta);
      }
    },
    setKey: (code, down) => {
      if (down) phaserState.keyState.set(code, true);
      else phaserState.keyState.delete(code);
    },
    press: (code) => {
      phaserState.justPressed.add(code);
    },
    tap: (x, y) => {
      for (const handler of [...(inputEvents.listeners.get('pointerdown') ?? [])]) {
        handler({ worldX: x, worldY: y });
      }
    },
    position: () => ({
      x: Number(dataset['interiorX'] ?? NaN),
      y: Number(dataset['interiorY'] ?? NaN),
    }),
  };
}

beforeEach(() => {
  phaserState.keyState.clear();
  phaserState.justPressed.clear();
  perfProbe.reset();
});

describe('InteriorScene: entrada, HUD y plantillas', () => {
  it('emite el estado inicial en create() para las cinco plantillas con nearby null', () => {
    for (const templateId of INTERIOR_TEMPLATE_IDS) {
      const harness = createHarness();
      harness.enter(templateId);
      const expectedLabel = INTERIOR_TEMPLATES[templateId].label;
      expect(harness.callbacks.onState).toHaveBeenCalledTimes(1);
      expect(harness.callbacks.onState).toHaveBeenCalledWith({
        templateId,
        label: expectedLabel,
        nearby: null,
      });
      expect(harness.dataset['interior']).toBe(templateId);
      expect(harness.dataset['interiorAssetsLoaded']).toBe('1');
      expect(harness.dataset['interiorAssetsFailed']).toBe('none');
      // El HUD queda visible sin moverse ni acercarse a muebles: el botón de
      // salida nace de `nearby: null` y el estado ya contiene la etiqueta.
      const initial = harness.callbacks.onState.mock.calls[0]?.[0];
      expect(initial?.label).toBe(expectedLabel);
      expect(initial?.nearby).toBeNull();
      harness.step(5);
      expect(harness.callbacks.onState).toHaveBeenCalledTimes(1);
      harness.shutdown();
    }
  });

  it('la salida está disponible de inmediato aunque no haya ningún mueble cerca', () => {
    const harness = createHarness();
    harness.enter('bodega');
    expect(harness.callbacks.onState.mock.calls[0]?.[0]?.nearby).toBeNull();
    harness.scene.exitInterior();
    expect(harness.callbacks.onExit).toHaveBeenCalledTimes(1);
    // Una segunda pulsación no duplica la salida.
    harness.scene.exitInterior();
    expect(harness.callbacks.onExit).toHaveBeenCalledTimes(1);
  });

  it('cada plantilla ofrece su interacción al alcance y la ejecuta con su acción real', () => {
    const expectedActions: Record<InteriorTemplateId, InteriorAction> = {
      bodega: { kind: 'app', app: 'economy' },
      mercado: { kind: 'app', app: 'economy' },
      consultorio: { kind: 'app', app: 'profile' },
      escuela: { kind: 'app', app: 'missions' },
      casa: { kind: 'rest' },
    };
    for (const templateId of INTERIOR_TEMPLATE_IDS) {
      const harness = createHarness();
      harness.enter(templateId);
      const interactable = INTERIOR_TEMPLATES[templateId].interactables[0]!;
      harness.tap(interactable.x, interactable.y);
      for (let frame = 0; frame < 160; frame += 1) {
        harness.step(1);
        const state = harness.callbacks.onState.mock.calls.at(-1)?.[0];
        if (state?.nearby?.id === interactable.id) break;
      }
      const state = harness.callbacks.onState.mock.calls.at(-1)?.[0];
      expect(state?.nearby, `interacción ${templateId}`).toEqual({
        id: interactable.id,
        label: interactable.label,
      });
      harness.scene.interact();
      expect(harness.callbacks.onInteract).toHaveBeenCalledTimes(1);
      expect(harness.callbacks.onInteract).toHaveBeenCalledWith(expectedActions[templateId]);
      harness.shutdown();
    }
  });
});

describe('InteriorScene: movimiento y salidas', () => {
  it('se mueve con teclado y respeta paredes y muebles con colisión', () => {
    const harness = createHarness();
    harness.enter('bodega');
    const start = harness.position();
    expect(start).toEqual({ x: 320, y: 406 });

    // Teclado: la tecla D mueve a la derecha.
    harness.setKey(phaserState.codes.D, true);
    harness.step(4);
    harness.setKey(phaserState.codes.D, false);
    expect(harness.position().x).toBeGreaterThan(start.x);

    // Pared izquierda: mantener A detiene al jugador en el muro, sin atravesarlo.
    harness.setKey(phaserState.codes.A, true);
    harness.step(80);
    harness.setKey(phaserState.codes.A, false);
    const atWall = harness.position();
    // El paso máximo es 13,5 px: se detiene antes de cruzar el límite de 39 px.
    expect(atWall.x).toBeGreaterThanOrEqual(39);
    expect(atWall.x).toBeLessThanOrEqual(52);

    // Mostrador: desde la entrada, avanzar a la derecha y subir se detiene
    // en el borde inferior de la huella del mostrador (y = 300 + radio 7).
    const counterHarness = createHarness();
    counterHarness.enter('bodega');
    counterHarness.setKey(phaserState.codes.RIGHT, true);
    counterHarness.step(9);
    counterHarness.setKey(phaserState.codes.RIGHT, false);
    const beforeUp = counterHarness.position();
    expect(beforeUp.x).toBeGreaterThan(410);
    counterHarness.setKey(phaserState.codes.UP, true);
    counterHarness.step(40);
    counterHarness.setKey(phaserState.codes.UP, false);
    const blocked = counterHarness.position();
    // El paso de 13,5 px se detiene antes del borde del mostrador (307 px).
    expect(blocked.y).toBeGreaterThanOrEqual(307);
    expect(blocked.y).toBeLessThanOrEqual(320);
  });

  it('se mueve por toque con ruta BFS hasta un punto transitable', () => {
    const harness = createHarness();
    harness.enter('bodega');
    harness.tap(200, 220);
    harness.step(90);
    const position = harness.position();
    expect(position.x).toBeLessThan(320);
    expect(position.y).toBeLessThan(406);
    expect(Number.isFinite(position.x) && Number.isFinite(position.y)).toBe(true);
  });

  it('un toque hacia el interior junto al umbral de salida no saca al personaje', () => {
    const harness = createHarness();
    harness.enter('bodega');
    const start = harness.position();
    const threshold = buildInteriorLayout('bodega').exitRect.y - 2;
    const stepPx = (135 * 10) / 1000;
    // Baja con pasos de 10 ms (1,35 px) hasta quedar a menos de un paso del
    // umbral de salida, sin cruzarlo.
    harness.setKey(phaserState.codes.DOWN, true);
    for (let guard = 0; guard < 20; guard += 1) {
      if (harness.position().y + stepPx >= threshold) break;
      harness.step(1, 10);
    }
    harness.setKey(phaserState.codes.DOWN, false);
    const nearExit = harness.position();
    expect(nearExit.y).toBeGreaterThan(start.y);
    expect(nearExit.y).toBeLessThan(threshold);
    expect(harness.callbacks.onExit).not.toHaveBeenCalled();

    // Toque hacia dentro: la ruta reconstruida no puede usar la celda del vano
    // (y = 416) como primer waypoint ni cruzar el disparador.
    harness.tap(320, 250);
    harness.step(1);
    expect(harness.callbacks.onExit).not.toHaveBeenCalled();
    expect(harness.position().y).toBeLessThan(nearExit.y);
    harness.step(12);
    expect(harness.callbacks.onExit).not.toHaveBeenCalled();
    expect(harness.position().y).toBeLessThan(nearExit.y);
    harness.shutdown();
  });

  it('un toque explícito dentro del disparador de salida recorre la ruta y sale', () => {
    const harness = createHarness();
    harness.enter('bodega');
    const exit = buildInteriorLayout('bodega').exitRect;
    harness.tap(exit.x + exit.width / 2, exit.y + 4);
    harness.step(40);
    expect(harness.callbacks.onExit).toHaveBeenCalledTimes(1);
    harness.shutdown();
  });

  it('sale con Escape, con el botón y cruzando el vano de salida', () => {
    const escape = createHarness();
    escape.enter('bodega');
    escape.press(phaserState.codes.ESC);
    escape.step(1);
    expect(escape.callbacks.onExit).toHaveBeenCalledTimes(1);
    escape.step(3);
    expect(escape.callbacks.onExit).toHaveBeenCalledTimes(1);

    const doorway = createHarness();
    doorway.enter('bodega');
    doorway.setKey(phaserState.codes.DOWN, true);
    doorway.step(30);
    doorway.setKey(phaserState.codes.DOWN, false);
    expect(doorway.callbacks.onExit).toHaveBeenCalledTimes(1);

    const button = createHarness();
    button.enter('mercado');
    button.scene.exitInterior();
    expect(button.callbacks.onExit).toHaveBeenCalledTimes(1);
  });
});

describe('InteriorScene: reentrada, liberación y apagado', () => {
  it('al salir del interior la sonda abre una ventana nueva para el barrio', () => {
    const harness = createHarness();
    harness.enter('bodega');
    harness.step(4);
    expect(perfProbe.snapshot()).toMatchObject({ scene: 'interior' });
    expect(perfProbe.frameStats()?.samples).toBe(3);
    harness.shutdown();
    // No quedan tiempos del interior ni se mezclan con el primer frame del barrio.
    expect(perfProbe.snapshot()).toMatchObject({ scene: 'neighborhood', frames: null });
    expect(perfProbe.recordFrame(10_000)).toBe(false);
    expect(perfProbe.recordFrame(10_020)).toBe(true);
    expect(perfProbe.frameStats()).toMatchObject({ samples: 1, frameMsP50: 20 });
  });

  it('libera el atlas interior al salir, lo recarga con frames y no duplica listeners', () => {
    const harness = createHarness();
    // Diez ciclos cubren la medición de fugas pedida para dispositivo físico.
    for (let cycle = 1; cycle <= 10; cycle += 1) {
      harness.enter('bodega');
      expect(harness.callbacks.onState).toHaveBeenCalledTimes(cycle * 2 - 1);
      expect(harness.callbacks.onState.mock.calls.at(-1)?.[0]).toEqual({
        templateId: 'bodega',
        label: 'Bodega',
        nearby: null,
      });
      expect(harness.dataset['interior']).toBe('bodega');
      expect(harness.dataset['interiorAssetsLoaded']).toBe('1');
      expect(harness.textures.has(GAME_ASSETS.interiors.key)).toBe(true);
      // El mobiliario real está registrado, también después de reentrar.
      const frames = harness.textures.get(GAME_ASSETS.interiors.key)!;
      expect(frames.has('0')).toBe(true);
      expect(frames.has('23')).toBe(true);
      expect(harness.textures.get(GAME_ASSETS.terrain.key)?.has('commercial-tile:center:0')).toBe(
        true,
      );
      expect(harness.pointerListeners()).toBe(1);

      harness.shutdown();
      const callsAfterShutdown = harness.callbacks.onState.mock.calls.length;
      expect(harness.callbacks.onState).toHaveBeenLastCalledWith(null);
      expect(harness.callbacks.onState).toHaveBeenCalledTimes(cycle * 2);
      expect(harness.pointerListeners()).toBe(0);
      expect(harness.textures.has(GAME_ASSETS.interiors.key)).toBe(false);
      expect(harness.metadata.has(metadataKey(GAME_ASSETS.interiors.key))).toBe(false);
      expect(harness.textures.has(GAME_ASSETS.terrain.key)).toBe(true);
      expect(harness.dataset['interior']).toBeUndefined();
      expect(harness.dataset['interiorAssetsLoaded']).toBeUndefined();
      expect(harness.dataset['interiorX']).toBeUndefined();
      // Actualizar o interactuar después de apagar no emite nada ni lanza.
      harness.step(5);
      harness.scene.interact();
      harness.scene.exitInterior();
      harness.shutdown();
      expect(harness.callbacks.onState).toHaveBeenCalledTimes(callsAfterShutdown);
      expect(harness.callbacks.onInteract).not.toHaveBeenCalled();
      expect(harness.callbacks.onExit).not.toHaveBeenCalled();
    }
    // Un solo estado inicial y un solo null por ciclo: ni escenas ni
    // listeners duplicados tras varias entradas y salidas.
    expect(harness.callbacks.onState.mock.calls).toHaveLength(20);
    expect(harness.callbacks.onState.mock.calls.filter((call) => call[0] === null)).toHaveLength(
      10,
    );
    expect(harness.textures.has(GAME_ASSETS.interiors.key)).toBe(false);
    expect(harness.metadata.has(metadataKey(GAME_ASSETS.interiors.key))).toBe(false);
    expect(harness.textures.has(GAME_ASSETS.terrain.key)).toBe(true);
    expect(harness.pointerListeners()).toBe(0);
  });
});

describe('InteriorScene: suspensión al abrir otra app', () => {
  it('no ejecuta teclas, interacciones, puntero ni movimiento oculto y conserva la escena', () => {
    const harness = createHarness();
    harness.enter('bodega');
    const interactable = INTERIOR_TEMPLATES.bodega.interactables[0]!;
    harness.tap(interactable.x, interactable.y);
    for (let frame = 0; frame < 160; frame += 1) {
      harness.step(1);
      const state = harness.callbacks.onState.mock.calls.at(-1)?.[0];
      if (state?.nearby?.id === interactable.id) break;
    }
    expect(harness.callbacks.onState.mock.calls.at(-1)?.[0]?.nearby?.id).toBe(interactable.id);
    const beforeSuspend = harness.position();
    const stateCalls = harness.callbacks.onState.mock.calls.length;

    // Abrir Chat/Perfil/Economía: Mundo deja de estar activo.
    harness.scene.setSuspended(true);
    expect(harness.scene.suspended).toBe(true);
    harness.press(phaserState.codes.E);
    harness.setKey(phaserState.codes.D, true);
    harness.setKey(phaserState.codes.W, true);
    harness.tap(200, 220);
    harness.step(12);
    expect(harness.callbacks.onInteract).not.toHaveBeenCalled();
    expect(harness.position()).toEqual(beforeSuspend);
    expect(harness.callbacks.onState.mock.calls.length).toBe(stateCalls);
    // El botón de interacción y la salida no actúan mientras está oculto.
    harness.scene.interact();
    harness.scene.exitInterior();
    expect(harness.callbacks.onInteract).not.toHaveBeenCalled();
    expect(harness.callbacks.onExit).not.toHaveBeenCalled();
    harness.setKey(phaserState.codes.D, false);
    harness.setKey(phaserState.codes.W, false);

    // Volver a Mundo: misma posición, mismo HUD y las acciones funcionan.
    harness.scene.setSuspended(false);
    expect(harness.scene.suspended).toBe(false);
    expect(harness.position()).toEqual(beforeSuspend);
    harness.step(1);
    harness.scene.interact();
    expect(harness.callbacks.onInteract).toHaveBeenCalledTimes(1);
    expect(harness.callbacks.onInteract).toHaveBeenCalledWith({ kind: 'app', app: 'economy' });
    harness.tap(200, 220);
    harness.step(40);
    expect(harness.position()).not.toEqual(beforeSuspend);
    harness.scene.exitInterior();
    expect(harness.callbacks.onExit).toHaveBeenCalledTimes(1);
    harness.shutdown();
  });

  it('una tecla pulsada durante la suspensión no se ejecuta al reanudar', () => {
    const harness = createHarness();
    harness.enter('bodega');
    harness.scene.setSuspended(true);
    harness.press(phaserState.codes.ESC);
    harness.setKey(phaserState.codes.D, true);
    harness.step(3);
    harness.scene.setSuspended(false);
    harness.step(3);
    expect(harness.callbacks.onExit).not.toHaveBeenCalled();
    expect(harness.position()).toEqual({ x: 320, y: 406 });
    harness.setKey(phaserState.codes.D, false);
    harness.shutdown();
  });
});

describe('InteriorScene: siesta autoritativa', () => {
  it('durante la siesta bloquea teclado y rutas BFS pendientes y la salida sigue disponible', () => {
    const harness = createHarness();
    harness.enter('bodega');
    const start = harness.position();
    // Iniciar una ruta BFS y congelarla con la siesta antes de terminarla.
    harness.tap(200, 220);
    harness.step(2);
    const beforeSleep = harness.position();
    harness.scene.setResting(true);
    expect(harness.scene.resting).toBe(true);
    harness.setKey(phaserState.codes.D, true);
    harness.setKey(phaserState.codes.UP, true);
    harness.step(30);
    expect(harness.position()).toEqual(beforeSleep);
    harness.setKey(phaserState.codes.D, false);
    harness.setKey(phaserState.codes.UP, false);
    // La ruta BFS pendiente se limpió: al despertar no hay movimiento residual.
    harness.scene.setResting(false);
    harness.step(30);
    expect(harness.position()).toEqual(beforeSleep);
    expect(beforeSleep).not.toEqual(start);
    // Al despertar, el movimiento manual vuelve a funcionar.
    harness.setKey(phaserState.codes.D, true);
    harness.step(4);
    harness.setKey(phaserState.codes.D, false);
    expect(harness.position().x).toBeGreaterThan(beforeSleep.x);
    harness.shutdown();

    // Salida disponible durante la siesta: botón/Escape.
    const sleeping = createHarness();
    sleeping.enter('casa');
    sleeping.scene.setResting(true);
    sleeping.setKey(phaserState.codes.D, true);
    sleeping.step(10);
    sleeping.setKey(phaserState.codes.D, false);
    expect(sleeping.position()).toEqual({ x: 256, y: 342 });
    sleeping.press(phaserState.codes.ESC);
    sleeping.step(1);
    expect(sleeping.callbacks.onExit).toHaveBeenCalledTimes(1);

    const sleepingButton = createHarness();
    sleepingButton.enter('casa');
    sleepingButton.scene.setResting(true);
    sleepingButton.tap(90, 175);
    sleepingButton.step(20);
    sleepingButton.scene.interact();
    expect(sleepingButton.callbacks.onInteract).not.toHaveBeenCalled();
    sleepingButton.scene.exitInterior();
    expect(sleepingButton.callbacks.onExit).toHaveBeenCalledTimes(1);
  });

  it('la siesta se activa y se termina solo con el estado recibido y conserva el HUD', () => {
    const harness = createHarness();
    harness.enter('casa');
    const initial = harness.callbacks.onState.mock.calls.at(-1)?.[0];
    harness.scene.setResting(true);
    harness.step(2);
    // El HUD sigue mostrando el interior y el botón de salida depende de él.
    const during = harness.callbacks.onState.mock.calls.at(-1)?.[0];
    expect(during?.templateId).toBe('casa');
    expect(during?.label).toBe(initial?.label);
    harness.scene.setResting(false);
    harness.step(2);
    expect(harness.scene.resting).toBe(false);
    harness.shutdown();
  });
});
