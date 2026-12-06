import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDismissHandler,
  createNotifyApi,
  DEFAULT_DURATION_MS,
  MAX_DURATION_MS,
  NotificationStore,
} from './notificationStore';

describe('NotificationStore', () => {
  let stores: NotificationStore[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    stores = [];
  });

  afterEach(() => {
    for (const store of stores) store.dispose();
    vi.useRealTimers();
  });

  function makeStore(options: ConstructorParameters<typeof NotificationStore>[0] = {}) {
    const store = new NotificationStore(options);
    stores.push(store);
    return store;
  }

  it('crea notificaciones en las cuatro categorías mediante una API sencilla', () => {
    const store = makeStore({
      createId: (() => {
        let index = 0;
        return () => `notification-${++index}`;
      })(),
    });
    const notify = createNotifyApi(store);

    notify.success('Compra realizada', 'La acción se completó.');
    notify.info('Mundo', 'Hay novedades en el barrio.');
    notify.warning('Aviso', 'Revisa tu energía.');
    notify.error('Error', 'No se pudo completar la acción.');

    expect(store.getSnapshot().map(({ category }) => category)).toEqual([
      'SUCCESS',
      'INFO',
      'WARNING',
      'ERROR',
    ]);
  });

  it('permite cerrar mediante el callback extraído que usa la tarjeta', () => {
    const store = makeStore({ createId: () => 'callback-id' });
    const id = store.notify({ category: 'INFO', title: 'Uno', message: 'Primero' });
    store.notify({ category: 'SUCCESS', title: 'Dos', message: 'Segundo' });
    const onDismiss = createDismissHandler(store);

    onDismiss(id);

    expect(store.getSnapshot().map(({ title }) => title)).toEqual(['Dos']);
  });

  it('cierra una notificación sin afectar a las demás y limpia su temporizador', () => {
    const store = makeStore({
      createId: (() => {
        let index = 0;
        return () => `stacked-${++index}`;
      })(),
    });
    const firstId = store.notify({ category: 'INFO', title: 'Uno', message: 'Primero' });
    store.notify({ category: 'SUCCESS', title: 'Dos', message: 'Segundo' });

    expect(vi.getTimerCount()).toBe(2);
    store.dismiss(firstId);

    expect(store.getSnapshot()).toHaveLength(1);
    expect(store.getSnapshot()[0]?.title).toBe('Dos');
    expect(vi.getTimerCount()).toBe(1);
  });

  it('desaparece automáticamente después de su duración', () => {
    const store = makeStore({ createId: () => 'expiring' });
    store.notify({
      category: 'WARNING',
      title: 'Temporal',
      message: 'Caduca pronto',
      durationMs: 250,
    });

    expect(store.getSnapshot()).toHaveLength(1);
    vi.advanceTimersByTime(249);
    expect(store.getSnapshot()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('mantiene varias notificaciones activas en orden de llegada', () => {
    const store = makeStore({
      createId: (() => {
        let index = 0;
        return () => `stacked-${++index}`;
      })(),
    });

    store.notify({ category: 'INFO', title: 'Primera', message: 'A' });
    store.notify({ category: 'ERROR', title: 'Segunda', message: 'B' });
    store.notify({ category: 'SUCCESS', title: 'Tercera', message: 'C' });

    expect(store.getSnapshot().map(({ title }) => title)).toEqual([
      'Primera',
      'Segunda',
      'Tercera',
    ]);
  });

  it('actualiza y reinicia el temporizador cuando se usa dedupeKey', () => {
    const store = makeStore({ createId: () => 'deduplicated' });

    store.notify({
      category: 'WARNING',
      title: 'Conexión',
      message: 'Reconectando',
      durationMs: 300,
      dedupeKey: 'connection',
    });
    vi.advanceTimersByTime(200);
    store.notify({
      category: 'INFO',
      title: 'Conexión',
      message: 'Conectado',
      durationMs: 300,
      dedupeKey: 'connection',
    });

    expect(store.getSnapshot()).toHaveLength(1);
    expect(store.getSnapshot()[0]?.category).toBe('INFO');
    vi.advanceTimersByTime(299);
    expect(store.getSnapshot()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it('ignora el callback de un temporizador anterior tras una actualización', () => {
    const clearTimeout = vi.spyOn(globalThis, 'clearTimeout').mockImplementation(() => undefined);
    const store = makeStore({ createId: () => 'stale-timer' });

    store.notify({
      category: 'WARNING',
      title: 'Vieja',
      message: 'Anterior',
      durationMs: 300,
      dedupeKey: 'same',
    });
    vi.advanceTimersByTime(100);
    store.notify({
      category: 'INFO',
      title: 'Actual',
      message: 'Vigente',
      durationMs: 500,
      dedupeKey: 'same',
    });

    vi.advanceTimersByTime(200);
    expect(store.getSnapshot()[0]?.title).toBe('Actual');
    vi.advanceTimersByTime(200);
    expect(store.getSnapshot()[0]?.title).toBe('Actual');
    vi.advanceTimersByTime(100);
    expect(store.getSnapshot()).toHaveLength(0);

    clearTimeout.mockRestore();
  });

  it('normaliza duraciones inválidas y limita las excesivas al ciclo documentado', () => {
    const store = makeStore({
      createId: (() => {
        let index = 0;
        return () => `duration-${++index}`;
      })(),
      defaultDurationMs: 700,
    });
    const values = [Number.NaN, Number.POSITIVE_INFINITY, -1, 0];

    for (const value of values) {
      store.notify({
        category: 'INFO',
        title: String(value),
        message: 'Fallback',
        durationMs: value,
      });
    }
    store.notify({
      category: 'INFO',
      title: 'Excesiva',
      message: 'Límite',
      durationMs: MAX_DURATION_MS + 1,
    });

    expect(
      store
        .getSnapshot()
        .slice(0, 4)
        .every(({ durationMs }) => durationMs === 700),
    ).toBe(true);
    expect(store.getSnapshot()[4]?.durationMs).toBe(MAX_DURATION_MS);
    expect(DEFAULT_DURATION_MS).toBe(5_000);
  });

  it('usa el fallback seguro cuando el default también es inválido', () => {
    const store = makeStore({ createId: () => 'invalid-default', defaultDurationMs: Number.NaN });

    store.notify({ category: 'INFO', title: 'Fallback', message: 'Seguro' });

    expect(store.getSnapshot()[0]?.durationMs).toBe(DEFAULT_DURATION_MS);
  });

  it('resuelve colisiones del generador sin duplicar identificadores', () => {
    const store = makeStore({ createId: () => 'same-id' });

    const first = store.notify({ category: 'INFO', title: 'Uno', message: 'A' });
    const second = store.notify({ category: 'INFO', title: 'Dos', message: 'B' });

    expect([first, second]).toEqual(['same-id', 'same-id-1']);
    expect(new Set(store.getSnapshot().map(({ id }) => id)).size).toBe(2);
  });

  it('notifica a listeners y permite desuscribirlos', () => {
    const store = makeStore({ createId: () => 'listener' });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.notify({ category: 'INFO', title: 'Uno', message: 'A' });
    unsubscribe();
    store.notify({ category: 'INFO', title: 'Dos', message: 'B' });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('cancela todos los temporizadores y datos con clear y dispose', () => {
    const store = makeStore({
      createId: (() => {
        let index = 0;
        return () => `cleanup-${++index}`;
      })(),
    });
    const listener = vi.fn();
    store.subscribe(listener);
    store.notify({ category: 'INFO', title: 'Uno', message: 'A' });
    store.notify({ category: 'INFO', title: 'Dos', message: 'B' });

    store.clear();
    expect(store.getSnapshot()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(3);

    store.notify({ category: 'INFO', title: 'Tres', message: 'C' });
    store.dispose();
    vi.advanceTimersByTime(10_000);
    expect(store.getSnapshot()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(4);
  });
});
