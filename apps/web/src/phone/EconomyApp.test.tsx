// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhoneApi } from '../api/phoneApi';
import { EconomyApp } from './EconomyApp';

const company = {
  companyId: 'muebles_coop',
  displayName: 'Cooperativa Muebles del Pueblo',
  ownership: 'cooperative',
  status: 'active',
  sector: 'muebles',
  cashMinor: 900_000,
  distressDays: 0,
  isAdmin: true,
};

const dashboard = {
  company,
  facilities: [
    {
      facilityId: 'coop_muebles',
      companyId: 'muebles_coop',
      displayName: 'Taller de muebles',
      facilityKind: 'workshop',
      capacityUnits: 100,
      status: 'operational',
      rawWarehouseId: 'coop_raw',
      outputWarehouseId: 'coop_out',
      recipeIds: ['carpinteria'],
    },
  ],
  productionOrders: [
    {
      orderId: 'order-1',
      companyId: 'muebles_coop',
      facilityId: 'coop_muebles',
      recipeId: 'carpinteria',
      plannedUnits: 10,
      producedUnits: 0,
      status: 'scheduled',
      costMinor: 0,
      lastError: '',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  jobs: [
    {
      jobId: 'job-1',
      companyId: 'muebles_coop',
      facilityId: 'coop_muebles',
      profession: 'Carpintero',
      positions: 2,
      filled: 1,
      wageMinor: 1_500,
      shift: 'diurno',
      status: 'open',
    },
  ],
  shipments: [
    {
      shipmentId: 'shipment-1',
      orderId: 'supplier-1',
      goodId: 'madera',
      units: 20,
      originWarehouseId: 'forestal_out',
      destWarehouseId: 'coop_raw',
      distanceKm: 80,
      departTick: 1,
      arriveTick: 3,
      status: 'in_transit',
      lossBp: 0,
      freightMinor: 100,
    },
  ],
};

function fakeApi(): PhoneApi {
  return {
    wallet: async () => ({
      worldId: 'world',
      characterId: 'character-1',
      balances: { CUP: 5_000, NEM: 0, 'CUP-R': 0 },
    }),
    cadecaRate: async () => ({ rateVersion: 1, rateMinor: 100, minNem: 1, maxNem: 10 }),
    products: async () => [],
    revolicoListings: async () => [],
    economyVacancies: async () => dashboard.jobs,
    economyCompanies: async () => [company],
    economyCompanyDashboard: async () => dashboard,
    economyCreateProductionOrder: async () => dashboard.productionOrders[0],
    economyScheduleProductionOrder: async () => dashboard.productionOrders[0],
    economyReceiveShipment: async () => dashboard.shipments[0],
    economyApplyForJob: async () => ({
      employmentId: 'employment-1',
      jobId: 'job-1',
      workerKind: 'character',
      workerId: 'character-1',
      wageMinor: 1_500,
      status: 'active',
    }),
  } as unknown as PhoneApi;
}

afterEach(() => cleanup());

describe('EconomyApp — negocios', () => {
  it.each([false, true])('descarta una lectura anterior de vacantes (error: %s)', async (fail) => {
    let finish!: () => void;
    const pending = new Promise<void>((r) => {
      finish = r;
    });
    const first = fakeApi();
    first.economyVacancies = async () => {
      await pending;
      if (fail) throw Error('offline');
      return [];
    };
    const view = render(<EconomyApp api={first} onChanged={() => {}} />);
    await screen.findByText('tasa v1');
    view.rerender(<EconomyApp api={fakeApi()} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'negocios' }));
    await screen.findByRole('button', { name: 'Solicitar' });
    await act(async () => {
      finish();
      await pending;
    });
    expect(screen.getByRole('button', { name: 'Solicitar' })).toBeTruthy();
    expect(screen.queryByText(/No se pudieron actualizar las vacantes/)).toBeNull();
  });
  it('la cartera sigue disponible si falla el listado de empleos', async () => {
    const api = fakeApi();
    api.economyVacancies = async () => {
      throw Error('offline');
    };
    render(<EconomyApp api={api} onChanged={() => {}} />);
    await screen.findByText('tasa v1');
    fireEvent.click(screen.getByRole('tab', { name: 'negocios' }));
    expect(await screen.findByText(/No se pudieron actualizar las vacantes/)).toBeTruthy();
  });
  it('permite solicitar empleo sin administrar una empresa', async () => {
    const api = fakeApi();
    api.economyCompanies = async () => [];
    render(<EconomyApp api={api} onChanged={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'negocios' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Solicitar' }));
    expect(await screen.findByText(/Solicitud aceptada/)).toBeTruthy();
  });
  it('permite recuperar CADECA aunque falle la lectura de productos', async () => {
    const api = new PhoneApi({ worldId: 'world', characterId: 'character-1' });
    vi.spyOn(api, 'pendingCadeca', 'get').mockReturnValue(7);
    vi.spyOn(api, 'products').mockRejectedValue(Error('offline'));
    vi.spyOn(api, 'wallet').mockResolvedValue({
      worldId: api.worldId,
      characterId: api.characterId,
      balances: { CUP: 0, NEM: 0, 'CUP-R': 0 },
    });
    vi.spyOn(api, 'cadecaRate').mockResolvedValue({
      rateVersion: 1,
      rateMinor: 100,
      spreadBp: 0,
      minNem: 1,
      maxNem: 10,
      dailyCapNem: 100,
      quoteTtlMs: 60000,
    });
    vi.spyOn(api, 'revolicoListings').mockResolvedValue([]);
    vi.spyOn(api, 'economyCompanies').mockResolvedValue([]);
    const attempted = vi.spyOn(api, 'convertCadeca').mockRejectedValue(Error('offline'));
    const view = render(<EconomyApp api={api} onChanged={() => undefined} />);
    await waitFor(() => expect(view.container.querySelector('.inline-error')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Reintentar conversión pendiente de 7/ }));
    await waitFor(() => expect(attempted).toHaveBeenCalledWith(7, undefined));
  });
  it('muestra empresas administradas y su tablero de producción', async () => {
    const api = fakeApi();
    api.economyCompanyDashboard = async (...args) => ({
      ...(await fakeApi().economyCompanyDashboard(...args)),
      jobs: [],
    });
    render(<EconomyApp api={api} onChanged={() => undefined} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'negocios' }));
    expect(await screen.findByText('Cooperativa Muebles del Pueblo')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(await screen.findByText('Taller de muebles')).toBeTruthy();
    expect(screen.getByText('Carpintero')).toBeTruthy();
    expect(screen.getByText('madera')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Programar' })).toBeTruthy();
  });

  it('recibe un envío desde el tablero', async () => {
    const api = fakeApi();
    render(<EconomyApp api={api} onChanged={() => undefined} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'negocios' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir' }));
    await screen.findByText('madera');
    fireEvent.click(screen.getByRole('button', { name: 'Recibir' }));
    await waitFor(() => expect(screen.getByText('Envío recibido.')).toBeTruthy());
  });
});
