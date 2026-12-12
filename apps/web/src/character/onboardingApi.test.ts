import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api/client';
import { HttpOnboardingApi, onboardingErrorMessage, parseOnboardingView } from './onboardingApi';

const VIEW = {
  worldId: 'nemesis-cuba',
  characterId: '11111111-1111-4111-8111-111111111111',
  displayName: 'Lean',
  origin: {
    originTerritoryId: 'cu-la-habana',
    municipalityId: 'cu-la-habana-playa',
    territoryName: 'La Habana',
    municipalityName: 'Playa',
    label: 'Playa, La Habana',
    catalogVersion: '1.0.0',
  },
  appearance: {
    skin: 'skin-canela',
    hairStyle: 'hair-corto',
    hairColor: 'haircolor-negro',
    outfit: 'outfit-camiseta',
    accessory: 'accessory-ninguno',
  },
  completed: true,
  completedAt: '2026-12-10T00:00:00.000Z',
  version: 2,
};

describe('onboardingApi', () => {
  it('valida la vista del personaje', () => {
    expect(parseOnboardingView(VIEW)).toMatchObject({
      displayName: 'Lean',
      completed: true,
      origin: { label: 'Playa, La Habana' },
    });
  });

  it('carga el onboarding desde la ruta del mundo', async () => {
    const request = vi.fn(async () => ({ ok: true as const, data: VIEW }));
    const api = new HttpOnboardingApi({ request } as unknown as ApiClient);
    const result = await api.load('nemesis-cuba');
    expect(result.ok && result.data.displayName).toBe('Lean');
    expect(request).toHaveBeenCalledWith(
      '/worlds/nemesis-cuba/players/me/onboarding',
      expect.objectContaining({ parse: expect.any(Function) }),
    );
  });

  it('envía el cuerpo exacto al guardar', async () => {
    const request = vi.fn(async () => ({
      ok: true as const,
      data: { onboarding: VIEW, replayed: false },
    }));
    const api = new HttpOnboardingApi({ request } as unknown as ApiClient);
    const result = await api.save('nemesis-cuba', {
      displayName: 'Lean',
      origin: { originTerritoryId: 'cu-la-habana', municipalityId: 'cu-la-habana-playa' },
      appearance: VIEW.appearance,
    });
    expect(result.ok && result.data.replayed).toBe(false);
    expect(request).toHaveBeenCalledWith(
      '/worlds/nemesis-cuba/players/me/onboarding',
      expect.objectContaining({
        method: 'PUT',
        body: {
          displayName: 'Lean',
          origin: { originTerritoryId: 'cu-la-habana', municipalityId: 'cu-la-habana-playa' },
          appearance: VIEW.appearance,
        },
      }),
    );
  });

  it('traduce los errores de configuración', () => {
    expect(onboardingErrorMessage('onboarding_locked', 409)).toContain('confirmada');
    expect(onboardingErrorMessage('invalid_origin', 400)).toContain('municipio');
    expect(onboardingErrorMessage('unauthenticated', 401)).toContain('sesión');
    expect(onboardingErrorMessage('invalid_csrf', 403)).toContain('Recarga');
    expect(onboardingErrorMessage('timeout', 0)).toContain('tardó');
  });
});
