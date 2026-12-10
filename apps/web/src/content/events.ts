/**
 * Eventos públicos.
 *
 * No hay eventos programados todavía. La lista se deja vacía a propósito: el
 * portal muestra un estado vacío honesto en lugar de inventar fechas o
 * inscripciones que no existen. Cuando exista un calendario real, esta fuente
 * se sustituirá por su contrato de lectura.
 */

export interface PublicEvent {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly description: readonly string[];
  readonly category: 'comunidad' | 'mundo' | 'economia' | 'tutorial';
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly timezone: 'America/Havana';
  readonly territory: string | null;
  readonly requirements: readonly string[];
  readonly status: 'programado' | 'activo' | 'finalizado';
  readonly participation: string;
}

export const PUBLIC_EVENTS: readonly PublicEvent[] = [];

export const EVENTS_POLICY = {
  title: 'Todavía no hay eventos programados',
  text: 'El calendario público se activará cuando exista un contrato de eventos con fechas verificadas. No mostramos eventos de demostración ni inscripciones que no puedan confirmarse.',
  requirements: [
    'Un calendario con fecha, horario de Cuba y territorio.',
    'Un contrato de participación con confirmación del servidor.',
    'Moderación y aforo cuando el evento sea multijugador.',
  ],
} as const;
