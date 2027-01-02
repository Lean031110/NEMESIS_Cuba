/**
 * Decisiones comerciales deterministas de un comerciante NPC.
 *
 * Reposición, rebaja de perecederos y aceptación de ventas se calculan con
 * datos observados. Sin historial no se inventa demanda: el comerciante pide
 * cero y lo explica. Nunca vende por debajo del coste ni más de lo que tiene.
 */

export interface MerchantStockLine {
  readonly goodId: string;
  readonly units: number;
  readonly capacityUnits: number;
  readonly unitCostMinor: number;
  /** Ventas de los últimos días, de más antigua a más reciente. */
  readonly recentDailySales: readonly number[];
  /** Días de vida útil restantes; `undefined` si no es perecedero. */
  readonly daysRemaining?: number;
  /** Demanda diaria observada cuando no hay historial; nunca estimada. */
  readonly baselineDailyUnits?: number;
}

export interface MerchantPolicy {
  readonly coverageDays: number;
  readonly safetyStockBp: number;
  readonly cashReserveMinor: number;
  readonly maxOrderUnitsPerGood: number;
  readonly maxOrderUnitsTotal: number;
  readonly soldOutCoverageDays: number;
}

export const MERCHANT_POLICY_V1: MerchantPolicy = Object.freeze({
  coverageDays: 5,
  safetyStockBp: 2_000,
  cashReserveMinor: 2_000,
  maxOrderUnitsPerGood: 200,
  maxOrderUnitsTotal: 1_000,
  soldOutCoverageDays: 3,
});

export type RestockReason =
  | 'reposicion_normal'
  | 'sin_demanda_observada'
  | 'caducado'
  | 'lleno'
  | 'presupuesto_insuficiente'
  | 'sin_coste';

export interface RestockLine {
  readonly goodId: string;
  readonly unitsOrdered: number;
  readonly expectedCostMinor: number;
  readonly daysOfCover: number;
  readonly reason: RestockReason;
}

export interface RestockPlan {
  readonly merchantId: string;
  readonly cashMinor: number;
  readonly plannedCostMinor: number;
  readonly cashLeftMinor: number;
  readonly lines: readonly RestockLine[];
  readonly notes: readonly string[];
}

function assertNonNegativeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} debe ser un entero no negativo`);
  }
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

/** Media móvil ponderada; el día más reciente pesa más. */
export function forecastDailyDemand(sales: readonly number[]): number {
  const clean = sales.map((value) => (Number.isFinite(value) && value > 0 ? value : 0));
  if (clean.length === 0) return 0;
  let weighted = 0;
  let weights = 0;
  clean.forEach((value, index) => {
    const weight = index === clean.length - 1 ? 2 : 1;
    weighted += value * weight;
    weights += weight;
  });
  return round(weighted / weights);
}

export function planMerchantRestock(input: {
  readonly merchantId: string;
  readonly cashMinor: number;
  readonly lines: readonly MerchantStockLine[];
  readonly policy?: MerchantPolicy;
}): RestockPlan {
  assertNonNegativeInteger(input.cashMinor, 'cashMinor');
  const policy = input.policy ?? MERCHANT_POLICY_V1;
  if (!Number.isFinite(policy.coverageDays) || policy.coverageDays <= 0) {
    throw new Error('coverageDays debe ser > 0');
  }
  const budget = Math.max(0, input.cashMinor - Math.max(0, policy.cashReserveMinor));
  let remaining = budget;
  let totalOrdered = 0;
  const notes: string[] = [];

  const evaluated = input.lines.map((line) => {
    assertNonNegativeInteger(line.units, `${line.goodId}.units`);
    assertNonNegativeInteger(line.capacityUnits, `${line.goodId}.capacityUnits`);
    assertNonNegativeInteger(line.unitCostMinor, `${line.goodId}.unitCostMinor`);
    const recent = line.recentDailySales.map((value) =>
      Number.isFinite(value) && value > 0 ? value : 0,
    );
    let forecast = forecastDailyDemand(recent);
    let basis: RestockReason = 'reposicion_normal';
    if (forecast === 0) {
      const baseline = line.baselineDailyUnits ?? 0;
      forecast = Math.max(0, Math.floor(baseline));
      basis = 'sin_demanda_observada';
    }
    const coverage = forecast > 0 ? policy.coverageDays : policy.soldOutCoverageDays;
    const safety = Math.round((forecast * policy.safetyStockBp) / 10_000);
    const target = Math.ceil(forecast * coverage) + safety;
    const daysOfCover = forecast > 0 ? round(line.units / forecast) : 0;
    return { line, forecast, target, daysOfCover, basis };
  });

  evaluated.sort(
    (left, right) =>
      left.daysOfCover - right.daysOfCover || left.line.goodId.localeCompare(right.line.goodId),
  );

  const lines: RestockLine[] = [];
  for (const item of evaluated) {
    const { line, target, daysOfCover } = item;
    if (item.forecast === 0) {
      lines.push({
        goodId: line.goodId,
        unitsOrdered: 0,
        expectedCostMinor: 0,
        daysOfCover,
        reason: 'sin_demanda_observada',
      });
      continue;
    }
    if (line.unitCostMinor === 0) {
      lines.push({
        goodId: line.goodId,
        unitsOrdered: 0,
        expectedCostMinor: 0,
        daysOfCover,
        reason: 'sin_coste',
      });
      continue;
    }
    if (line.daysRemaining !== undefined && line.daysRemaining <= 0) {
      lines.push({
        goodId: line.goodId,
        unitsOrdered: 0,
        expectedCostMinor: 0,
        daysOfCover,
        reason: 'caducado',
      });
      continue;
    }
    const room = Math.max(0, line.capacityUnits - line.units);
    if (room === 0) {
      lines.push({
        goodId: line.goodId,
        unitsOrdered: 0,
        expectedCostMinor: 0,
        daysOfCover,
        reason: 'lleno',
      });
      continue;
    }
    const desired = Math.max(0, target - line.units);
    const capped = Math.min(desired, room, policy.maxOrderUnitsPerGood);
    const totalLeft = Math.max(0, policy.maxOrderUnitsTotal - totalOrdered);
    const affordable = Math.floor(remaining / line.unitCostMinor);
    const unitsOrdered = Math.max(0, Math.min(capped, totalLeft, affordable));
    if (unitsOrdered === 0 && desired > 0) {
      lines.push({
        goodId: line.goodId,
        unitsOrdered: 0,
        expectedCostMinor: 0,
        daysOfCover,
        reason: 'presupuesto_insuficiente',
      });
      continue;
    }
    const expectedCostMinor = unitsOrdered * line.unitCostMinor;
    remaining -= expectedCostMinor;
    totalOrdered += unitsOrdered;
    lines.push({
      goodId: line.goodId,
      unitsOrdered,
      expectedCostMinor,
      daysOfCover,
      reason: unitsOrdered < desired ? 'presupuesto_insuficiente' : item.basis,
    });
    if (unitsOrdered < desired) {
      notes.push(`${line.goodId}: pedido recortado por presupuesto, capacidad o tope`);
    }
  }

  const plannedCostMinor = lines.reduce((sum, line) => sum + line.expectedCostMinor, 0);
  return {
    merchantId: input.merchantId,
    cashMinor: input.cashMinor,
    plannedCostMinor,
    cashLeftMinor: input.cashMinor - plannedCostMinor,
    lines,
    notes,
  };
}

export interface MarkdownPolicy {
  readonly tiersBp: readonly { readonly maxDaysRemaining: number; readonly discountBp: number }[];
  readonly maxDiscountBp: number;
}

export const MERCHANT_MARKDOWN_POLICY_V1: MarkdownPolicy = Object.freeze({
  tiersBp: Object.freeze([
    { maxDaysRemaining: 1, discountBp: 5_000 },
    { maxDaysRemaining: 3, discountBp: 2_500 },
    { maxDaysRemaining: 5, discountBp: 1_000 },
  ]),
  maxDiscountBp: 5_000,
});

export interface MarkdownLine {
  readonly goodId: string;
  readonly priceMinor: number;
  readonly discountBp: number;
  readonly reason: 'perecedero' | 'sin_rebaja';
}

/** Rebaja perecederos sin bajar del coste unitario. */
export function planMerchantMarkdowns(input: {
  readonly lines: readonly {
    readonly goodId: string;
    readonly priceMinor: number;
    readonly unitCostMinor: number;
    readonly daysRemaining?: number;
  }[];
  readonly policy?: MarkdownPolicy;
}): MarkdownLine[] {
  const policy = input.policy ?? MERCHANT_MARKDOWN_POLICY_V1;
  return input.lines.map((line) => {
    if (line.daysRemaining === undefined || line.daysRemaining > 5) {
      return {
        goodId: line.goodId,
        priceMinor: line.priceMinor,
        discountBp: 0,
        reason: 'sin_rebaja',
      };
    }
    const tier = [...policy.tiersBp]
      .sort((left, right) => left.maxDaysRemaining - right.maxDaysRemaining)
      .find(
        (item) => line.daysRemaining !== undefined && line.daysRemaining <= item.maxDaysRemaining,
      );
    const discountBp = Math.min(tier?.discountBp ?? 0, policy.maxDiscountBp);
    const discounted = Math.round((line.priceMinor * (10_000 - discountBp)) / 10_000);
    const floor = Math.max(1, line.unitCostMinor);
    return {
      goodId: line.goodId,
      priceMinor: Math.max(floor, discounted),
      discountBp,
      reason: 'perecedero',
    };
  });
}

export type SaleReason =
  | 'aceptada'
  | 'sin_existencias'
  | 'precio_bajo_minimo'
  | 'comprador_sin_saldo'
  | 'cantidad_invalida'
  | 'limite_diario';

export interface SaleDecision {
  readonly acceptedUnits: number;
  readonly totalMinor: number;
  readonly reason: SaleReason;
}

/** Decide una venta concreta; el ledger vuelve a validar saldo y cuadre. */
export function decideMerchantSale(input: {
  readonly requestedUnits: number;
  readonly stockUnits: number;
  readonly priceMinor: number;
  readonly minPriceMinor: number;
  readonly buyerMoneyMinor: number;
  readonly soldTodayUnits?: number;
  readonly dailyLimitUnits?: number;
}): SaleDecision {
  if (!Number.isSafeInteger(input.requestedUnits) || input.requestedUnits <= 0) {
    return { acceptedUnits: 0, totalMinor: 0, reason: 'cantidad_invalida' };
  }
  if (!Number.isSafeInteger(input.priceMinor) || input.priceMinor <= 0) {
    return { acceptedUnits: 0, totalMinor: 0, reason: 'precio_bajo_minimo' };
  }
  if (input.priceMinor < input.minPriceMinor) {
    return { acceptedUnits: 0, totalMinor: 0, reason: 'precio_bajo_minimo' };
  }
  if (input.stockUnits <= 0) {
    return { acceptedUnits: 0, totalMinor: 0, reason: 'sin_existencias' };
  }
  if (input.buyerMoneyMinor <= 0) {
    return { acceptedUnits: 0, totalMinor: 0, reason: 'comprador_sin_saldo' };
  }
  const dailyRoom =
    input.dailyLimitUnits === undefined
      ? input.requestedUnits
      : Math.max(0, input.dailyLimitUnits - (input.soldTodayUnits ?? 0));
  if (dailyRoom <= 0) return { acceptedUnits: 0, totalMinor: 0, reason: 'limite_diario' };
  const byStock = Math.min(input.requestedUnits, input.stockUnits, dailyRoom);
  const byMoney = Math.floor(input.buyerMoneyMinor / input.priceMinor);
  const acceptedUnits = Math.max(0, Math.min(byStock, byMoney));
  if (acceptedUnits === 0) {
    return { acceptedUnits: 0, totalMinor: 0, reason: 'comprador_sin_saldo' };
  }
  const totalMinor = acceptedUnits * input.priceMinor;
  if (!Number.isSafeInteger(totalMinor)) {
    return { acceptedUnits: 0, totalMinor: 0, reason: 'cantidad_invalida' };
  }
  return { acceptedUnits, totalMinor, reason: 'aceptada' };
}
