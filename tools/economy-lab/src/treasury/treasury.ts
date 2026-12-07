/**
 * Tesorería del Estado: presupuesto separado del banco y del BCN.
 *
 * No puede emitir CUP. Si no tiene caja, paga parcialmente y registra el déficit;
 * el escenario que quiera más gasto debe subir ingresos o recibir una emisión
 * autorizada por el BCN, contabilizada como tal.
 */

export interface TreasuryState {
  cash: number;
  revenueToday: number;
  spendingToday: number;
  taxRevenue: number;
  bodegaRevenue: number;
  rentRevenue: number;
  utilityRevenue: number;
  publicWagesPaid: number;
  procurementSpent: number;
  transfersPaid: number;
  arrearsPublicWages: number;
  arrearsProcurement: number;
  cumulativeDeficit: number;
  shortfallDays: number;
  procurementUnits: number;
}

export function createTreasury(cash: number): TreasuryState {
  return {
    cash,
    revenueToday: 0,
    spendingToday: 0,
    taxRevenue: 0,
    bodegaRevenue: 0,
    rentRevenue: 0,
    utilityRevenue: 0,
    publicWagesPaid: 0,
    procurementSpent: 0,
    transfersPaid: 0,
    arrearsPublicWages: 0,
    arrearsProcurement: 0,
    cumulativeDeficit: 0,
    shortfallDays: 0,
    procurementUnits: 0,
  };
}

export interface SpendResult {
  readonly paid: number;
  readonly shortfall: number;
}

/** Gasto con restricción de caja: nunca deja la cuenta negativa. */
export function spendWithinCash(available: number, requested: number): SpendResult {
  if (requested < 0) throw new RangeError('gasto negativo');
  const paid = Math.min(available, requested);
  return { paid, shortfall: requested - paid };
}

export interface TaxBases {
  readonly sales: number;
  readonly payroll: number;
  readonly profit: number;
  readonly evasionBp: number;
}

export interface TaxRates {
  readonly salesTaxBp: number;
  readonly payrollTaxBp: number;
  readonly profitTaxBp: number;
}

/** Calcula la recaudación por tipo y su base imponible declarada. */
export function computeTaxes(
  bases: TaxBases,
  rates: TaxRates,
): { sales: number; payroll: number; profit: number; total: number } {
  const reported = (base: number): number =>
    Math.max(0, Math.round((base * (10_000 - bases.evasionBp)) / 10_000));
  const sales = Math.floor((reported(bases.sales) * rates.salesTaxBp) / 10_000);
  const payroll = Math.floor((reported(bases.payroll) * rates.payrollTaxBp) / 10_000);
  const profit = Math.floor((Math.max(0, reported(bases.profit)) * rates.profitTaxBp) / 10_000);
  return { sales, payroll, profit, total: sales + payroll + profit };
}

export function resetDaily(treasury: TreasuryState): void {
  treasury.revenueToday = 0;
  treasury.spendingToday = 0;
}

/** Fondo de estabilización: mide meses de nómina pública cubiertos por caja. */
export function payrollCoverageDays(treasury: TreasuryState, dailyPublicWage: number): number {
  if (dailyPublicWage <= 0) return Number.POSITIVE_INFINITY;
  return Math.floor(treasury.cash / dailyPublicWage);
}
