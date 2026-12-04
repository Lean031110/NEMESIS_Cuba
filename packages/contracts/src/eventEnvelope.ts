/**
 * Envelope mínimo de evento (doc 45 §5). Los eventos no sustituyen al ledger
 * ni a la autorización: son representación de hechos ya confirmados por el
 * módulo dueño del dato.
 */

export type EventVisibility = 'public' | 'player' | 'admin' | 'internal';

export interface EventEnvelope<P = unknown> {
  /** Identificador único del evento (UUID v4 o equivalente). */
  event_id: string;
  /** Tipo estable, p. ej. `ledger.transaction.posted`. */
  event_type: string;
  /** Versión del schema del evento (entero positivo). */
  event_version: number;
  /** Agregado afectado (cuenta, personaje, distrito…). */
  aggregate_id: string;
  /** Versión del agregado tras el hecho (entero no negativo). */
  aggregate_version: number;
  /** Ocurrencia lógica, instante UTC ISO-8601 asignado por el servidor. */
  occurred_at: string;
  /** Persistencia del evento en el outbox, UTC ISO-8601. */
  recorded_at: string;
  correlation_id: string;
  causation_id: string | null;
  actor_id: string;
  visibility: EventVisibility;
  payload: P;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNonEmptyString(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0;
}

/** Guardia estructural del envelope. No valida el payload: eso lo hace el schema por event_type. */
export function isEventEnvelope(value: unknown): value is EventEnvelope {
  if (!isRecord(value)) {
    return false;
  }

  return (
    isNonEmptyString(value['event_id']) &&
    isNonEmptyString(value['event_type']) &&
    typeof value['event_version'] === 'number' &&
    Number.isSafeInteger(value['event_version']) &&
    value['event_version'] >= 1 &&
    isNonEmptyString(value['aggregate_id']) &&
    typeof value['aggregate_version'] === 'number' &&
    Number.isSafeInteger(value['aggregate_version']) &&
    value['aggregate_version'] >= 0 &&
    isNonEmptyString(value['occurred_at']) &&
    isNonEmptyString(value['recorded_at']) &&
    isNonEmptyString(value['correlation_id']) &&
    (value['causation_id'] === null || isNonEmptyString(value['causation_id'])) &&
    isNonEmptyString(value['actor_id']) &&
    (value['visibility'] === 'public' ||
      value['visibility'] === 'player' ||
      value['visibility'] === 'admin' ||
      value['visibility'] === 'internal')
  );
}
