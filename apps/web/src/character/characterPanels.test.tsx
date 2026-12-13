// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ApiResult } from '../api/client';
import type {
  InventoryApi,
  InventoryView,
  ProfileApi,
  ProfileUpdateInput,
  ProfileView,
} from './characterApi';
import { CharacterPage } from './CharacterPage';
import { InventoryPanel } from './InventoryPanel';
import { ProfilePanel } from './ProfilePanel';

const profile: ProfileView = {
  worldId: 'nemesis-cuba',
  characterId: 'char-1',
  name: 'lean',
  bio: 'Mecánico del barrio',
  city: 'La Habana',
  province: 'La Habana',
  occupation: 'mecánico',
  avatarKey: 'mecanico',
  visibility: {
    bio: true,
    city: false,
    province: false,
    occupation: true,
    avatar: true,
  },
  version: 2,
  updatedAt: '2026-12-09T00:00:00.000Z',
};

const inventory: InventoryView = {
  worldId: 'nemesis-cuba',
  characterId: 'char-1',
  items: [
    {
      productId: 'pan',
      displayName: 'Pan (unidad)',
      category: 'alimentos',
      unit: 'u',
      units: 2,
      version: 1,
    },
    {
      productId: 'cafe',
      displayName: 'Café',
      category: 'bebidas',
      unit: 'kg',
      units: 1,
      version: 4,
    },
  ],
};

class FakeProfileApi implements ProfileApi {
  calls = { load: 0, update: 0 };
  loadResult: ApiResult<ProfileView> = { ok: true, data: profile };
  updateResult: ApiResult<ProfileView> = { ok: true, data: { ...profile, version: 3 } };
  lastInput: ProfileUpdateInput | null = null;
  loadGate: Promise<void> | null = null;
  updateGate: Promise<void> | null = null;

  async loadProfile(): Promise<ApiResult<ProfileView>> {
    this.calls.load += 1;
    if (this.loadGate !== null) {
      await this.loadGate;
    }
    return this.loadResult;
  }

  async updateProfile(
    _worldId: string,
    input: ProfileUpdateInput,
  ): Promise<ApiResult<ProfileView>> {
    this.calls.update += 1;
    this.lastInput = input;
    if (this.updateGate !== null) {
      await this.updateGate;
    }
    return this.updateResult;
  }
}

class FakeInventoryApi implements InventoryApi {
  calls = 0;
  result: ApiResult<InventoryView> = { ok: true, data: inventory };

  async loadInventory(): Promise<ApiResult<InventoryView>> {
    this.calls += 1;
    return this.result;
  }
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

afterEach(cleanup);

describe('ProfilePanel — perfil real', () => {
  it('muestra solo los campos que la visibilidad permite publicar', async () => {
    const api = new FakeProfileApi();
    render(<ProfilePanel api={api} worldId="nemesis-cuba" />);

    await screen.findByTestId('profile-preview');
    expect(screen.getByTestId('profile-bio').textContent).toBe('Mecánico del barrio');
    expect(screen.getByTestId('profile-occupation').textContent).toBe('mecánico');
    expect(screen.queryByTestId('profile-place')).toBeNull();
  });

  it('indica cuando el perfil público está vacío', async () => {
    const api = new FakeProfileApi();
    api.loadResult = {
      ok: true,
      data: {
        ...profile,
        bio: null,
        city: null,
        province: null,
        occupation: null,
        visibility: {
          bio: false,
          city: false,
          province: false,
          occupation: false,
          avatar: false,
        },
      },
    };
    render(<ProfilePanel api={api} worldId="nemesis-cuba" />);

    expect(await screen.findByText('Tu perfil público está vacío')).toBeTruthy();
  });

  it('guarda con la versión esperada y refleja la respuesta del servidor', async () => {
    const api = new FakeProfileApi();
    api.updateResult = {
      ok: true,
      data: {
        ...profile,
        bio: 'Nueva bio',
        city: 'Camagüey',
        visibility: { ...profile.visibility, city: true },
        version: 3,
      },
    };
    render(<ProfilePanel api={api} worldId="nemesis-cuba" />);

    await screen.findByTestId('profile-edit');
    fireEvent.click(screen.getByTestId('profile-edit'));
    fireEvent.change(screen.getByTestId('profile-bio-input'), {
      target: { value: 'Nueva bio' },
    });
    fireEvent.change(screen.getByTestId('profile-city-input'), {
      target: { value: 'Camagüey' },
    });
    fireEvent.click(screen.getByRole('switch', { name: 'Mostrar ciudad' }));
    fireEvent.click(screen.getByTestId('profile-save'));

    await screen.findByTestId('profile-notice');
    expect(api.calls.update).toBe(1);
    expect(api.lastInput).toMatchObject({
      bio: 'Nueva bio',
      city: 'Camagüey',
      showCity: true,
      expectedVersion: 2,
    });
    expect(screen.getByTestId('profile-bio').textContent).toBe('Nueva bio');
    expect(screen.getByTestId('profile-place').textContent).toContain('Camagüey');
  });

  it('no envía un avatar con formato inválido', async () => {
    const api = new FakeProfileApi();
    render(<ProfilePanel api={api} worldId="nemesis-cuba" />);

    await screen.findByTestId('profile-edit');
    fireEvent.click(screen.getByTestId('profile-edit'));
    fireEvent.change(screen.getByTestId('profile-avatar-input'), {
      target: { value: 'Avatar Inválido' },
    });
    fireEvent.click(screen.getByTestId('profile-save'));

    await screen.findByTestId('profile-save-error');
    expect(screen.getByTestId('profile-save-error').textContent).toContain('Revisa los campos');
    expect(api.calls.update).toBe(0);
  });

  it('un conflicto de versión pide recargar antes de volver a editar', async () => {
    const api = new FakeProfileApi();
    api.updateResult = { ok: false, status: 409, error: 'profile_version_conflict' };
    render(<ProfilePanel api={api} worldId="nemesis-cuba" />);

    await screen.findByTestId('profile-edit');
    fireEvent.click(screen.getByTestId('profile-edit'));
    fireEvent.click(screen.getByTestId('profile-save'));

    await screen.findByTestId('profile-save-error');
    expect(screen.getByTestId('profile-save-error').textContent).toContain('Otra sesión');
    expect(screen.getByRole('button', { name: 'Recargar perfil' })).toBeTruthy();
  });

  it('permite reintentar la carga y avisa de una sesión expirada', async () => {
    const api = new FakeProfileApi();
    api.loadResult = { ok: false, status: 401, error: 'unauthenticated' };
    const onUnauthorized = vi.fn();
    render(<ProfilePanel api={api} worldId="nemesis-cuba" onUnauthorized={onUnauthorized} />);

    await screen.findByTestId('profile-error');
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    api.loadResult = { ok: true, data: profile };
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    await screen.findByTestId('profile-preview');
    expect(api.calls.load).toBe(2);
  });

  it('evita guardar dos veces mientras la primera petición está en curso', async () => {
    const api = new FakeProfileApi();
    const gate = deferred();
    api.updateGate = gate.promise;
    render(<ProfilePanel api={api} worldId="nemesis-cuba" />);

    await screen.findByTestId('profile-edit');
    fireEvent.click(screen.getByTestId('profile-edit'));
    fireEvent.click(screen.getByTestId('profile-save'));
    fireEvent.click(screen.getByTestId('profile-save'));

    expect(api.calls.update).toBe(1);
    gate.resolve();
    await waitFor(() => expect(screen.getByTestId('profile-notice')).toBeTruthy());
  });
});

describe('InventoryPanel — inventario real', () => {
  it('presenta los objetos y cantidades confirmados', async () => {
    const api = new FakeInventoryApi();
    render(<InventoryPanel api={api} worldId="nemesis-cuba" />);

    await screen.findByTestId('inventory-content');
    expect(screen.getAllByTestId('inventory-item')).toHaveLength(2);
    expect(screen.getByText('Pan (unidad)')).toBeTruthy();
    expect(screen.getByText('2 u')).toBeTruthy();
    expect(screen.getByText('1 kg')).toBeTruthy();
    expect(screen.getByText('Alimentos')).toBeTruthy();
  });

  it('distingue un inventario vacío de un error de red', async () => {
    const api = new FakeInventoryApi();
    api.result = { ok: true, data: { ...inventory, items: [] } };
    render(<InventoryPanel api={api} worldId="nemesis-cuba" />);

    expect(await screen.findByText('Tu inventario está vacío')).toBeTruthy();
    expect(screen.queryByTestId('inventory-content')).toBeNull();
  });

  it('permite reintentar tras un error y actualizar manualmente', async () => {
    const api = new FakeInventoryApi();
    api.result = { ok: false, status: 500, error: 'internal_error' };
    render(<InventoryPanel api={api} worldId="nemesis-cuba" />);

    await screen.findByTestId('inventory-error');
    expect(screen.getByTestId('inventory-error').textContent).toContain('no está disponible');

    api.result = { ok: true, data: inventory };
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByTestId('inventory-content');
    expect(api.calls).toBe(2);

    fireEvent.click(screen.getByTestId('inventory-refresh'));
    await waitFor(() => expect(api.calls).toBe(3));
  });
});

describe('CharacterPage — navegación accesible', () => {
  it('carga el inventario solo al activar su pestaña y lo mantiene montado', async () => {
    const profileApi = new FakeProfileApi();
    const inventoryApi = new FakeInventoryApi();
    render(
      <CharacterPage profileApi={profileApi} inventoryApi={inventoryApi} worldId="nemesis-cuba" />,
    );

    await screen.findByTestId('profile-preview');
    const profileTab = screen.getByRole('tab', { name: 'Perfil' });
    const inventoryTab = screen.getByRole('tab', { name: 'Inventario' });
    expect(profileTab.getAttribute('aria-selected')).toBe('true');
    expect(inventoryTab.getAttribute('aria-selected')).toBe('false');
    expect(document.getElementById('character-panel-inventory')?.hidden).toBe(true);
    expect(inventoryApi.calls).toBe(0);

    fireEvent.click(inventoryTab);

    expect(inventoryTab.getAttribute('aria-selected')).toBe('true');
    expect(document.getElementById('character-panel-inventory')?.hidden).toBe(false);
    await screen.findByTestId('inventory-content');
    expect(inventoryApi.calls).toBe(1);
  });

  it('permite navegar las pestañas con el teclado', () => {
    const profileApi = new FakeProfileApi();
    const inventoryApi = new FakeInventoryApi();
    render(
      <CharacterPage profileApi={profileApi} inventoryApi={inventoryApi} worldId="nemesis-cuba" />,
    );

    const profileTab = screen.getByRole('tab', { name: 'Perfil' });
    fireEvent.keyDown(profileTab, { key: 'ArrowRight' });

    expect(screen.getByRole('tab', { name: 'Inventario' }).getAttribute('aria-selected')).toBe(
      'true',
    );
  });
});
