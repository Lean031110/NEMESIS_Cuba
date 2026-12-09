import type { ApiFailure } from './client';

/** Mensajes de UI para errores de red/API. Nunca exponen detalles internos. */
export function apiErrorMessage(failure: ApiFailure): string {
  if (failure.status === 0) {
    return 'No se pudo contactar con el servidor. Revisa tu conexión.';
  }
  switch (failure.error) {
    case 'unauthenticated':
      return 'Tu sesión ha caducado. Entra de nuevo.';
    case 'forbidden':
      return 'No tienes permiso para consultar estos datos.';
    case 'world_not_bootstrapped':
      return 'El mundo todavía se está preparando. Inténtalo de nuevo en unos segundos.';
    case 'account_not_found':
      return 'La cartera del personaje no está disponible.';
    case 'rate_limited':
      return 'Demasiadas solicitudes. Espera un momento.';
    case 'invalid_response':
      return 'El servidor devolvió una respuesta inesperada.';
    case 'internal_error':
      return 'El servicio no está disponible en este momento.';
    default:
      return `No se pudieron cargar los datos (${failure.error}).`;
  }
}
