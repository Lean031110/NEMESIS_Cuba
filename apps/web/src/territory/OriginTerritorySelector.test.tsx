// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OriginTerritorySelector } from './OriginTerritorySelector';

afterEach(cleanup);

function select() {
  const element = screen.getByTestId('origin-select') as HTMLSelectElement;
  return element;
}

describe('OriginTerritorySelector', () => {
  it('ofrece las 15 provincias y el municipio especial, sin más opciones', () => {
    render(<OriginTerritorySelector />);
    const options = Array.from(select().options).filter((option) => option.value !== '');
    expect(options).toHaveLength(16);
    const special = options.find((option) => option.value === 'cu-isla-de-la-juventud');
    expect(special?.textContent).toContain('municipio especial');
    expect(options.filter((option) => option.textContent?.includes('Camagüey'))).toHaveLength(1);
  });

  it('pide una selección antes de confirmar', () => {
    render(<OriginTerritorySelector />);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar origen' }));
    expect(screen.getByTestId('origin-error').textContent).toContain('Elige una provincia');
  });

  it('sin guardado conectado, confirma la selección y avisa de que es vista previa', () => {
    render(<OriginTerritorySelector />);
    fireEvent.change(select(), { target: { value: 'cu-isla-de-la-juventud' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar origen' }));
    const notice = screen.getByTestId('origin-notice');
    expect(notice.textContent).toContain('Isla de la Juventud');
    expect(notice.textContent).toContain('Vista previa');
    expect(notice.textContent).toContain('no está conectado');
  });

  it('conserva la selección cuando el guardado falla', async () => {
    const onSubmit = vi.fn(async () => ({
      ok: false as const,
      message: 'El territorio no existe.',
    }));
    render(<OriginTerritorySelector onSubmit={onSubmit} />);
    fireEvent.change(select(), { target: { value: 'cu-camaguey' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar origen' }));

    await waitFor(() =>
      expect(screen.getByTestId('origin-error').textContent).toBe('El territorio no existe.'),
    );
    expect(select().value).toBe('cu-camaguey');
    expect(onSubmit).toHaveBeenCalledWith({
      territoryId: 'cu-camaguey',
      name: 'Camagüey',
      type: 'province',
    });
  });

  it('confirma un guardado correcto', async () => {
    const onSubmit = vi.fn(async () => ({ ok: true as const }));
    render(<OriginTerritorySelector initialTerritoryId="cu-la-habana" onSubmit={onSubmit} />);
    expect(select().value).toBe('cu-la-habana');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar origen' }));
    await waitFor(() =>
      expect(screen.getByTestId('origin-notice').textContent).toContain('Origen guardado'),
    );
  });
});
