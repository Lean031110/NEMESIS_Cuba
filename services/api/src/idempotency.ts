/** Clave de idempotencia aceptada por las mutaciones del jugador. */
const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export function parseIdempotencyKey(value: string | string[] | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return IDEMPOTENCY_PATTERN.test(trimmed) ? trimmed : null;
}
