import { describe, expect, it } from 'vitest';
import { isEventEnvelope, type EventEnvelope } from './eventEnvelope.js';

function baseEnvelope(): EventEnvelope {
  return {
    event_id: 'e1f7a9c0-6f1f-4c2d-8e2a-000000000001',
    event_type: 'ledger.transaction.posted',
    event_version: 1,
    aggregate_id: 'account:cup:treasury',
    aggregate_version: 42,
    occurred_at: '2026-12-03T12:00:00.000Z',
    recorded_at: '2026-12-03T12:00:00.050Z',
    correlation_id: 'corr-0001',
    causation_id: null,
    actor_id: 'system:scheduler',
    visibility: 'internal',
    payload: { postings: 2 },
  };
}

describe('packages/contracts — envelope de evento', () => {
  it('acepta un envelope completo', () => {
    expect(isEventEnvelope(baseEnvelope())).toBe(true);
  });

  it('conserva el payload tipado sin validarlo aquí', () => {
    const envelope = baseEnvelope();
    const narrowed: EventEnvelope<{ postings: number }> = envelope as EventEnvelope<{
      postings: number;
    }>;

    expect(narrowed.payload.postings).toBe(2);
  });

  it('rechaza campos ausentes o vacíos', () => {
    for (const field of ['event_id', 'event_type', 'correlation_id', 'actor_id']) {
      const broken = { ...baseEnvelope(), [field]: '' };

      expect(isEventEnvelope(broken)).toBe(false);
    }
  });

  it('rechaza versiones no enteras o negativas', () => {
    expect(isEventEnvelope({ ...baseEnvelope(), event_version: 1.5 })).toBe(false);
    expect(isEventEnvelope({ ...baseEnvelope(), event_version: 0 })).toBe(false);
    expect(isEventEnvelope({ ...baseEnvelope(), aggregate_version: -1 })).toBe(false);
  });

  it('rechaza visibilidad desconocida y no-objeto', () => {
    expect(isEventEnvelope({ ...baseEnvelope(), visibility: 'secret' })).toBe(false);
    expect(isEventEnvelope(null)).toBe(false);
    expect(isEventEnvelope('evento')).toBe(false);
  });
});
