/**
 * Catálogo de cuentas y dotación inicial.
 *
 * Modelo de fondos: cada cuenta es un saldo con signo y toda transferencia suma
 * cero en su moneda. Las cuentas de emisión son las únicas que pueden quedar
 * negativas; su saldo negativo es exactamente el dinero creado neto. Ninguna
 * ruta edita un saldo sin asiento.
 */

import { Ledger, type Account, type HolderType } from '../core/ledger.ts';
import type { Currency } from '../core/money.ts';
import { REGIONS } from '../domain/geography.ts';
import type { LabConfig } from '../config.ts';

export const SYSTEM_ACCOUNTS = {
  cupIssued: 'sys:cup:issued',
  nemIssued: 'sys:nem:issued',
  cuprIssued: 'sys:cupr:issued',
  cuprSink: 'sys:cupr:sink',
  remittanceBudget: 'sys:remittance:budget',
  cosmeticProceeds: 'sys:cosmetic:proceeds',
  treasury: 'gov:cup:main',
  treasuryBodega: 'gov:cup:bodega',
  bankReserves: 'bank:cup:reserves',
  bankDepositLiability: 'bank:cup:deposits',
  bankLoanFund: 'bank:cup:loanfund',
  bankIncome: 'bank:cup:income',
  bankLoans: 'bank:cup:loans',
  bcnSettlement: 'bcn:cup:settlement',
} as const;

export type HouseholdTier = 'free' | 'premium';

export function poolAccountId(
  regionId: string,
  tier: HouseholdTier,
  currency: 'cup' | 'savings' | 'nem' | 'cupr',
): string {
  return `hh:${regionId}:${tier}:${currency}`;
}

export function firmAccountId(firmId: string): string {
  return `firm:${firmId}:cup`;
}

function account(
  id: string,
  currency: Currency,
  kind: Account['kind'],
  holder: HolderType,
  label: string,
  allowNegative = false,
  tags: readonly string[] = [],
): Account {
  return { id, currency, kind, holder, label, allowNegative, tags };
}

export interface AccountChart {
  readonly ledger: Ledger;
}

export function buildChart(config: LabConfig, firmIds: readonly string[]): AccountChart {
  void config;
  const accounts: Account[] = [
    account(SYSTEM_ACCOUNTS.cupIssued, 'CUP', 'issuance', 'system', 'Emisión neta de CUP', true, [
      'issuance',
    ]),
    account(
      SYSTEM_ACCOUNTS.nemIssued,
      'NEM',
      'issuance',
      'system',
      'Emisión de NEM (sintética)',
      true,
      ['issuance'],
    ),
    account(SYSTEM_ACCOUNTS.cuprIssued, 'CUPR', 'issuance', 'system', 'Emisión de CUP-R', true, [
      'issuance',
    ]),
    account(
      SYSTEM_ACCOUNTS.cuprSink,
      'CUPR',
      'external',
      'external',
      'Sumidero CUP-R (cosméticos)',
      true,
      ['sink'],
    ),
    account(
      SYSTEM_ACCOUNTS.remittanceBudget,
      'CUP',
      'external',
      'external',
      'Presupuesto externo de remesas',
      false,
      ['budget'],
    ),
    account(
      SYSTEM_ACCOUNTS.cosmeticProceeds,
      'CUP',
      'external',
      'external',
      'Ingresos cosméticos internos',
      true,
      ['sink'],
    ),
    account(SYSTEM_ACCOUNTS.treasury, 'CUP', 'wallet', 'treasury', 'Tesorería del Estado'),
    account(SYSTEM_ACCOUNTS.treasuryBodega, 'CUP', 'wallet', 'treasury', 'Fondo de bodega'),
    account(SYSTEM_ACCOUNTS.bankReserves, 'CUP', 'institution', 'bank', 'Reservas de Némesis Bank'),
    account(
      SYSTEM_ACCOUNTS.bankDepositLiability,
      'CUP',
      'payable',
      'bank',
      'Depósitos de hogares (pasivo)',
      true,
    ),
    account(SYSTEM_ACCOUNTS.bankLoanFund, 'CUP', 'institution', 'bank', 'Fondo de préstamos'),
    account(SYSTEM_ACCOUNTS.bankIncome, 'CUP', 'institution', 'bank', 'Ingresos del banco', true),
    account(SYSTEM_ACCOUNTS.bankLoans, 'CUP', 'receivable', 'bank', 'Cartera de préstamos', true),
    account(
      SYSTEM_ACCOUNTS.bcnSettlement,
      'CUP',
      'institution',
      'central-bank',
      'Liquidación del BCN',
      true,
    ),
  ];

  for (const region of REGIONS) {
    for (const tier of ['free', 'premium'] as const) {
      for (const currency of ['cup', 'savings', 'cupr', 'nem'] as const) {
        const id = poolAccountId(region.id, tier, currency);
        const currencyCode: Currency =
          currency === 'cup' || currency === 'savings'
            ? 'CUP'
            : currency === 'nem'
              ? 'NEM'
              : 'CUPR';
        const kind: Account['kind'] = currency === 'savings' ? 'savings' : 'wallet';
        accounts.push(
          account(
            id,
            currencyCode,
            kind,
            'household',
            `Hogares ${tier} ${region.name} ${currency}`,
            false,
            ['household', tier],
          ),
        );
      }
    }
  }
  for (const firmId of firmIds) {
    accounts.push(account(firmAccountId(firmId), 'CUP', 'wallet', 'firm', `Empresa ${firmId}`));
  }
  return { ledger: new Ledger(accounts) };
}

export interface RegionEndowment {
  readonly regionId: string;
  readonly freeHouseholds: number;
  readonly premiumHouseholds: number;
}

export interface EndowmentInput {
  readonly regions: readonly RegionEndowment[];
  readonly cashPerHousehold: number;
  readonly nemPerPremiumHousehold: number;
  readonly treasuryCash: number;
  readonly bankReserves: number;
  readonly bankLoanFund: number;
  readonly remittanceBudget: number;
  readonly firmCapital: ReadonlyMap<string, number>;
}

/** Dota el mundo desde cuentas de emisión o presupuesto externo, nunca "porque toca". */
export function endowWorld(chart: AccountChart, input: EndowmentInput): void {
  const { ledger } = chart;
  for (const region of input.regions) {
    const freeCash = region.freeHouseholds * input.cashPerHousehold;
    const premiumCash = region.premiumHouseholds * input.cashPerHousehold;
    if (freeCash > 0) {
      ledger.post({
        id: `endow-cash-free-${region.regionId}`,
        atMinute: 0,
        currency: 'CUP',
        reason: 'endowment:household_cash',
        lines: [
          { account: SYSTEM_ACCOUNTS.cupIssued, amount: -freeCash },
          { account: poolAccountId(region.regionId, 'free', 'cup'), amount: freeCash },
        ],
        meta: { tier: 'free' },
      });
    }
    if (premiumCash > 0) {
      ledger.post({
        id: `endow-cash-premium-${region.regionId}`,
        atMinute: 0,
        currency: 'CUP',
        reason: 'endowment:household_cash',
        lines: [
          { account: SYSTEM_ACCOUNTS.cupIssued, amount: -premiumCash },
          { account: poolAccountId(region.regionId, 'premium', 'cup'), amount: premiumCash },
        ],
        meta: { tier: 'premium' },
      });
    }
    const nem = region.premiumHouseholds * input.nemPerPremiumHousehold;
    if (nem > 0) {
      ledger.post({
        id: `endow-nem-${region.regionId}`,
        atMinute: 0,
        currency: 'NEM',
        reason: 'endowment:nem',
        lines: [
          { account: SYSTEM_ACCOUNTS.nemIssued, amount: -nem },
          { account: poolAccountId(region.regionId, 'premium', 'nem'), amount: nem },
        ],
      });
    }
  }

  const postEndowment = (id: string, accountId: string, amount: number, reason: string): void => {
    if (amount <= 0) return;
    ledger.post({
      id,
      atMinute: 0,
      currency: 'CUP',
      reason,
      lines: [
        { account: SYSTEM_ACCOUNTS.cupIssued, amount: -amount },
        { account: accountId, amount },
      ],
    });
  };

  postEndowment(
    'endow-treasury',
    SYSTEM_ACCOUNTS.treasury,
    input.treasuryCash,
    'endowment:treasury',
  );
  postEndowment(
    'endow-bank-reserves',
    SYSTEM_ACCOUNTS.bankReserves,
    input.bankReserves,
    'endowment:bank_reserves',
  );
  postEndowment(
    'endow-bank-loanfund',
    SYSTEM_ACCOUNTS.bankLoanFund,
    input.bankLoanFund,
    'endowment:bank_loan_fund',
  );
  postEndowment(
    'endow-remittance-budget',
    SYSTEM_ACCOUNTS.remittanceBudget,
    input.remittanceBudget,
    'endowment:remittance_budget',
  );

  let firmTotal = 0;
  for (const [firmId, amount] of input.firmCapital) {
    if (amount <= 0) continue;
    firmTotal += amount;
    ledger.post({
      id: `endow-firm-${firmId}`,
      atMinute: 0,
      currency: 'CUP',
      reason: 'endowment:firm_capital',
      lines: [
        { account: SYSTEM_ACCOUNTS.cupIssued, amount: -amount },
        { account: firmAccountId(firmId), amount },
      ],
    });
  }
  void firmTotal;
}

/** Cuenta el reparto real de hogares por región y nivel para cuadrar la dotación. */
export function countRegionEndowments(
  regionIndex: readonly number[],
  premium: readonly number[],
): RegionEndowment[] {
  const counts = new Map<string, { free: number; premium: number }>();
  for (const region of REGIONS) counts.set(region.id, { free: 0, premium: 0 });
  for (let i = 0; i < regionIndex.length; i += 1) {
    const region = REGIONS[regionIndex[i] ?? 0];
    if (!region) continue;
    const entry = counts.get(region.id);
    if (!entry) continue;
    if (premium[i] === 1) entry.premium += 1;
    else entry.free += 1;
  }
  return [...counts.entries()].map(([regionId, entry]) => ({
    regionId,
    freeHouseholds: entry.free,
    premiumHouseholds: entry.premium,
  }));
}
