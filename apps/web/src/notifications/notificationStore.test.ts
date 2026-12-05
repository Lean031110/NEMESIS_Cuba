import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotificationStore, createNotifyApi } from './notificationStore';

describe('NotificationStore', () => {
  afterEach(() => vi.useRealTimers());

  it('crea notificaciones en las cuatro categorías mediante una API sencilla', () => {
    const store = new NotificationStore({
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

  it('cierra manualmente una notificación sin afectar las demás', () => {
    const store = new NotificationStore({ createId: () => crypto.randomUUID() });
    const firstId = store.notify({ category: 'INFO', title: 'Uno', message: 'Primero' });
    store.notify({ category: 'SUCCESS', title: 'Dos', message: 'Segundo' });

    store.dismiss(firstId);

    expect(store.getSnapshot()).toHaveLength(1);
    expect(store.getSnapshot()[0]?.title).toBe('Dos');
  });

  it('desaparece automáticamente después de su duración', () => {
    vi.useFakeTimers();
    const store = new NotificationStore({ createId: () => 'expiring' });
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
  });

  it('mantiene varias notificaciones activas en orden de llegada', () => {
    const store = new NotificationStore({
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
    vi.useFakeTimers();
    const store = new NotificationStore({ createId: () => 'deduplicated' });

    store.notify({
      category: 'WARNING',
      title: 'Conexión',
      message: 'Reconectando',
      durationMs: 300,
      dedupeKey: 'connection',
    });
    vi.advanceTimersByTime(200);
    const id = store.notify({
      category: 'INFO',
      title: 'Conexión',
      message: 'Conectado',
      durationMs: 300,
      dedupeKey: 'connection',
    });

    expect(id).toBe('deduplicated');
    expect(store.getSnapshot()).toHaveLength(1);
    expect(store.getSnapshot()[0]?.category).toBe('INFO');
    vi.advanceTimersByTime(299);
    expect(store.getSnapshot()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toHaveLength(0);
  });
});
