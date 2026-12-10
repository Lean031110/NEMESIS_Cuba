// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { OriginOnboarding } from './OriginOnboarding';

const getCharacterOrigin = vi.fn();
const saveCharacterOrigin = vi.fn();

vi.mock('./originApi', () => ({
  getCharacterOrigin: () => getCharacterOrigin(),
  saveCharacterOrigin: (id: string) => saveCharacterOrigin(id),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('OriginOnboarding', () => {
  it('guarda el origen y entra al mundo', async () => {
    getCharacterOrigin.mockResolvedValue({ characterId: 'c1', originTerritoryId: null });
    saveCharacterOrigin.mockResolvedValue({ characterId: 'c1', originTerritoryId: 'cu-camaguey' });
    const onCompleted = vi.fn();
    render(<OriginOnboarding onCompleted={onCompleted} />);

    await waitFor(() => expect(screen.getByTestId('origin-select')).toBeTruthy());
    fireEvent.change(screen.getByTestId('origin-select'), { target: { value: 'cu-camaguey' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar origen' }));

    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
  });

  it('detecta el 409 por código, muestra el origen guardado y solo permite continuar con él', async () => {
    getCharacterOrigin
      .mockResolvedValueOnce({ characterId: 'c1', originTerritoryId: null })
      .mockResolvedValueOnce({ characterId: 'c1', originTerritoryId: 'cu-camaguey' })
      .mockResolvedValueOnce({ characterId: 'c1', originTerritoryId: 'cu-camaguey' });
    saveCharacterOrigin.mockRejectedValue(new ApiError(409, 'origin_already_set'));
    const onCompleted = vi.fn();
    render(<OriginOnboarding onCompleted={onCompleted} />);

    await waitFor(() => expect(screen.getByTestId('origin-select')).toBeTruthy());
    fireEvent.change(screen.getByTestId('origin-select'), { target: { value: 'cu-la-habana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar origen' }));

    const conflict = await screen.findByTestId('origin-conflict');
    expect(conflict.textContent).toContain('Camagüey');
    expect(screen.queryByTestId('origin-select')).toBeNull();
    expect(onCompleted).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('origin-use-saved'));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
  });

  it('no interpreta un mensaje traducido como conflicto', async () => {
    getCharacterOrigin.mockResolvedValue({ characterId: 'c1', originTerritoryId: null });
    saveCharacterOrigin.mockRejectedValue(new ApiError(409, 'otro_conflicto'));
    render(<OriginOnboarding onCompleted={vi.fn()} />);

    await waitFor(() => expect(screen.getByTestId('origin-select')).toBeTruthy());
    fireEvent.change(screen.getByTestId('origin-select'), { target: { value: 'cu-camaguey' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar origen' }));

    await waitFor(() => expect(screen.getByTestId('origin-error')).toBeTruthy());
    expect(screen.queryByTestId('origin-conflict')).toBeNull();
    expect(screen.getByTestId('origin-select')).toBeTruthy();
  });
});
