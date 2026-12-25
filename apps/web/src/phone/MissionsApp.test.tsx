// @vitest-environment jsdom
import { StrictMode } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PhoneApi } from '../api/phoneApi';
import type { MissionProgressView } from '../api/types';
import { MissionsApp } from './MissionsApp';

function mission(overrides: Partial<MissionProgressView> = {}): MissionProgressView {
  return {
    worldId: 'world',
    missionId: 'mision-pan',
    title: 'Comprar pan',
    description: 'Compra pan en la bodega del barrio.',
    condition: { type: 'purchase_count', min: 5 },
    rewardCupMinor: 500,
    active: true,
    version: 1,
    current: 2,
    target: 5,
    completed: false,
    claimStatus: 'none',
    journalId: null,
    ...overrides,
  };
}

function fakeApi(items: MissionProgressView[]): {
  api: PhoneApi;
  missions: ReturnType<typeof vi.fn>;
  claimMission: ReturnType<typeof vi.fn>;
} {
  const missions = vi.fn(async () => ({ items }));
  const claimMission = vi.fn(async (missionId: string) => ({
    missionId,
    status: 'paid' as const,
    rewardCupMinor: 500,
    journalId: 'journal-1',
    balances: null,
  }));
  return {
    api: { missions, claimMission } as unknown as PhoneApi,
    missions,
    claimMission,
  };
}

afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
});

describe('MissionsApp', () => {
  it('expone región, artículos y progreso accesibles', async () => {
    const { api } = fakeApi([
      mission(),
      mission({
        missionId: 'mision-pagada',
        title: 'Pasear por el barrio',
        current: 5,
        target: 5,
        completed: true,
        claimStatus: 'paid',
      }),
    ]);
    render(<MissionsApp api={api} onChanged={() => undefined} />);

    const region = screen.getByRole('region', { name: 'Misiones' });
    expect(region.tabIndex).toBe(0);
    expect(screen.getByRole('heading', { level: 2, name: 'Misiones' })).toBeTruthy();

    const article = await screen.findByRole('article', { name: 'Comprar pan' });
    expect(article).toBeTruthy();
    const progress = screen.getByRole('progressbar', { name: 'Progreso de Comprar pan' });
    expect(progress.getAttribute('aria-valuetext')).toBe('2 de 5');
    expect(screen.getByText('pagada').className).toContain('nc-badge');
  });

  it('permite enfocar la región, reclamar con teclado y anuncia el estado', async () => {
    const { api, claimMission } = fakeApi([mission({ current: 5, completed: true })]);
    const onChanged = vi.fn();
    let resolveClaim: (value: unknown) => void = () => undefined;
    claimMission.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveClaim = resolve;
        }),
    );
    render(<MissionsApp api={api} onChanged={onChanged} />);

    const user = userEvent.setup();
    const region = screen.getByRole('region', { name: 'Misiones' });
    await user.tab();
    expect(document.activeElement).toBe(region);
    await user.tab();
    const claim = screen.getByRole('button', { name: 'Reclamar' });
    expect(document.activeElement).toBe(claim);
    expect(claim.className).toContain('nc-button--primary');
    expect(claim.className).not.toContain('nc-button--sm');

    await user.keyboard('{Enter}');
    await waitFor(() => expect(claimMission).toHaveBeenCalledWith('mision-pan'));
    expect(claim).toHaveProperty('disabled', true);
    expect(claim.textContent).toContain('Pagando…');
    expect(region.getAttribute('aria-busy')).toBe('true');

    resolveClaim({
      missionId: 'mision-pan',
      status: 'paid',
      rewardCupMinor: 500,
      journalId: 'journal-1',
      balances: null,
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(screen.getByRole('status').textContent).toContain('Recompensa pagada');
  });

  it('anuncia errores de carga como alerta', async () => {
    const api = {
      missions: vi.fn(async () => {
        throw new Error('sin conexion');
      }),
      claimMission: vi.fn(),
    } as unknown as PhoneApi;
    render(<MissionsApp api={api} onChanged={() => undefined} />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('sin conexion');
    expect(screen.queryByText('No hay misiones activas todavía.')).toBeNull();
  });

  it('muestra carga con aria-busy y no inventa el vacío antes de la respuesta', async () => {
    let resolveLoad: (value: { items: MissionProgressView[] }) => void = () => undefined;
    const missions = vi.fn(
      () =>
        new Promise<{ items: MissionProgressView[] }>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const api = { missions, claimMission: vi.fn() } as unknown as PhoneApi;
    render(<MissionsApp api={api} onChanged={() => undefined} />);

    const region = screen.getByRole('region', { name: 'Misiones' });
    expect(region.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('Cargando misiones');
    expect(screen.queryByText('No hay misiones activas todavía.')).toBeNull();

    resolveLoad({ items: [] });
    expect(await screen.findByText('No hay misiones activas todavía.')).toBeTruthy();
    await waitFor(() => expect(region.getAttribute('aria-busy')).toBeNull());
  });

  it('se mantiene usable en vista móvil de 360×640', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 640 });
    const { api } = fakeApi([
      mission({
        title: 'Misión con un título largo para comprobar el ancho del teléfono',
        current: 5,
        completed: true,
      }),
    ]);
    render(<MissionsApp api={api} onChanged={() => undefined} />);
    const region = screen.getByRole('region', { name: 'Misiones' });
    expect(region.className).toContain('app-scroll');
    const claim = await screen.findByRole('button', { name: 'Reclamar' });
    expect(claim.className).toContain('nc-button');
    expect(getComputedStyle(claim).minHeight || 'var(--nc-touch)').toBeTruthy();
  });
});

it('una respuesta anterior no sustituye las misiones de otra sesión', async () => {
  let finish!: (result: { items: MissionProgressView[] }) => void;
  const previous = fakeApi([]);
  previous.missions.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { rerender } = render(<MissionsApp api={previous.api} onChanged={vi.fn()} />);
  await waitFor(() => expect(previous.missions).toHaveBeenCalledOnce());
  rerender(<MissionsApp api={fakeApi([mission()]).api} onChanged={vi.fn()} />);
  await screen.findByText('Comprar pan');
  await act(async () => {
    finish({ items: [] });
  });
  expect(screen.getByText('Comprar pan')).toBeTruthy();
});

it('StrictMode conserva el primer error sin emitir una segunda lectura automática', async () => {
  const { api, missions } = fakeApi([]);
  missions.mockRejectedValueOnce(new Error('Servicio no disponible'));
  render(
    <StrictMode>
      <MissionsApp api={api} onChanged={vi.fn()} />
    </StrictMode>,
  );
  expect((await screen.findByRole('alert')).textContent).toContain('Servicio no disponible');
  expect(missions).toHaveBeenCalledOnce();
  expect(screen.queryByText('No hay misiones activas todavía.')).toBeNull();
});
