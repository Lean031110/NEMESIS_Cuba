/**
 * Revolico: mercado informal P2P con stock reservado, escrow contable,
 * comisión y banda anti-manipulación (doc 25 §7; doc 56 §8.1).
 *
 * El vendedor fija su precio dentro de una banda alrededor del precio de
 * referencia por producto. La banda impide el fraude de precios entre cuentas
 * propias (vender a 1 CUP para mover valor) y el acaparamiento especulativo
 * de tarifas absurdas; no elimina la oferta y la demanda.
 */

import { EconomyError } from './errors.js';
import { mulBp } from './money.js';
import type { RevolicoRules } from './ruleSet.js';

export interface ListingDraft {
  readonly productId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly sellerId: string;
}

export interface ListingPlan {
  readonly productId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly grossMinor: number;
  readonly referencePriceMinor: number;
}

export function referencePriceFor(productId: string, rules: RevolicoRules): number {
  const reference = rules.referencePriceMinor[productId];
  if (reference === undefined || !Number.isSafeInteger(reference) || reference <= 0) {
    throw new EconomyError('invalid_price', `sin precio de referencia para ${productId}`);
  }
  return reference;
}

export function planListing(draft: ListingDraft, rules: RevolicoRules): ListingPlan {
  if (!Number.isSafeInteger(draft.units) || draft.units < 1) {
    throw new EconomyError('invalid_units', 'las unidades deben ser enteras >= 1');
  }
  if (!Number.isSafeInteger(draft.unitPriceMinor) || draft.unitPriceMinor <= 0) {
    throw new EconomyError('invalid_price', 'precio inválido');
  }
  const reference = referencePriceFor(draft.productId, rules);
  const min = mulBp(reference, rules.minPriceRatioBp, 'ceil');
  const max = mulBp(reference, rules.maxPriceRatioBp, 'floor');
  if (draft.unitPriceMinor < min || draft.unitPriceMinor > max) {
    throw new EconomyError(
      'listing_price_out_of_band',
      `precio ${draft.unitPriceMinor} fuera de banda [${min}, ${max}]`,
    );
  }
  return {
    productId: draft.productId,
    units: draft.units,
    unitPriceMinor: draft.unitPriceMinor,
    grossMinor: draft.unitPriceMinor * draft.units,
    referencePriceMinor: reference,
  };
}

export interface PurchasePlan {
  readonly grossMinor: number;
  readonly commissionMinor: number;
  readonly sellerNetMinor: number;
}

/** Compra: el comprador paga el bruto; el vendedor recibe bruto menos comisión. */
export function planPurchase(
  unitPriceMinor: number,
  units: number,
  rules: RevolicoRules,
): PurchasePlan {
  if (!Number.isSafeInteger(units) || units < 1) {
    throw new EconomyError('invalid_units', 'las unidades deben ser enteras >= 1');
  }
  const gross = unitPriceMinor * units;
  const commission = mulBp(gross, rules.commissionBp, 'floor');
  return { grossMinor: gross, commissionMinor: commission, sellerNetMinor: gross - commission };
}
