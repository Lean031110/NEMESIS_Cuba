// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('reutiliza la clave de idempotencia al reintentar tras un fallo de red', async () => {
    const receipts = new Set<string>();
    let stock = 2;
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
    const view = render(<InventoryApp api={fakeApi(eat)} />);

    const button = await screen.findByTestId('eat-pan');
    fireEvent.click(button);
    await waitFor(() => expect(eat).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Comer' })).toBeTruthy());

    view.unmount();
    render(<InventoryApp api={fakeApi(eat)} />);
    fireEvent.click(await screen.findByTestId('eat-pan'));
    await waitFor(() => expect(eat).toHaveBeenCalledTimes(2));

    const firstKey = eat.mock.calls[0]?.[2];
    const secondKey = eat.mock.calls[1]?.[2];
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
    expect(stock).toBe(1);
    expect((await screen.findByTestId('inventory-notice')).textContent).toContain('ya registrado');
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
