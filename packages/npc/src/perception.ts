import { NPC_POLICY_V1, remember } from './engine.js';
import type { NpcMemory, NpcPolicy, NpcState } from './types.js';

export interface NpcObservation {
  readonly nearbyNpcIds: readonly string[];
  readonly recentEventIds: readonly string[];
  readonly placeId: string;
  readonly foodUnits: number;
  readonly moneyMinor: number | null;
}

export interface NpcObservedMemory {
  readonly memory: readonly NpcMemory[];
  readonly added: readonly string[];
}

function assertNow(nowMs: number): void {
  if (!Number.isFinite(nowMs) || nowMs < 0) {
    throw new Error('nowMs debe ser finito y no negativo');
  }
}

/**
 * Convierte observaciones autoritativas en memoria persistente. El cliente no
 * aporta observaciones: `NpcAutonomyStore` las construye desde PostgreSQL.
 * La función es pura y determinista; repetir la misma observación actualiza
 * `lastSeenMs` sin duplicar entradas.
 */
export function observeNpcWorld(
  state: NpcState,
  observation: NpcObservation,
  nowMs: number,
  policy: NpcPolicy = NPC_POLICY_V1,
): NpcObservedMemory {
  assertNow(nowMs);
  if (!Number.isInteger(observation.foodUnits) || observation.foodUnits < 0) {
    throw new Error('foodUnits debe ser un entero no negativo');
  }
  if (
    observation.moneyMinor !== null &&
    (!Number.isFinite(observation.moneyMinor) || observation.moneyMinor < 0)
  ) {
    throw new Error('moneyMinor debe ser finito y no negativo');
  }
  if (observation.placeId.length === 0) throw new Error('placeId es obligatorio');

  let memory = state.memory;
  const before = new Set(memory.map((entry) => entry.id));
  const seen: string[] = [];

  for (const npcId of [...new Set(observation.nearbyNpcIds)].sort()) {
    const id = `npc:${npcId}`;
    memory = remember(
      memory,
      {
        id,
        kind: 'person',
        subjectId: npcId,
        salience: 0.55,
        createdAtMs: nowMs,
        lastSeenMs: nowMs,
      },
      policy,
    );
    seen.push(id);
  }

  for (const eventId of [...new Set(observation.recentEventIds)].sort()) {
    const id = `event:${eventId}`;
    memory = remember(
      memory,
      {
        id,
        kind: 'event',
        subjectId: eventId,
        salience: 0.3,
        createdAtMs: nowMs,
        lastSeenMs: nowMs,
      },
      policy,
    );
    seen.push(id);
  }

  const placeMemoryId = `place:${observation.placeId}`;
  memory = remember(
    memory,
    {
      id: placeMemoryId,
      kind: 'place',
      subjectId: observation.placeId,
      salience: 0.2,
      createdAtMs: nowMs,
      lastSeenMs: nowMs,
    },
    policy,
  );
  seen.push(placeMemoryId);

  return {
    memory,
    added: seen.filter((id) => !before.has(id)),
  };
}
