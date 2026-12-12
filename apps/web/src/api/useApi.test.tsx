// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useApi } from './useApi';

describe('useApi', () => {
  it('convierte una promesa rechazada en un error controlado', async () => {
    const { result } = renderHook(() =>
      useApi(() => Promise.reject(new Error('fallo inesperado')), []),
    );
    await waitFor(() => expect(result.current.state.status).toBe('error'));
    expect(result.current.state).toMatchObject({
      status: 'error',
      failure: { ok: false, status: 0, error: 'transport' },
    });
  });
});
