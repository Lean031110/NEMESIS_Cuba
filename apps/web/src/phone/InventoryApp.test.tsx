// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type { InventoryItem, LifeSnapshot } from '../api/types';
import { InventoryApp } from './InventoryApp';

const LIFE: LifeSnapshot = {
  worldId: 'cuba',
  characterId: 'ana',
  energy: 50,
  hunger: 50,
  mood: 'neutral',
  siesta: null,
  timeOffsetMs: 0,
  siestaWorldStartMs: null,
  version: 1,
  updatedAtMs: 1_000,
  worldTimeMs: 1_000,
};

const PAN: InventoryItem = {
  productId: 'pan',
  displayName: 'Pan (unidad)',
  category: 'alimentos',
  unit: 'u',
  units: 2,
  version: 1,
  edible: true,
  satietyPerUnit: 12,
  energyPerUnit: 2,
};

function fakeApi(eat: PhoneApi['eat']): PhoneApi {
  return {
    worldId: LIFE.worldId,
    characterId: LIFE.characterId,
    inventory: vi.fn(async () => ({ items: [PAN] })),
    life: vi.fn(async () => LIFE),
    eat,
  } as unknown as PhoneApi;
}

describe('InventoryApp', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('borra el error de lectura cuando se recuperan las necesidades', async () => {
    const api = fakeApi(vi.fn());
    vi.mocked(api.life).mockRejectedValueOnce(new ApiError(0, 'transport'));
    const old = new AbortController();
    const view = render(<InventoryApp api={api} sessionSignal={old.signal} />);
    await screen.findByTestId('eat-pan');
    await waitFor(() => expect(view.container.querySelector('.inline-error')).toBeTruthy());
    old.abort();
    view.rerender(<InventoryApp api={api} sessionSignal={new AbortController().signal} />);
    await waitFor(() => expect(screen.getByTestId('inventory-energy').textContent).toBe('50%'));
    expect(view.container.querySelector('.inline-error')).toBeNull();
  });
  it('reanuda las lecturas canceladas tras un cierre fallido sin cambiar de API', async () => {
    const first = new AbortController();
    const api = fakeApi(vi.fn());
    const cancelled = () =>
      new Promise<never>((_, reject) =>
        first.signal.addEventListener('abort', () => reject(first.signal.reason), { once: true }),
      );
    vi.mocked(api.inventory).mockImplementationOnce(cancelled);
    vi.mocked(api.life).mockImplementationOnce(cancelled);
    const view = render(<InventoryApp api={api} sessionSignal={first.signal} />);
    await act(async () => first.abort());
    view.rerender(<InventoryApp api={api} sessionSignal={new AbortController().signal} />);
    await screen.findByTestId('eat-pan');
    expect(screen.getByTestId('inventory-energy').textContent).toBe('50%');
    expect(view.container.querySelector('.inline-error')).toBeNull();
  });

  it('recupera un consumo cancelado con su clave y sin mostrar un error de la sesión anterior', async () => {
    const old = new AbortController();
    const eat = vi
      .fn<PhoneApi['eat']>()
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) =>
            old.signal.addEventListener('abort', () => reject(new ApiError(0, 'transport')), {
              once: true,
            }),
          ),
      )
      .mockResolvedValueOnce({
        life: LIFE,
        worldTimeMs: LIFE.worldTimeMs,
        inventory: [],
        consumed: { productId: 'pan', units: 1, satietyDelta: 12, energyDelta: 2, replayed: true },
      });
    const api = fakeApi(eat);
    const view = render(<InventoryApp api={api} sessionSignal={old.signal} />);
    fireEvent.click(await screen.findByTestId('eat-pan'));
    await waitFor(() => expect(eat).toHaveBeenCalledTimes(1));
    await act(async () => old.abort());
    view.rerender(<InventoryApp api={api} sessionSignal={new AbortController().signal} />);
    await waitFor(() => expect(api.inventory).toHaveBeenCalledTimes(2));
    expect(view.container.querySelector('.inline-error')).toBeNull();
    fireEvent.click(await screen.findByTestId('eat-pan'));
    await screen.findByTestId('inventory-notice');
    expect(eat.mock.calls[1]?.[2]).toBe(eat.mock.calls[0]?.[2]);
  });

  it('reutiliza la clave de idempotencia al reintentar tras un fallo de red', async () => {
    const receipts = new Set<string>();
    let stock = 1;
    const eat = vi.fn<PhoneApi['eat']>(async (_product, _units, key) => {
      if (!key) throw Error('clave ausente');
      if (!receipts.has(key)) {
        receipts.add(key);
        stock--;
        throw new ApiError(0, 'transport');
      }
      return {
        life: { ...LIFE, hunger: 62, energy: 52 },
        worldTimeMs: 1_000,
        inventory: [],
        consumed: {
          productId: 'pan',
          units: 1,
          satietyDelta: 12,
          energyDelta: 2,
          replayed: true,
        },
      };
    });
    const api = fakeApi(eat);
    vi.mocked(api.inventory).mockImplementation(async () => ({
      items: stock > 0 ? [{ ...PAN, units: stock }] : [],
    }));
    const view = render(<InventoryApp api={api} />);

    const button = await screen.findByTestId('eat-pan');
    fireEvent.click(button);
    await waitFor(() => expect(eat).toHaveBeenCalledTimes(1));
    await screen.findByRole('button', { name: 'Confirmar consumo de pan' });

    view.unmount();
    render(<InventoryApp api={api} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar consumo de pan' }));
    await waitFor(() => expect(eat).toHaveBeenCalledTimes(2));

    const firstKey = eat.mock.calls[0]?.[2];
    const secondKey = eat.mock.calls[1]?.[2];
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
    expect(stock).toBe(0);
    expect(receipts.size).toBe(1);
    expect((await screen.findByTestId('inventory-notice')).textContent).toContain('ya registrado');
  });

  it('recupera el recibo propio sin mostrar una vida histórica si la política bloquea la lectura', async () => {
    const slot = JSON.stringify(['eat', LIFE.worldId, LIFE.characterId, 'pan']);
    sessionStorage.setItem(slot, 'eat-pendiente');
    sessionStorage.setItem(JSON.stringify(['eat', LIFE.worldId, 'otro', 'arroz']), 'otra-clave');
    const eat = vi.fn<PhoneApi['eat']>(async () => ({
      snapshotSource: 'committed_receipt',
      life: LIFE,
      worldTimeMs: 1000,
      inventory: [PAN],
      consumed: { productId: 'pan', units: 1, satietyDelta: 12, energyDelta: 2, replayed: true },
    }));
    const api = fakeApi(eat);
    vi.mocked(api.inventory).mockResolvedValue({ items: [] });
    vi.mocked(api.life).mockRejectedValue(new ApiError(503, 'invalid_metabolism_policy'));
    render(<InventoryApp api={api} />);
    expect(screen.queryByRole('button', { name: 'Confirmar consumo de arroz' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar consumo de pan' }));
    expect((await screen.findByTestId('inventory-notice')).textContent).toContain('ya registrado');
    expect(eat).toHaveBeenCalledWith('pan', 1, 'eat-pendiente');
    expect(screen.getByTestId('inventory-energy').textContent).toBe('—');
    expect(screen.getByTestId('inventory-vitals').querySelector('[aria-valuenow]')).toBeNull();
    expect(screen.queryByTestId('inventory-item-pan')).toBeNull();
    expect(sessionStorage.getItem(slot)).toBeNull();
  });

  it('muestra el inventario aunque la vida falle y descarta la lectura anterior al consumo', async () => {
    const slot = JSON.stringify(['eat', LIFE.worldId, LIFE.characterId, 'pan']);
    sessionStorage.setItem(slot, 'key-pending');
    let finish!: (v: { items: InventoryItem[] }) => void;
    const api = fakeApi(
      vi.fn(async () => ({
        life: LIFE,
        worldTimeMs: 1000,
        inventory: [],
        consumed: { productId: 'pan', units: 1, satietyDelta: 12, energyDelta: 2, replayed: true },
      })),
    );
    vi.mocked(api.inventory).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    vi.mocked(api.life).mockRejectedValue(new ApiError(503, 'invalid_metabolism_policy'));
    const mounted = render(<InventoryApp api={api} />);
    fireEvent.click(await screen.findByText('Confirmar consumo de pan'));
    await screen.findByTestId('inventory-notice');
    await act(async () => finish({ items: [PAN] }));
    expect(screen.queryByTestId('eat-pan')).toBeNull();
    mounted.unmount();
    render(<InventoryApp api={api} />);
    expect(await screen.findByTestId('eat-pan')).toBeTruthy();
    expect(screen.getByTestId('inventory-energy').textContent).toBe('—');
    expect(screen.getByTestId('inventory-vitals').querySelector('[aria-valuenow]')).toBeNull();
  });

  it('conserva el medidor accesible cuando el servidor confirma cero', async () => {
    const api = fakeApi(vi.fn());
    vi.mocked(api.life).mockResolvedValue({ ...LIFE, energy: 0, hunger: 0 });
    render(<InventoryApp api={api} />);
    for (const name of ['Energía', 'Saciedad'])
      expect((await screen.findByRole('progressbar', { name })).getAttribute('aria-valuenow')).toBe(
        '0',
      );
  });

  it('consume y reutiliza la clave aunque sessionStorage falle y el componente se remonte', async () => {
    const keys: string[] = [];
    let stock = 2;
    const eat = vi.fn<PhoneApi['eat']>(async (_product, _units, key) => {
      if (!key) throw new Error('Falta la clave de idempotencia del consumo');
      keys.push(key);
      if (keys.length === 1) {
        stock -= 1; // El servidor confirmó el descuento, pero se perdió la respuesta.
        throw new ApiError(0, 'transport');
      }
      return {
        life: { ...LIFE, hunger: 62, energy: 52 },
        worldTimeMs: 1_000,
        inventory: [{ ...PAN, units: stock }],
        consumed: {
          productId: 'pan',
          units: 1,
          satietyDelta: 12,
          energyDelta: 2,
          replayed: true,
        },
      };
    });

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });

    const first = render(<InventoryApp api={fakeApi(eat)} />);
    fireEvent.click(await screen.findByTestId('eat-pan'));
    await waitFor(() => expect(eat).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('eat-pan')).toBeTruthy());
    first.unmount();

    render(<InventoryApp api={fakeApi(eat)} />);
    fireEvent.click(await screen.findByTestId('eat-pan'));
    await waitFor(() => expect(eat).toHaveBeenCalledTimes(2));

    expect(keys[1]).toBe(keys[0]);
    expect(stock).toBe(1);
    expect((await screen.findByTestId('inventory-notice')).textContent).toContain('ya registrado');
  });

  it('una confirmación tardía no borra la clave del consumo siguiente sin storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw Error('disabled');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw Error('disabled');
    });
    const result = {
      life: LIFE,
      inventory: [PAN],
      worldTimeMs: 1000,
      consumed: { productId: 'pan', units: 1, satietyDelta: 12, energyDelta: 2, replayed: true },
    };
    let confirmFirst!: () => void;
    const delayed = new Promise<typeof result>((resolve) => {
      confirmFirst = () => resolve(result);
    });
    const eat = vi
      .fn<PhoneApi['eat']>()
      .mockReturnValueOnce(delayed)
      .mockResolvedValueOnce(result)
      .mockRejectedValueOnce(new ApiError(0, 'transport'))
      .mockResolvedValueOnce(result);
    const first = render(<InventoryApp api={fakeApi(eat)} />);
    fireEvent.click(await screen.findByTestId('eat-pan'));
    first.unmount();
    const second = render(<InventoryApp api={fakeApi(eat)} />);
    fireEvent.click(await screen.findByTestId('eat-pan'));
    await screen.findByTestId('inventory-notice');
    fireEvent.click(screen.getByTestId('eat-pan'));
    await waitFor(() => expect(eat).toHaveBeenCalledTimes(3));
    await act(async () => {
      confirmFirst();
      await delayed;
    });
    second.unmount();
    render(<InventoryApp api={fakeApi(eat)} />);
    fireEvent.click(await screen.findByTestId('eat-pan'));
    await screen.findByTestId('inventory-notice');
    const keys = eat.mock.calls.map((call) => call[2]);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBeTruthy();
    expect(keys[2]).not.toBe(keys[0]);
    expect(keys[3]).toBe(keys[2]);
  });

  it('conserva el error visible después de refrescar el inventario', async () => {
    const eat = vi
      .fn<PhoneApi['eat']>()
      .mockRejectedValue(new ApiError(409, 'inventory_insufficient'));
    render(<InventoryApp api={fakeApi(eat)} />);

    fireEvent.click(await screen.findByTestId('eat-pan'));

    expect(await screen.findByText('No tienes suficientes unidades de ese alimento.')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('eat-pan')).toBeTruthy());
    expect(screen.getByText('No tienes suficientes unidades de ese alimento.')).toBeTruthy();
  });
});
