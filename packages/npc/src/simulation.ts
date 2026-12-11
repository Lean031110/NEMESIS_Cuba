export type NpcSimulationLevel = 'detailed' | 'batch' | 'aggregate';

export interface NpcSimulationCandidate {
  readonly npcId: string;
  readonly level: NpcSimulationLevel;
  readonly visible: boolean;
  /** Distancia lógica al jugador; menor es más prioritario. */
  readonly distanceUnits?: number;
}

export interface NpcSimulationBudget {
  readonly detailed: number;
  readonly batch: number;
}

export interface NpcSimulationAssignment {
  readonly npcId: string;
  readonly level: Exclude<NpcSimulationLevel, 'aggregate'>;
}

export interface NpcSimulationPlan {
  readonly assignments: readonly NpcSimulationAssignment[];
  readonly deferred: readonly string[];
  readonly aggregate: readonly string[];
}

function budget(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} debe ser un entero no negativo`);
  }
  return value;
}

/**
 * Carga selectiva determinista. Los NPC visibles y cercanos consumen primero
 * el presupuesto detallado; el resto pasa a lote. Lo que excede ambos
 * presupuestos se difiere al siguiente ciclo. Los NPC `aggregate` no se
 * simulan individualmente: los cubre la simulación regional.
 */
export function planNpcSimulation(
  candidates: readonly NpcSimulationCandidate[],
  limits: NpcSimulationBudget,
): NpcSimulationPlan {
  const detailedBudget = budget(limits.detailed, 'detailed');
  const batchBudget = budget(limits.batch, 'batch');
  const ordered = [...candidates].sort((a, b) => {
    if (a.visible !== b.visible) return a.visible ? -1 : 1;
    const distanceA = a.distanceUnits ?? Number.MAX_SAFE_INTEGER;
    const distanceB = b.distanceUnits ?? Number.MAX_SAFE_INTEGER;
    if (distanceA !== distanceB) return distanceA - distanceB;
    if (a.level !== b.level) return a.level === 'detailed' ? -1 : 1;
    return a.npcId.localeCompare(b.npcId);
  });

  const assignments: NpcSimulationAssignment[] = [];
  const deferred: string[] = [];
  const aggregate: string[] = [];
  let detailedUsed = 0;
  let batchUsed = 0;

  for (const candidate of ordered) {
    if (candidate.level === 'aggregate') {
      aggregate.push(candidate.npcId);
      continue;
    }
    if (candidate.level === 'detailed' && detailedUsed < detailedBudget) {
      assignments.push({ npcId: candidate.npcId, level: 'detailed' });
      detailedUsed += 1;
      continue;
    }
    if (batchUsed < batchBudget) {
      assignments.push({ npcId: candidate.npcId, level: 'batch' });
      batchUsed += 1;
      continue;
    }
    deferred.push(candidate.npcId);
  }

  return { assignments, deferred, aggregate };
}
