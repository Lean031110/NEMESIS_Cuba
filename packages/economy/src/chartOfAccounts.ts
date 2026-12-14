/**
 * Plan de cuentas y arranque institucional (doc 56 §10; plan B.3 del
 * PHASE2_IDENTITY_AND_LEDGER_PLAN).
 *
 * Instituciones (hoy, ámbito nacional):
 *   - BCN (banco central): libros NEM y CUP de liquidación; cuentas de emisión.
 *   - NEMESIS_BANK (banco comercial): libro CUP con las carteras de personajes.
 *   - TREASURY (Tesorería): libro CUP-R (emisor) y su caja fiscal.
 *
 * El modelo ya separa institución/libro/territorio para que la segregación
 * provincial (PR #8) sea un cambio de datos, no de esquema.
 */

import type { CurrencyCode } from '@nemesis/domain';

export const INSTITUTIONS = [
  { code: 'BCN', institutionType: 'central_bank', displayName: 'Banco Central Némesis' },
  { code: 'NEMESIS_BANK', institutionType: 'commercial_bank', displayName: 'Némesis Bank' },
  { code: 'TREASURY', institutionType: 'national_treasury', displayName: 'Tesorería Nacional' },
] as const;

export type InstitutionCode = (typeof INSTITUTIONS)[number]['code'];

export const BOOKS = [
  { bookCode: 'BCN_NEM', institutionCode: 'BCN', currency: 'NEM' },
  { bookCode: 'BCN_CUP_CLEARING', institutionCode: 'BCN', currency: 'CUP' },
  { bookCode: 'BANK_CUP', institutionCode: 'NEMESIS_BANK', currency: 'CUP' },
  { bookCode: 'TREASURY_CUPR', institutionCode: 'TREASURY', currency: 'CUP-R' },
  { bookCode: 'TREASURY_CUP', institutionCode: 'TREASURY', currency: 'CUP' },
] as const;

export type BookCode = (typeof BOOKS)[number]['bookCode'];

/** Cuentas de sistema por libro. `issuance` admite saldo negativo. */
export interface SystemAccountDef {
  readonly bookCode: BookCode;
  readonly code: string;
  readonly kind: 'issuance' | 'institution' | 'clearing' | 'escrow' | 'system' | 'external';
  readonly ownerKind: 'system' | 'central_bank' | 'treasury' | 'market';
  readonly ownerId: string;
  readonly allowNegative: boolean;
}

export const SYSTEM_ACCOUNTS: readonly SystemAccountDef[] = [
  // Emisión: contrapartida de la masa monetaria. Suma de saldos del mundo = 0.
  {
    bookCode: 'BCN_CUP_CLEARING',
    code: 'SYSTEM_CUP_ISSUER',
    kind: 'issuance',
    ownerKind: 'central_bank',
    ownerId: 'BCN',
    allowNegative: true,
  },
  {
    bookCode: 'BCN_NEM',
    code: 'SYSTEM_NEM_ISSUER',
    kind: 'issuance',
    ownerKind: 'central_bank',
    ownerId: 'BCN',
    allowNegative: true,
  },
  {
    bookCode: 'TREASURY_CUPR',
    code: 'SYSTEM_CUPR_ISSUER',
    kind: 'issuance',
    ownerKind: 'treasury',
    ownerId: 'TREASURY',
    allowNegative: true,
  },
  // Tesorería: caja fiscal que paga nómina, compras y subsidios.
  {
    bookCode: 'TREASURY_CUP',
    code: 'TREASURY_MAIN',
    kind: 'institution',
    ownerKind: 'treasury',
    ownerId: 'TREASURY',
    allowNegative: false,
  },
  {
    bookCode: 'TREASURY_CUP',
    code: 'TREASURY_TAXES_INCOME',
    kind: 'institution',
    ownerKind: 'treasury',
    ownerId: 'TREASURY',
    allowNegative: false,
  },
  // Mercado estatal: caja y existencias del canal administrado.
  {
    bookCode: 'BANK_CUP',
    code: 'STATE_MARKET_MAIN',
    kind: 'institution',
    ownerKind: 'market',
    ownerId: 'STATE_MARKET',
    allowNegative: false,
  },
  // Sector exterior: contrapartida de importaciones y exportaciones. El CUP
  // que paga el Estado por compras externas sale de circulación aquí; es un
  // sumidero real frente a las becas y recompensas (faucets).
  {
    bookCode: 'BCN_CUP_CLEARING',
    code: 'EXTERNAL_SECTOR',
    kind: 'external',
    ownerKind: 'system',
    ownerId: 'EXTERNAL',
    allowNegative: true,
  },
  // Escrow de comercio entre empresas: el comprador deposita el importe y el
  // vendedor lo cobra al entregar. Nunca se edita a mano.
  {
    bookCode: 'BANK_CUP',
    code: 'TRADE_ESCROW',
    kind: 'escrow',
    ownerKind: 'market',
    ownerId: 'TRADE_ESCROW',
    allowNegative: false,
  },
];

/** Códigos de cuenta de personaje por divisa (cartera en Némesis Bank). */
export function characterAccountCode(currency: CurrencyCode): string {
  switch (currency) {
    case 'CUP':
      return 'WALLET_CUP';
    case 'NEM':
      return 'WALLET_NEM';
    case 'CUP-R':
      return 'WALLET_CUPR';
  }
}

export function walletBookFor(currency: CurrencyCode): BookCode {
  switch (currency) {
    case 'CUP':
      return 'BANK_CUP';
    case 'NEM':
      return 'BCN_NEM';
    case 'CUP-R':
      return 'TREASURY_CUPR';
  }
}
