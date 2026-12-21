// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PhoneApi } from '../api/phoneApi';
import { ConnectivityTestProvider } from '../connectivity/testing';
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
  inventory: [],
  reservations: [],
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

const supplier = {
  supplierCompanyId: 'forestal_nacional',
  supplierDisplayName: 'Forestal Nacional',
  goodId: 'madera',
  goodDisplayName: 'Madera',
  availableUnits: 40,
  unitPriceMinor: 120,
  updatedCycle: 4,
};

const price = {
  goodId: 'pan',
  displayName: 'Pan',
  priceMinor: 25,
  retailPriceMinor: 30,
  costBasisMinor: 18,
  demandUnits: 100,
  supplyUnits: 80,
  changeBp: 800,
  updatedCycle: 7,
};

const vacancy = {
  jobId: 'job-comercio-dependiente',
  companyId: 'comercio_nacional',
  companyDisplayName: 'Comercio Nacional',
  facilityId: null,
  facilityDisplayName: null,
  profession: 'Dependiente',
  positions: 1,
  filled: 0,
  wageMinor: 1_500,
  shift: 'day',
  status: 'open',
};

function fakeApi(overrides: Partial<PhoneApi> = {}): PhoneApi {
  return {
    wallet: async () => ({
      worldId: 'world',
      characterId: 'character-1',
      balances: { CUP: 5_000, NEM: 0, 'CUP-R': 0 },
    }),
    cadecaRate: async () => ({ rateVersion: 1, rateMinor: 100, minNem: 1, maxNem: 10 }),
    products: async () => [],
    economyPrices: async () => [price],
    economyVacancies: async () => [vacancy],
    revolicoListings: async () => [],
    economyCompanies: async () => [company],
    economyCompanyDashboard: async () => dashboard,
    economySuppliers: async () => [supplier],
    economySupplierOrders: async () => [],
    economyCreateProductionOrder: vi.fn(async () => dashboard.productionOrders[0]),
    economyScheduleProductionOrder: vi.fn(async () => dashboard.productionOrders[0]),
    economyCreateSupplierOrder: vi.fn(async () => ({
      orderId: 'supplier-order-1',
      buyerCompanyId: 'muebles_coop',
      supplierCompanyId: supplier.supplierCompanyId,
      supplierDisplayName: supplier.supplierDisplayName,
      goodId: supplier.goodId,
      units: 2,
      unitPriceMinor: supplier.unitPriceMinor,
      freightMinor: 100,
      totalMinor: 340,
      escrowMinor: 340,
      status: 'shipped',
      createdAt: '2026-01-01T00:00:00.000Z',
    })),
    economyReceiveShipment: async () => dashboard.shipments[0],
    economyApplyForJob: vi.fn(async () => ({
      employmentId: 'employment-1',
      jobId: vacancy.jobId,
      workerKind: 'character',
      workerId: 'character-1',
      wageMinor: 1_500,
      status: 'active',
    })),
    ...overrides,
  } as unknown as PhoneApi;
}

afterEach(() => cleanup());

describe('EconomyApp — negocios', () => {
  it('conserva las lecturas correctas si falla una lectura secundaria', async () => {
    const api = fakeApi({
      economyVacancies: async () => {
        throw new Error('vacantes no disponibles');
      },
    });
    render(
      <ConnectivityTestProvider>
        <EconomyApp api={api} onChanged={() => undefined} />
      </ConnectivityTestProvider>,
    );
    expect(await screen.findByText(/50\.00 CUP/)).toBeTruthy();
    expect(await screen.findByText('vacantes no disponibles')).toBeTruthy();
  });

  it('muestra empresas administradas y su tablero de producción', async () => {
    render(
      <ConnectivityTestProvider>
        <EconomyApp api={fakeApi()} onChanged={() => undefined} />
      </ConnectivityTestProvider>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'negocios' }));
    expect(await screen.findByText('Cooperativa Muebles del Pueblo')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    expect(await screen.findByText('Taller de muebles')).toBeTruthy();
    expect((await screen.findAllByText(/Forestal Nacional/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Programar' })).toBeTruthy();
  });

  it('no mezcla ofertas de la empresa anterior al cambiar de empresa', async () => {
    const companyB = {
      ...company,
      companyId: 'comercio_nacional',
      displayName: 'Comercio Nacional',
      sector: 'comercio',
    };
    const dashboardB = {
      ...dashboard,
      company: companyB,
      facilities: [
        {
          ...(dashboard.facilities[0] as (typeof dashboard.facilities)[number]),
          facilityId: 'comercio_bodega',
          companyId: companyB.companyId,
          displayName: 'Bodega Central',
          rawWarehouseId: 'comercio_raw',
          outputWarehouseId: 'comercio_out',
        },
      ],
      inventory: [],
      reservations: [],
      productionOrders: [],
      jobs: [],
      shipments: [],
    };
    const api = fakeApi({
      economyCompanies: async () => [company, companyB],
      economyCompanyDashboard: async (companyId) =>
        companyId === companyB.companyId ? dashboardB : dashboard,
      economySuppliers: async (companyId) => {
        if (companyId === companyB.companyId) throw new Error('proveedores no disponibles');
        return [supplier];
      },
      economySupplierOrders: async () => [],
    });
    render(
      <ConnectivityTestProvider>
        <EconomyApp api={api} onChanged={() => undefined} />
      </ConnectivityTestProvider>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'negocios' }));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Abrir' }))[0] as HTMLElement);
    expect(await screen.findByText('Taller de muebles')).toBeTruthy();
    expect((await screen.findAllByText(/Forestal Nacional/)).length).toBeGreaterThan(0);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Abrir' }))[1] as HTMLElement);
    expect(await screen.findByText('Bodega Central')).toBeTruthy();
    expect(screen.queryByText(/Forestal Nacional/)).toBeNull();
    expect(await screen.findByText('proveedores no disponibles')).toBeTruthy();
  });

  it('programa una orden una sola vez sin llamar al endpoint redundante', async () => {
    const api = fakeApi();
    render(
      <ConnectivityTestProvider>
        <EconomyApp api={api} onChanged={() => undefined} />
      </ConnectivityTestProvider>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'negocios' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir' }));
    await screen.findByText('Taller de muebles');
    fireEvent.click(screen.getByRole('button', { name: 'Programar' }));
    await waitFor(() => expect(screen.getByText(/Orden order-1 en estado scheduled/)).toBeTruthy());
    expect(api.economyCreateProductionOrder).toHaveBeenCalledTimes(1);
    expect(api.economyScheduleProductionOrder).not.toHaveBeenCalled();
  });

  it('crea una orden a proveedor desde el tablero', async () => {
    const api = fakeApi();
    render(
      <ConnectivityTestProvider>
        <EconomyApp api={api} onChanged={() => undefined} />
      </ConnectivityTestProvider>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'negocios' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir' }));
    await screen.findAllByText(/Forestal Nacional/);
    fireEvent.click(screen.getByRole('button', { name: 'Crear pedido' }));
    await waitFor(() =>
      expect(screen.getByText(/Pedido supplier-order-1 a proveedor/)).toBeTruthy(),
    );
    expect(api.economyCreateSupplierOrder).toHaveBeenCalledWith(
      'muebles_coop',
      'forestal_nacional',
      'madera',
      1,
    );
  });

  it('recibe un envío desde el tablero', async () => {
    const api = fakeApi();
    render(
      <ConnectivityTestProvider>
        <EconomyApp api={api} onChanged={() => undefined} />
      </ConnectivityTestProvider>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'negocios' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir' }));
    await screen.findByText('madera');
    fireEvent.click(screen.getByRole('button', { name: 'Recibir' }));
    await waitFor(() => expect(screen.getByText('Envío recibido.')).toBeTruthy());
  });

  it('sin servidor no muestra un saldo cacheado ni deja iniciar una compra', async () => {
    render(
      <ConnectivityTestProvider online={false}>
        <EconomyApp api={fakeApi()} onChanged={() => undefined} />
      </ConnectivityTestProvider>,
    );
    expect(await screen.findByTestId('wallet-unconfirmed')).toBeTruthy();
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByText(/50\.00 CUP/)).toBeNull();
    for (const button of screen.queryAllByRole('button')) {
      if (['Comprar', 'Comprar 1', 'Solicitar'].includes(button.textContent?.trim() ?? '')) {
        expect(button).toHaveProperty('disabled', true);
      }
    }
  });
  it('ignora una respuesta de saldo tardía iniciada antes de perder conexión', async () => {
    type Wallet = Awaited<ReturnType<PhoneApi['wallet']>>;
    let resolveStale!: (wallet: Wallet) => void;
    const staleWallet = new Promise<Wallet>((resolve) => {
      resolveStale = resolve;
    });
    const wallet = vi
      .fn<PhoneApi['wallet']>()
      .mockReturnValueOnce(staleWallet)
      .mockResolvedValueOnce({
        worldId: 'world',
        characterId: 'character-1',
        balances: { CUP: 7_000, NEM: 0, 'CUP-R': 0 },
      });
    const api = fakeApi({ wallet });
    const app = (online: boolean) => (
      <ConnectivityTestProvider online={online}>
        <EconomyApp api={api} onChanged={() => undefined} />
      </ConnectivityTestProvider>
    );
    const view = render(app(true));
    await waitFor(() => expect(wallet).toHaveBeenCalledTimes(1));

    view.rerender(app(false));
    await waitFor(() =>
      expect(view.container.querySelector('.wallet-hero h2')?.textContent).toBe('—'),
    );
    view.rerender(app(true));
    await waitFor(() => expect(wallet).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(view.container.querySelector('.wallet-hero h2')?.textContent).toMatch(/70\.00 CUP/),
    );

    resolveStale({
      worldId: 'world',
      characterId: 'character-1',
      balances: { CUP: 5_000, NEM: 0, 'CUP-R': 0 },
    });
    await Promise.resolve();
    await waitFor(() =>
      expect(view.container.querySelector('.wallet-hero h2')?.textContent).toMatch(/70\.00 CUP/),
    );
  });

  it('invalida y vuelve a consultar el saldo al recuperar la conectividad', async () => {
    const wallet = vi
      .fn()
      .mockResolvedValueOnce({
        worldId: 'world',
        characterId: 'character-1',
        balances: { CUP: 5_000, NEM: 0, 'CUP-R': 0 },
      })
      .mockResolvedValueOnce({
        worldId: 'world',
        characterId: 'character-1',
        balances: { CUP: 7_000, NEM: 0, 'CUP-R': 0 },
      });
    const api = fakeApi({ wallet });
    const app = (online: boolean) => (
      <ConnectivityTestProvider online={online}>
        <EconomyApp api={api} onChanged={() => undefined} />
      </ConnectivityTestProvider>
    );
    const view = render(app(false));
    const balance = () => view.container.querySelector('.wallet-hero h2')?.textContent;

    await screen.findByTestId('wallet-unconfirmed');
    expect(balance()).toBe('—');
    expect(wallet).not.toHaveBeenCalled();

    view.rerender(app(true));
    await waitFor(() => expect(balance()).toMatch(/50\.00 CUP/));
    expect(wallet).toHaveBeenCalledTimes(1);

    view.rerender(app(false));
    await waitFor(() => expect(balance()).toBe('—'));

    view.rerender(app(true));
    await waitFor(() => expect(balance()).toMatch(/70\.00 CUP/));
    expect(wallet).toHaveBeenCalledTimes(2);
  });
});

describe('EconomyApp — precios y empleo', () => {
  it('muestra precios actuales con su variación y ciclo', async () => {
    render(
      <ConnectivityTestProvider>
        <EconomyApp api={fakeApi()} onChanged={() => undefined} />
      </ConnectivityTestProvider>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'precios' }));
    expect(await screen.findByText('Pan')).toBeTruthy();
    expect(screen.getByText(/actual/)).toBeTruthy();
    expect(screen.getByText(/8\.0 %/)).toBeTruthy();
    expect(screen.getByText(/ciclo 7/)).toBeTruthy();
  });

  it('un jugador sin empresa consulta vacantes y solicita empleo', async () => {
    const api = fakeApi({ economyCompanies: async () => [] });
    render(
      <ConnectivityTestProvider>
        <EconomyApp api={api} onChanged={() => undefined} />
      </ConnectivityTestProvider>,
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'empleo' }));
    expect(await screen.findByText('Dependiente')).toBeTruthy();
    expect(screen.getByText(/Comercio Nacional/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Solicitar' }));
    await waitFor(() => expect(screen.getByText('Solicitud aceptada: active.')).toBeTruthy());
    expect(api.economyApplyForJob).toHaveBeenCalledWith('job-comercio-dependiente');
  });
});
