export interface NpcEnterpriseDefinition {
  readonly enterpriseId: string;
  readonly ownerNpcId: string;
  readonly placeId: string;
  readonly name: string;
  readonly productId: string;
  readonly inputProductId: string;
  readonly inputUnits: number;
  readonly outputUnits: number;
  readonly capacityPerCycle: number;
}

export interface NpcProductionPlan {
  readonly enterpriseId: string;
  readonly batches: number;
  readonly inputProductId: string;
  readonly inputUnits: number;
  readonly outputProductId: string;
  readonly outputUnits: number;
  readonly reason: string;
}

function positiveInt(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${label} debe ser entero >= 1`);
  return value;
}

/**
 * Plan determinista de producción. Solo consume insumos existentes y nunca
 * supera la capacidad del ciclo. No toca el ledger: la producción física se
 * registra en `npc_production_run` y el inventario en `npc_inventory`.
 */
export function planProduction(
  enterprise: NpcEnterpriseDefinition,
  inventory: Readonly<Record<string, number>>,
): NpcProductionPlan {
  const inputUnits = positiveInt(enterprise.inputUnits, 'inputUnits');
  const outputUnits = positiveInt(enterprise.outputUnits, 'outputUnits');
  const capacity = positiveInt(enterprise.capacityPerCycle, 'capacityPerCycle');
  const available = inventory[enterprise.inputProductId] ?? 0;
  if (!Number.isFinite(available) || available < 0) throw new Error('inventario inválido');
  const batches = Math.min(capacity, Math.floor(available / inputUnits));
  return {
    enterpriseId: enterprise.enterpriseId,
    batches,
    inputProductId: enterprise.inputProductId,
    inputUnits: batches * inputUnits,
    outputProductId: enterprise.productId,
    outputUnits: batches * outputUnits,
    reason: batches === 0 ? 'insumos insuficientes' : 'producción planificada',
  };
}

export function applyProductionPlan(
  inventory: Readonly<Record<string, number>>,
  plan: NpcProductionPlan,
): Record<string, number> {
  const next = { ...inventory };
  const input = (next[plan.inputProductId] ?? 0) - plan.inputUnits;
  if (input < 0) throw new Error('producción dejaría inventario negativo');
  next[plan.inputProductId] = input;
  next[plan.outputProductId] = (next[plan.outputProductId] ?? 0) + plan.outputUnits;
  return next;
}
