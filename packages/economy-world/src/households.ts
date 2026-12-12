/**
 * Consumo de hogares NPC por cohortes.
 *
 * La cohorte representa población agregada; no simula cada vecino. El plan es
 * determinista: prioridad de necesidad, luego id de bien. Nunca gasta más que
 * el presupuesto disponible ni compra existencias que no existen.
 */

export interface HouseholdNeed {
  readonly goodId: string;
  readonly perCapitaMilliUnits: number;
  readonly priority: number;
}

export interface HouseholdPrice {
  readonly goodId: string;
  readonly priceMinor: number;
  readonly availableUnits: number;
}

export interface HouseholdPurchase {
  readonly goodId: string;
  readonly demandUnits: number;
  readonly purchasedUnits: number;
  readonly unsatisfiedUnits: number;
  readonly unitPriceMinor: number;
  readonly totalMinor: number;
}

export interface HouseholdPlan {
  readonly cohortId: string;
  readonly budgetMinor: number;
  readonly spentMinor: number;
  readonly purchases: readonly HouseholdPurchase[];
  readonly unsatisfiedUnits: number;
}

export function planHouseholdConsumption(input: {
  readonly cohortId: string;
  readonly population: number;
  readonly balanceMinor: number;
  readonly needs: readonly HouseholdNeed[];
  readonly prices: ReadonlyMap<string, HouseholdPrice>;
  readonly consumptionShareBp: number;
}): HouseholdPlan {
  if (!Number.isSafeInteger(input.population) || input.population < 0) {
    throw new Error('population inválida');
  }
  const share = Math.max(0, Math.min(10_000, input.consumptionShareBp));
  let remaining = Math.max(0, Math.floor((input.balanceMinor * share) / 10_000));
  const budget = remaining;
  const purchases: HouseholdPurchase[] = [];
  const ordered = [...input.needs].sort(
    (a, b) => a.priority - b.priority || a.goodId.localeCompare(b.goodId),
  );
  for (const need of ordered) {
    const demandUnits = Math.ceil((input.population * need.perCapitaMilliUnits) / 1_000);
    if (demandUnits <= 0) continue;
    const price = input.prices.get(need.goodId);
    if (price === undefined || price.priceMinor <= 0 || price.availableUnits <= 0) {
      purchases.push({
        goodId: need.goodId,
        demandUnits,
        purchasedUnits: 0,
        unsatisfiedUnits: demandUnits,
        unitPriceMinor: price?.priceMinor ?? 0,
        totalMinor: 0,
      });
      continue;
    }
    const affordable = Math.floor(remaining / price.priceMinor);
    const purchased = Math.min(demandUnits, price.availableUnits, affordable);
    const total = purchased * price.priceMinor;
    remaining -= total;
    purchases.push({
      goodId: need.goodId,
      demandUnits,
      purchasedUnits: purchased,
      unsatisfiedUnits: demandUnits - purchased,
      unitPriceMinor: price.priceMinor,
      totalMinor: total,
    });
  }
  const spent = purchases.reduce((sum, purchase) => sum + purchase.totalMinor, 0);
  const unsatisfied = purchases.reduce((sum, purchase) => sum + purchase.unsatisfiedUnits, 0);
  return {
    cohortId: input.cohortId,
    budgetMinor: budget,
    spentMinor: spent,
    purchases,
    unsatisfiedUnits: unsatisfied,
  };
}
