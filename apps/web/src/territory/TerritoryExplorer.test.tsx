// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TerritoryExplorer } from './TerritoryExplorer';
import { listMunicipalities } from './catalog';

afterEach(cleanup);

describe('TerritoryExplorer', () => {
  it('muestra los 16 territorios de primer nivel y el municipio especial aparte', () => {
    render(<TerritoryExplorer />);
    expect(screen.getByTestId('territory-first-level').textContent).toContain('16');
    const national = screen.getByTestId('territory-national');
    expect(within(national).getByTestId('province-cu-camaguey')).toBeTruthy();
    expect(within(national).getByTestId('province-cu-la-habana')).toBeTruthy();
    const special = within(national).getByTestId('special-municipality-card');
    expect(special.textContent).toContain('No es una provincia');
    expect(special.textContent).toContain('168 municipios');
  });

  it('avisa de que el catálogo no trae geometría y no promete juego', () => {
    render(<TerritoryExplorer />);
    expect(screen.getByText(/No contiene geometría/)).toBeTruthy();
    const camaguey = screen.getByTestId('province-cu-camaguey');
    expect(camaguey.textContent).toContain('Solo registro administrativo');
  });

  it('abre una provincia, lista sus municipios y vuelve al país', () => {
    render(<TerritoryExplorer />);
    fireEvent.click(screen.getByTestId('province-cu-camaguey'));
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

    fireEvent.click(screen.getByTestId('territory-back'));
    expect(screen.getByTestId('territory-province')).toBeTruthy();
  });

  it('muestra el municipio especial sin listar municipios propios', () => {
    render(<TerritoryExplorer />);
    fireEvent.click(screen.getByTestId('province-cu-isla-de-la-juventud'));
    const ficha = screen.getByTestId('ficha-cu-isla-de-la-juventud');
    expect(ficha.textContent).toContain('Municipio especial');
    expect(ficha.textContent).toContain('Isla de la Juventud');
    expect(ficha.textContent).toContain('4001');
    expect(
      screen.getByText('Este territorio de primer nivel no contiene municipios.'),
    ).toBeTruthy();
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

  it('incluye la vista previa del selector de origen sin guardar', () => {
    render(<TerritoryExplorer />);
    expect(screen.getByText(/Vista previa: selector de territorio de origen/)).toBeTruthy();
    expect(screen.getByTestId('origin-select')).toBeTruthy();
  });
});
