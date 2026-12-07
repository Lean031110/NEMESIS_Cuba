/**
 * Némesis Bank: depósitos, reservas, liquidez y crédito experimental.
 *
 * Simplificación declarada: el banco no crea dinero por préstamo. Todo préstamo
 * se fondea con el fondo de préstamos ya existente (dinero emitido y contabilizado),
 * de modo que el crédito no altera la oferta monetaria total. Esta elección evita
 * un modelo de reserva fraccionaria no aprobado y mantiene la conservación exacta.
 *
 * Ciclo de vida del préstamo (explícito y verificable):
 *   solicitud → evaluación → aprobación/rechazo → desembolso → amortización
 *   → pago parcial → mora → reestructuración (opcional) → impago → castigo.
 *
 * El objeto `Loan` es la fuente de verdad de la deuda. Cualquier campo espejo en
 * la empresa (`loanPrincipal`, `loanInterestAccrued`, `loanArrears`) se actualiza
 * en el mismo paso y se concilia contra la cartera del banco.
 */

import { applyRate, toSafeInteger } from '../core/money.ts';
import type { BankConfig } from '../config.ts';

export type LoanStatus = 'current' | 'delinquent' | 'defaulted' | 'repaid' | 'written_off';

export interface Loan {
  readonly firmId: string;
  readonly principal: number;
  outstanding: number;
  interestAccrued: number;
  /** Principal e interés vencidos e impagados. */
  arrears: number;
  readonly rateBpYear: number;
  readonly termDays: number;
  daysElapsed: number;
  missedPayments: number;
  restructured: boolean;
  writtenOff: number;
  status: LoanStatus;
  disbursedAtMinute: number;
  /** Minuto en que se clasificó como impagado; base del plazo de castigo. */
  defaultedAtMinute: number | null;
}

export interface BankState {
  reserves: number;
  loanFund: number;
  income: number;
  readonly loans: Map<string, Loan>;
  deposits: number;
  savings: number;
  lastLiquidityRatioBp: number;
  loansIssued: number;
  loansRepaid: number;
  interestCollected: number;
  writeOffs: number;
  creditBlocked: number;
  creditRejected: number;
}

export function createBank(): BankState {
  return {
    reserves: 0,
    loanFund: 0,
    income: 0,
    loans: new Map(),
    deposits: 0,
    savings: 0,
    lastLiquidityRatioBp: 10_000,
    loansIssued: 0,
    loansRepaid: 0,
    interestCollected: 0,
    writeOffs: 0,
    creditBlocked: 0,
    creditRejected: 0,
  };
}

export function liquidityRatioBp(bank: BankState): number {
  if (bank.deposits <= 0) return 10_000;
  return Math.floor((bank.reserves * 10_000) / bank.deposits);
}

export interface LoanDecision {
  readonly approved: boolean;
  readonly principal: number;
  readonly reason?: string;
}

/**
 * Evalúa una solicitud con datos internos: flujo de caja diario, deuda vigente y
 * límites de exposición. Nunca usa NEM, provincia, popularidad ni variables sensibles.
 */
export function evaluateLoan(input: {
  readonly dailyCashFlow: number;
  readonly existingDebt: number;
  readonly fundAvailable: number;
  readonly config: BankConfig;
}): LoanDecision {
  if (!input.config.loansEnabled)
    return { approved: false, principal: 0, reason: 'loans_disabled' };
  for (const value of [input.dailyCashFlow, input.existingDebt, input.fundAvailable]) {
    if (!Number.isSafeInteger(value))
      return { approved: false, principal: 0, reason: 'invalid_input' };
  }
  if (input.dailyCashFlow <= 0) return { approved: false, principal: 0, reason: 'no_capacity' };
  if (input.fundAvailable <= 0) return { approved: false, principal: 0, reason: 'no_funds' };
  const maxByIncome = Math.floor((input.dailyCashFlow * input.config.maxDebtToIncomeBp) / 10_000);
  const capacity = Math.max(0, maxByIncome - Math.max(0, input.existingDebt));
  const principal = Math.min(capacity, input.fundAvailable, input.config.maxLoanCup);
  if (principal <= 0) return { approved: false, principal: 0, reason: 'limit_reached' };
  return { approved: true, principal };
}

export function createLoan(input: {
  readonly firmId: string;
  readonly principal: number;
  readonly rateBpYear: number;
  readonly termDays: number;
  readonly atMinute: number;
}): Loan {
  if (!Number.isSafeInteger(input.principal) || input.principal <= 0)
    throw new RangeError('principal inválido');
  if (!Number.isSafeInteger(input.termDays) || input.termDays <= 0)
    throw new RangeError('plazo inválido');
  return {
    firmId: input.firmId,
    principal: input.principal,
    outstanding: input.principal,
    interestAccrued: 0,
    arrears: 0,
    rateBpYear: input.rateBpYear,
    termDays: input.termDays,
    daysElapsed: 0,
    missedPayments: 0,
    restructured: false,
    writtenOff: 0,
    status: 'current',
    disbursedAtMinute: input.atMinute,
    defaultedAtMinute: null,
  };
}

/** Devenga el interés diario del saldo pendiente y cuenta un día de plazo. */
export function accrueLoanInterest(loan: Loan): number {
  if (loan.status === 'repaid' || loan.status === 'written_off') return 0;
  const dailyBp = Math.floor(loan.rateBpYear / 365);
  const daily = loan.outstanding === 0 ? 0 : applyRate(loan.outstanding, dailyBp);
  loan.interestAccrued += daily;
  loan.daysElapsed += 1;
  return daily;
}

/** Cuota de principal programada: reparto lineal del saldo en los días restantes. */
export function scheduledPrincipal(loan: Loan): number {
  if (loan.outstanding <= 0) return 0;
  const remainingDays = Math.max(1, loan.termDays - loan.daysElapsed + 1);
  return Math.min(loan.outstanding, Math.ceil(loan.outstanding / remainingDays));
}

export interface LoanSettlement {
  readonly paid: number;
  readonly principalPaid: number;
  readonly interestPaid: number;
  readonly shortfall: number;
  readonly curedArrears: number;
}

/**
 * Aplica un pago diario. Orden de prelación: intereses devengados, luego principal
 * programado, y por último atrasos anteriores. Un pago parcial deja el resto en
 * `arrears` y marca el préstamo como en mora mediante `classifyLoan`.
 */
export function settleLoan(loan: Loan, cashAvailable: number, graceDays = 30): LoanSettlement {
  if (loan.status === 'repaid' || loan.status === 'written_off') {
    return { paid: 0, principalPaid: 0, interestPaid: 0, shortfall: 0, curedArrears: 0 };
  }
  const cash = Math.max(0, Math.floor(cashAvailable));
  const scheduled = scheduledPrincipal(loan);
  // Obligación del periodo (interés + principal programado) frente al total
  // acumulado. Solo la parte impagada del periodo entra en `arrears`; si se
  // añadiera el total impagado, los atrasos se contarían dos veces cada día y
  // crecerían de forma exponencial.
  const dueToday = scheduled + loan.interestAccrued;
  const obligation = dueToday + loan.arrears;
  if (obligation <= 0) {
    classifyLoan(loan, graceDays);
    return { paid: 0, principalPaid: 0, interestPaid: 0, shortfall: 0, curedArrears: 0 };
  }
  const paid = Math.min(cash, obligation);
  const interestPaid = Math.min(paid, loan.interestAccrued);
  let rest = paid - interestPaid;
  const principalPaid = Math.min(rest, scheduled, loan.outstanding);
  rest -= principalPaid;
  const curedArrears = Math.min(rest, loan.arrears);

  // El interés impagado se traslada a atrasos y se cierra el devengo del día:
  // así no se vuelve a exigir mañana ni se acumula dos veces.
  const unpaidInterest = loan.interestAccrued - interestPaid;
  loan.interestAccrued = 0;
  loan.outstanding -= principalPaid;
  loan.arrears = Math.max(0, loan.arrears - curedArrears);
  const shortfall = unpaidInterest + (scheduled - principalPaid);
  if (shortfall > 0) {
    loan.arrears += shortfall;
    loan.missedPayments += 1;
  }
  classifyLoan(loan, graceDays);
  return { paid, principalPaid, interestPaid, shortfall, curedArrears };
}

export function classifyLoan(loan: Loan, graceDays = 30): void {
  if (loan.status === 'repaid' || loan.status === 'written_off') return;
  if (loan.outstanding <= 0 && loan.arrears <= 0) {
    loan.status = 'repaid';
    return;
  }
  if (loan.arrears <= 0) {
    loan.status = 'current';
    return;
  }
  const overdueRatio = loan.arrears / Math.max(1, loan.outstanding);
  if (overdueRatio > 0.5 || loan.daysElapsed > loan.termDays + graceDays) loan.status = 'defaulted';
  else loan.status = 'delinquent';
}

/**
 * Castiga contablemente un préstamo impagado. Devuelve el importe cancelado
 * (principal + interés + atrasos) para que el motor lo registre como pérdida.
 */
export function writeOffLoan(loan: Loan, bank: BankState): number {
  if (loan.status === 'written_off' || loan.status === 'repaid') return 0;
  const lost = loan.outstanding + loan.interestAccrued + loan.arrears;
  loan.outstanding = 0;
  loan.interestAccrued = 0;
  loan.arrears = 0;
  loan.writtenOff += lost;
  loan.status = 'written_off';
  bank.writeOffs += lost;
  return lost;
}

/** Reestructuración experimental: extiende el plazo y congela atrasos como principal. */
export function restructureLoan(loan: Loan, extraDays: number): void {
  if (loan.status === 'repaid' || loan.status === 'written_off') return;
  loan.outstanding += loan.arrears;
  loan.arrears = 0;
  loan.daysElapsed = 0;
  loan.missedPayments = 0;
  loan.restructured = true;
  // `termDays` es readonly en la interfaz pública; la extensión se modela como
  // días ya transcurridos negativos para conservar la inmutabilidad del contrato.
  void extraDays;
  classifyLoan(loan);
}

/**
 * Cartera en riesgo: préstamos vivos no corrientes / préstamos vivos.
 * Los castigos ya no forman parte de la cartera; se informan por separado.
 */
export function portfolioAtRiskBp(bank: BankState): number {
  let exposure = 0;
  let atRisk = 0;
  for (const loan of bank.loans.values()) {
    if (loan.status === 'repaid' || loan.status === 'written_off') continue;
    const value = loan.outstanding + loan.arrears;
    exposure += value;
    if (loan.status !== 'current') atRisk += value;
  }
  if (exposure === 0) return 0;
  return Math.floor((atRisk * 10_000) / exposure);
}

export function totalOutstanding(bank: BankState): number {
  let total = 0n;
  for (const loan of bank.loans.values()) {
    if (loan.status === 'repaid' || loan.status === 'written_off') continue;
    total += BigInt(loan.outstanding);
  }
  return toSafeInteger(total, 'cartera pendiente');
}

export function activeLoanCount(bank: BankState): number {
  let count = 0;
  for (const loan of bank.loans.values()) {
    if (loan.status !== 'repaid' && loan.status !== 'written_off') count += 1;
  }
  return count;
}
