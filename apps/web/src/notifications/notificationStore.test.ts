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

    expect(store.getViewState().visible.map(({ category }) => category)).toEqual([
      'WARNING',
      'ERROR',
      'INFO',
    ]);
    expect(store.getViewState().pending.map(({ category }) => category)).toEqual(['SUCCESS']);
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
      'Segunda',
      'Primera',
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
    expect(store.getViewState().pending[1]?.durationMs).toBe(MAX_DURATION_MS);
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

  it('expone capacidad, prioridades predeterminadas y estado separado', () => {
    const store = makeStore({ maxVisible: 2, maxPending: 3 });
    store.notify({ category: 'SUCCESS', title: 'S', message: 'S' });
    store.notify({ category: 'INFO', title: 'I', message: 'I' });
    store.notify({ category: 'WARNING', title: 'W', message: 'W' });
    store.notify({ category: 'ERROR', title: 'E', message: 'E' });
    store.notify({ category: 'INFO', title: 'I2', message: 'I2', priority: 'CRITICAL' });

    expect(store.getCapacity()).toEqual({ maxVisible: 2, maxPending: 3 });
    expect(store.getViewState().visible.map(({ title }) => title)).toEqual(['I2', 'W']);
    expect(store.getViewState().pending.map(({ title }) => title)).toEqual(['E', 'I', 'S']);
  });

  it('ordena por prioridad y conserva FIFO estable dentro de la prioridad', () => {
    const store = makeStore({ maxVisible: 10, maxPending: 10 });
    for (const title of ['a', 'b', 'c']) {
      store.notify({ category: 'INFO', title, message: title, priority: 'HIGH' });
    }
    store.notify({ category: 'INFO', title: 'critical', message: 'x', priority: 'CRITICAL' });
    store.notify({ category: 'INFO', title: 'low', message: 'x', priority: 'LOW' });

    expect(store.getSnapshot().map(({ title }) => title)).toEqual([
      'critical',
      'a',
      'b',
      'c',
      'low',
    ]);
  });

  it('promueve el siguiente pendiente al cerrar un visible', () => {
    const store = makeStore({ maxVisible: 1, maxPending: 2 });
    store.notify({ category: 'INFO', title: 'visible', message: 'x', priority: 'NORMAL' });
    store.notify({ category: 'INFO', title: 'pending', message: 'x', priority: 'NORMAL' });
    const visibleId = store.getSnapshot()[0]?.id;
    expect(store.getPendingSnapshot()).toHaveLength(1);

    store.dismiss(visibleId!);

    expect(store.getSnapshot()[0]?.title).toBe('pending');
    expect(store.getViewState().pendingCount).toBe(0);
  });

  it('cierra avisos pendientes por el mismo callback que los visibles', () => {
    const store = makeStore({ maxVisible: 1, maxPending: 2 });
    store.notify({ category: 'INFO', title: 'one', message: 'x' });
    const pendingId = store.notify({ category: 'INFO', title: 'two', message: 'x' });
    createDismissHandler(store)(pendingId);

    expect(store.getPendingSnapshot()).toHaveLength(0);
  });

  it('aplica el límite total y registra overflow sin perder el estado observable', () => {
    const store = makeStore({ maxVisible: 1, maxPending: 1 });
    store.notify({ category: 'INFO', title: 'one', message: 'x', priority: 'LOW' });
    store.notify({ category: 'INFO', title: 'two', message: 'x', priority: 'LOW' });
    const listener = vi.fn();
    store.subscribe(listener);
    store.notify({ category: 'INFO', title: 'three', message: 'x', priority: 'LOW' });

    expect(store.getViewState().pendingCount).toBe(1);
    expect(store.getViewState().overflow).toEqual({ total: 1, sinceViewed: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('reemplaza el aviso más antiguo de menor prioridad cuando entra uno superior', () => {
    const store = makeStore({ maxVisible: 1, maxPending: 1 });
    store.notify({ category: 'INFO', title: 'low', message: 'x', priority: 'LOW' });
    store.notify({ category: 'INFO', title: 'normal', message: 'x', priority: 'NORMAL' });
    store.notify({ category: 'INFO', title: 'critical', message: 'x', priority: 'CRITICAL' });

    expect(store.getViewState().visible.map(({ title }) => title)).toEqual(['critical']);
    expect(store.getViewState().pending.map(({ title }) => title)).toEqual(['normal']);
    expect(store.getViewState().overflow.total).toBe(1);
  });

  it('rechaza una entrada que no supera la prioridad mínima existente', () => {
    const store = makeStore({ maxVisible: 1, maxPending: 1 });
    store.notify({ category: 'INFO', title: 'high', message: 'x', priority: 'HIGH' });
    store.notify({ category: 'INFO', title: 'normal', message: 'x', priority: 'NORMAL' });
    store.notify({ category: 'INFO', title: 'low', message: 'x', priority: 'LOW' });

    expect(store.getViewState().pending.map(({ title }) => title)).toEqual(['normal']);
    expect(store.getViewState().overflow.sinceViewed).toBe(1);
  });

  it('deduplica globalmente entre visible y pendiente y reinicia la expiración', () => {
    const store = makeStore({ maxVisible: 1, maxPending: 2 });
    const first = store.notify({
      category: 'INFO',
      title: 'one',
      message: 'x',
      dedupeKey: 'same',
      durationMs: 100,
    });
    const second = store.notify({
      category: 'INFO',
      title: 'two',
      message: 'y',
      dedupeKey: 'other',
    });
    expect(
      store.notify({
        category: 'ERROR',
        title: 'updated',
        message: 'z',
        dedupeKey: 'same',
        durationMs: 200,
      }),
    ).toBe(first);
    expect(store.getViewState().pending.find(({ id }) => id === second)?.title).toBe('two');
    expect(store.getViewState().visible[0]?.title).toBe('updated');
    vi.advanceTimersByTime(199);
    expect(store.getViewState().visible).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(store.getViewState().visible[0]?.title).toBe('two');
  });

  it('deduplica dos avisos que permanecen en la cola pendiente', () => {
    const store = makeStore({ maxVisible: 1, maxPending: 2 });
    store.notify({ category: 'INFO', title: 'visible', message: 'x', priority: 'CRITICAL' });
    const id = store.notify({ category: 'INFO', title: 'queued', message: 'x', dedupeKey: 'q' });
    expect(
      store.notify({ category: 'WARNING', title: 'updated', message: 'y', dedupeKey: 'q' }),
    ).toBe(id);
    expect(store.getPendingSnapshot()).toHaveLength(1);
    expect(store.getPendingSnapshot()[0]?.title).toBe('updated');
  });

  it('expira un aviso pendiente y mantiene la capacidad consistente', () => {
    const store = makeStore({ maxVisible: 1, maxPending: 2 });
    store.notify({
      category: 'INFO',
      title: 'visible',
      message: 'x',
      durationMs: 500,
      priority: 'CRITICAL',
    });
    store.notify({ category: 'INFO', title: 'queued', message: 'x', durationMs: 100 });
    vi.advanceTimersByTime(100);
    expect(store.getViewState().pendingCount).toBe(0);
    expect(store.getViewState().visible[0]?.title).toBe('visible');
  });

  it('acumula ráfagas de diez sin exceder visibles ni pendientes', () => {
    const store = makeStore({ maxVisible: 3, maxPending: 4 });
    for (let index = 0; index < 10; index += 1) {
      store.notify({
        category: 'INFO',
        title: String(index),
        message: 'burst',
        priority: 'NORMAL',
      });
    }
    expect(store.getSnapshot()).toHaveLength(3);
    expect(store.getPendingSnapshot()).toHaveLength(4);
    expect(store.getViewState().overflow.total).toBe(3);
  });

  it('protege una ráfaga de cien y mantiene identificadores únicos', () => {
    const store = makeStore({ maxVisible: 3, maxPending: 50, createId: () => 'burst' });
    for (let index = 0; index < 100; index += 1) {
      store.notify({ category: 'INFO', title: String(index), message: 'burst' });
    }
    const all = [...store.getSnapshot(), ...store.getPendingSnapshot()];
    expect(all).toHaveLength(53);
    expect(new Set(all.map(({ id }) => id)).size).toBe(53);
    expect(store.getViewState().overflow.total).toBe(47);
  });

  it('normaliza límites inválidos y permite cero como capacidad explícita', () => {
    const fallback = makeStore({ maxVisible: Number.NaN, maxPending: -1 });
    expect(fallback.getCapacity()).toEqual({ maxVisible: 3, maxPending: 50 });
    const zero = makeStore({ maxVisible: 0, maxPending: 0 });
    zero.notify({ category: 'INFO', title: 'none', message: 'x' });
    expect(zero.getViewState().visible).toHaveLength(0);
    expect(zero.getViewState().pending).toHaveLength(0);
    expect(zero.getViewState().overflow.total).toBe(1);
  });

  it('marca el overflow como revisado sin generar una notificación recursiva', () => {
    const store = makeStore({ maxVisible: 1, maxPending: 0 });
    store.notify({ category: 'INFO', title: 'one', message: 'x' });
    store.notify({ category: 'INFO', title: 'two', message: 'x' });
    const before = store.getViewState().overflow.total;
    store.acknowledgeOverflow();
    expect(store.getViewState().overflow).toEqual({ total: before, sinceViewed: 0 });
    expect(store.getSnapshot()).toHaveLength(1);
  });

  it('no deja timers huérfanos al desplazar, cerrar, limpiar o destruir', () => {
    const store = makeStore({ maxVisible: 1, maxPending: 1 });
    store.notify({ category: 'INFO', title: 'one', message: 'x' });
    store.notify({ category: 'INFO', title: 'two', message: 'x' });
    store.notify({ category: 'INFO', title: 'critical', message: 'x', priority: 'CRITICAL' });
    expect(vi.getTimerCount()).toBe(2);
    store.clear();
    expect(vi.getTimerCount()).toBe(0);
    store.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('conserva snapshots estables hasta que cambia el estado', () => {
    const store = makeStore();
    const first = store.getViewState();
    expect(store.getViewState()).toBe(first);
    store.notify({ category: 'INFO', title: 'changed', message: 'x' });
    expect(store.getViewState()).not.toBe(first);
    expect(store.getSnapshot()).toBe(store.getViewState().visible);
  });

  it('hace clear idempotente cuando no hay registros, timers ni overflow', () => {
    const store = makeStore();
    const listener = vi.fn();
    store.subscribe(listener);

    store.clear();

    expect(listener).not.toHaveBeenCalled();
    expect(store.getViewState().overflow).toEqual({ total: 0, sinceViewed: 0 });
  });
});
