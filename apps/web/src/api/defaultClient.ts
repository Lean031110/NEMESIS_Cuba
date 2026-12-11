import { ApiClient } from './client';

/** Cliente compartido: mismo origen y `VITE_API_URL` para todos los dominios. */
export const apiClient = new ApiClient({ baseUrl: import.meta.env['VITE_API_URL'] ?? '' });
