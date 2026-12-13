// @vitest-environment jsdom

import { StrictMode, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationProvider, useNotify } from './NotificationCenter';
import { NotificationStore } from './notificationStore';

function Trigger({ children = 'Enviar aviso' }: { children?: ReactNode }) {
  const notify = useNotify();
  return (
    <button type="button" onClick={() => notify.info('Aviso de prueba', 'Mensaje de prueba')}>
      {children}
    </button>
  );
}

function BurstTrigger() {
  const notify = useNotify();
  return (
    <button
      type="button"
      onClick={() => {
        notify.info('Visible', 'Mensaje visible');
        notify.info('Pendiente 1', 'Mensaje pendiente');
        notify.info('Pendiente 2', 'Mensaje pendiente');
      }}
    >
      Generar cola
    </button>
  );
}

describe('NotificationProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('monta, expone useNotify y renderiza una notificación', () => {
    render(
      <NotificationProvider>
        <Trigger />
      </NotificationProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enviar aviso' }));

    expect(screen.getByRole('heading', { name: 'Aviso de prueba' })).toBeTruthy();
    expect(screen.getByText('Mensaje de prueba')).toBeTruthy();
    expect(screen.getByText('Prioridad Normal')).toBeTruthy();
  });

  it('muestra la cola pendiente y permite expandirla', () => {
    const store = new NotificationStore({ maxVisible: 1, maxPending: 2 });
    render(
      <NotificationProvider store={store}>
        <BurstTrigger />
      </NotificationProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Generar cola' }));
    const toggle = screen.getByRole('button', { name: 'Ver 2 pendientes' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggle);

    expect(screen.getByRole('heading', { name: 'Pendientes' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Pendiente 1' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Pendiente 2' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Ocultar pendientes' }).getAttribute('aria-expanded'),
    ).toBe('true');
  });

  it('permite cerrar una notificación visible desde la interfaz', () => {
    render(
      <NotificationProvider>
        <Trigger />
      </NotificationProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enviar aviso' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar notificación: Aviso de prueba' }));

    expect(screen.queryByRole('heading', { name: 'Aviso de prueba' })).toBeNull();
  });

  it('funciona dentro de React StrictMode y desmonta limpiando timers internos', () => {
    const store = new NotificationStore({ defaultDurationMs: 10_000 });
    render(
      <StrictMode>
        <NotificationProvider store={store}>
          <Trigger />
        </NotificationProvider>
      </StrictMode>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enviar aviso' }));
    expect(vi.getTimerCount()).toBe(1);

    cleanup();

    expect(vi.getTimerCount()).toBe(1);
    store.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('el Provider interno es propietario de su store y limpia el timer al desmontar', () => {
    render(
      <NotificationProvider>
        <Trigger />
      </NotificationProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enviar aviso' }));
    expect(vi.getTimerCount()).toBe(1);

    cleanup();

    expect(vi.getTimerCount()).toBe(0);
  });

  it('no destruye un store externo al desmontar el Provider', () => {
    const store = new NotificationStore({ defaultDurationMs: 100 });
    const view = render(
      <NotificationProvider store={store}>
        <Trigger />
      </NotificationProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enviar aviso' }));
    view.unmount();
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(100);
    expect(store.getSnapshot()).toHaveLength(0);
    store.dispose();
  });
});
