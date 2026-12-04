/** Exportación CSV de la serie diaria, sin locale ni separadores ambiguos. */

import type { DailySnapshot } from '../metrics/types.ts';

const COLUMNS: readonly (keyof DailySnapshot)[] = [
  'day',
  'dateHavana',
  'cpi',
  'inflationBpYear',
  'foodPrice',
  'goodsPrice',
  'materialsPrice',
  'servicesPrice',
  'transportFare',
  'm1',
  'm2',
  'issuedNet',
  'householdCash',
  'householdSavings',
  'firmCash',
  'treasuryCash',
  'bankReserves',
  'bankLoanFund',
  'bankDeposits',
  'bankLiquidityBp',
  'bankLoans',
  'bankNplBp',
  'bankWriteOffs',
  'treasuryRevenue',
  'treasurySpending',
  'taxRevenue',
  'publicWagesPaid',
  'procurementSpent',
  'remittancePaid',
  'remittanceBudgetRemaining',
  'bodegaDelivered',
  'bodegaStock',
  'unemploymentBp',
  'laborForce',
  'employedPrivate',
  'employedPublic',
  'medianIncome',
  'meanIncome',
  'gini',
  'foodMissedUnits',
  'firmActive',
  'firmBankrupt',
  'firmProfit',
  'firmHhi',
  'priceCv',
  'minCoverageDays',
  'minEnergyCoverageBp',
  'nemHeld',
  'cuprConverted',
  'cuprSpent',
  'sourcesCup',
  'sinksCup',
  'velocityBp',
  'exchangeRejections',
  'cupRLeakBlocked',
  'duplicateClaimsBlocked',
  'reconciles',
];

export function seriesToCsv(series: readonly DailySnapshot[]): string {
  const header = COLUMNS.join(',');
  const rows = series.map((snapshot) =>
    COLUMNS.map((column) => {
      const value = snapshot[column];
      if (value === null) return '';
      if (typeof value === 'string') return `"${value.replace(/"/g, '""')}"`;
      if (typeof value === 'boolean') return value ? 'true' : 'false';
      return String(value);
    }).join(','),
  );
  return `${header}\n${rows.join('\n')}\n`;
}

export function summaryToCsvRow(summary: Record<string, unknown>): string {
  const keys = Object.keys(summary);
  const values = keys.map((key) => {
    const value = summary[key];
    if (value === null || value === undefined) return '';
    if (typeof value === 'object') return `"${JSON.stringify(value).replace(/"/g, '""')}"`;
    return String(value);
  });
  return `${keys.join(',')}\n${values.join(',')}\n`;
}
