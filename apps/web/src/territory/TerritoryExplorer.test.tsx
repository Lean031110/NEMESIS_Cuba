// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TerritoryExplorer } from './TerritoryExplorer';
import { listMunicipalities } from './catalog';

const getCharacterOrigin = vi.fn(async () => ({
  characterId: 'char-1',
  originTerritoryId: null as string | null,
}));
const saveCharacterOrigin = vi.fn(async (id: string) => ({
  characterId: 'char-1',
  originTerritoryId: id,
}));

vi.mock('./originApi', () => ({
  getCharacterOrigin: () => getCharacterOrigin(),
  saveCharacterOrigin: (id: string) => saveCharacterOrigin(id),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('TerritoryExplorer', () => {
  it('muestra 15 provincias en su sección y el municipio especial aparte', () => {
    render(<TerritoryExplorer />);
    expect(screen.getByTestId('province-count').textContent).toBe('15 provincias');
    const national = screen.getByTestId('territory-national');
    expect(within(national).getAllByTestId(/^province-cu-/)).toHaveLength(15);
    expect(within(national).getByTestId('special-cu-isla-de-la-juventud')).toBeTruthy();
    expect(within(national).getByTestId('province-cu-camaguey')).toBeTruthy();
    expect(within(national).getByTestId('province-cu-la-habana')).toBeTruthy();
    const special = within(national).getByTestId('special-municipality-card');
    expect(special.textContent).toContain('No es una provincia');
    expect(special.textContent).toContain('168 municipios');
  });

  it('avisa de que el registro no es contenido jugable ni escena verificada', () => {
    render(<TerritoryExplorer />);
    expect(screen.getByText(/No contiene geometría/)).toBeTruthy();
    expect(screen.getByRole('note').textContent).toContain('no equivale a tener contenido');
    const camaguey = screen.getByTestId('province-cu-camaguey');
    expect(camaguey.textContent).toContain('Solo registro administrativo');
  });

  it('abre una provincia, lista sus municipios y vuelve al país', () => {
    render(<TerritoryExplorer />);
    fireEvent.click(screen.getByTestId('province-cu-camaguey'));
    expect(screen.getByTestId('territory-province')).toBeTruthy();
    expect(screen.getByTestId('ficha-cu-camaguey').textContent).toContain('Camagüey');
    expect(screen.getByTestId('ficha-cu-camaguey').textContent).toContain('30');
    expect(screen.getByTestId('municipality-count').textContent).toBe('13');

    const firstMunicipality = listMunicipalities('cu-camaguey')[0]!;
    expect(screen.getByTestId(`municipality-${firstMunicipality.id}`)).toBeTruthy();

    fireEvent.click(screen.getByTestId('territory-back'));
    expect(screen.getByTestId('territory-national')).toBeTruthy();
  });

  it('abre la ficha de un municipio con su provincia y no inventa escenas', () => {
    render(<TerritoryExplorer />);
    fireEvent.click(screen.getByTestId('province-cu-camaguey'));
    const municipality = listMunicipalities('cu-camaguey')[0]!;
    fireEvent.click(screen.getByTestId(`municipality-${municipality.id}`));

    const ficha = screen.getByTestId(`ficha-${municipality.id}`);
    expect(ficha.textContent).toContain(municipality.name);
    expect(ficha.textContent).toContain('Municipio');
    expect(ficha.textContent).toContain('Camagüey');
    expect(ficha.textContent).toContain('todavía no tiene una escena jugable');
    expect(ficha.textContent).toContain('Código administrativo');
    expect(screen.queryByTestId('municipality-count')).toBeNull();
    expect(screen.queryByText('Municipios registrados')).toBeNull();

    fireEvent.click(screen.getByTestId('territory-back'));
    expect(screen.getByTestId('territory-province')).toBeTruthy();
  });

  it('abre Isla de la Juventud como municipio especial, no como provincia', () => {
    render(<TerritoryExplorer />);
    fireEvent.click(screen.getByTestId('special-cu-isla-de-la-juventud'));

    expect(screen.getByTestId('territory-special')).toBeTruthy();
    expect(screen.queryByTestId('territory-province')).toBeNull();
    expect(screen.queryByTestId('municipality-count')).toBeNull();
    expect(screen.queryByText('Municipios registrados')).toBeNull();
    expect(screen.queryByText('Municipios propios')).toBeNull();

    const view = screen.getByTestId('territory-special');
    expect(view.textContent).toContain('municipio especial');
    expect(view.textContent).toContain('No es una provincia');
    expect(view.textContent).toContain('depende de Cuba');
    expect(view.textContent).toContain('uno de los 168 municipios');
    expect(view.textContent).toContain('No contiene municipios subordinados');

    const ficha = screen.getByTestId('ficha-cu-isla-de-la-juventud');
    expect(ficha.textContent).toContain('Municipio especial');
    expect(ficha.textContent).toContain('Isla de la Juventud');
    expect(ficha.textContent).toContain('4001');
    expect(ficha.textContent).toContain('1 de los 168 municipios');

    const breadcrumb = screen.getByRole('navigation', { name: 'Ruta territorial' });
    expect(breadcrumb.textContent).toContain('Cuba');
    expect(breadcrumb.textContent).toContain('Isla de la Juventud');
    expect(breadcrumb.textContent).not.toContain('Provincia');

    fireEvent.click(screen.getByTestId('territory-back'));
    expect(screen.getByTestId('territory-national')).toBeTruthy();
  });

  it('muestra la zona de prueba como contenido en desarrollo y geometría sintética', () => {
    render(<TerritoryExplorer />);
    fireEvent.click(screen.getByTestId('province-cu-la-habana'));
    const scene = screen.getByTestId('scene-barrio-primer-encuentro');
    expect(scene.textContent).toContain('zona de prueba');
    expect(scene.textContent).toContain('En desarrollo');
    expect(scene.textContent).toContain('geometría sintética');
    const availability = screen.getByTestId('territory-availability');
    expect(availability.textContent).toContain('Escena jugable verificada');
    expect(availability.textContent).not.toMatch(/✓Escena jugable verificada/);
  });

  it('conecta el selector de origen con el contrato del servidor', async () => {
    getCharacterOrigin.mockResolvedValueOnce({
      characterId: 'char-1',
      originTerritoryId: 'cu-camaguey',
    });
    render(<TerritoryExplorer />);
    // El componente se remonta al cargar el origen guardado: se vuelve a leer
    // el nodo dentro del waitFor.
    await waitFor(() =>
      expect((screen.getByTestId('origin-select') as HTMLSelectElement).value).toBe('cu-camaguey'),
    );
    const select = screen.getByTestId('origin-select') as HTMLSelectElement;

    fireEvent.change(select, { target: { value: 'cu-isla-de-la-juventud' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar origen' }));

    await waitFor(() =>
      expect(screen.getByTestId('origin-notice').textContent).toContain('Origen guardado'),
    );
    expect(saveCharacterOrigin).toHaveBeenCalledWith('cu-isla-de-la-juventud');
  });
});
