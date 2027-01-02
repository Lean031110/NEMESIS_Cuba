// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider } from '../../app/router';
import { WorldPage } from './WorldPage';

function renderWorld(path = '/mundo'): void {
  window.history.replaceState({}, '', path);
  render(
    <RouterProvider>
      <WorldPage />
    </RouterProvider>,
  );
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
});

describe('explorador territorial', () => {
  it('lista las 15 provincias y el municipio especial', () => {
    renderWorld();
    const explorer = within(screen.getByTestId('territory-explorer'));
    expect(explorer.getByText('Pinar del Río')).toBeTruthy();
    expect(explorer.getByText('La Habana')).toBeTruthy();
    expect(explorer.getByText('Isla de la Juventud')).toBeTruthy();
    expect(screen.getByText(/184 registros/)).toBeTruthy();
  });

  it('abre la ficha de una provincia y lista sus municipios', () => {
    renderWorld();
    const explorer = within(screen.getByTestId('territory-explorer'));
    fireEvent.click(explorer.getByText('La Habana').closest('button') as HTMLButtonElement);
    expect(window.location.search).toBe('?t=cu-la-habana');
    expect(explorer.getAllByText('La Habana').length).toBeGreaterThan(0);
    expect(explorer.getByText('Plaza de la Revolución')).toBeTruthy();
    expect(explorer.getByText('15')).toBeTruthy();
  });

  it('permite abrir un municipio y no lo presenta como jugable', () => {
    renderWorld('/mundo?t=cu-la-habana');
    const explorer = within(screen.getByTestId('territory-explorer'));
    fireEvent.click(explorer.getByText('Playa').closest('button') as HTMLButtonElement);
    expect(window.location.search).toBe('?t=cu-la-habana-playa');
    expect(explorer.getByText(/Municipio registrado/)).toBeTruthy();
  });

  it('filtra el listado por búsqueda', () => {
    renderWorld();
    const explorer = within(screen.getByTestId('territory-explorer'));
    fireEvent.change(explorer.getByPlaceholderText('Buscar provincia…'), {
      target: { value: 'pinar' },
    });
    expect(explorer.getByText('Pinar del Río')).toBeTruthy();
    expect(explorer.queryByText('Granma')).toBeNull();
  });

  it('muestra un estado vacío honesto cuando no hay coincidencias', () => {
    renderWorld();
    const explorer = within(screen.getByTestId('territory-explorer'));
    fireEvent.change(explorer.getByPlaceholderText('Buscar provincia…'), {
      target: { value: 'atlantida' },
    });
    expect(explorer.getByText(/No hay provincias que coincidan/)).toBeTruthy();
  });
});
