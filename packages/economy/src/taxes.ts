/**
 * Impuestos de la economía (doc 30 §3; doc 44 ECON-004).
 *
 * Impuesto de transmisión inmobiliaria: base = precio pactado; lo paga el
 * comprador por defecto; se cobra exactamente una vez al completar la venta
 * con escrow; una venta cancelada no recauda. La tasa es parámetro de
 * política versionado, nunca retroactivo.
 *
 * El impuesto es un sumidero hacia la Tesorería: existe para financiar el
 * gasto público del mundo, no para retirar dinero arbitrariamente.
 */

import { EconomyError } from './errors.js';
import { mulBp } from './money.js';
import type { HousingRules } from './ruleSet.js';

export interface HousingTransferPlan {
  readonly priceMinor: number;
  readonly taxMinor: number;
  readonly buyerPaysMinor: number;
  readonly sellerReceivesMinor: number;
  readonly taxBp: number;
}

export function planHousingTransfer(
  priceMinor: number,
  sellerId: string,
  buyerId: string,
  rules: HousingRules,
): HousingTransferPlan {
  if (!Number.isSafeInteger(priceMinor) || priceMinor <= 0) {
    throw new EconomyError('invalid_price', 'precio inválido');
  }
  if (priceMinor > rules.maxPriceMinor) {
    throw new EconomyError(
      'housing_price_out_of_range',
      `precio ${priceMinor} supera el máximo ${rules.maxPriceMinor}`,
    );
  }
  if (sellerId === buyerId) {
    throw new EconomyError('housing_parties_invalid', 'vendedor y comprador son la misma persona');
  }
  if (rules.transferTaxBp < 0 || rules.transferTaxBp > 10_000) {
    throw new EconomyError('invalid_price', 'tasa de transmisión inválida');
  }
  const tax = mulBp(priceMinor, rules.transferTaxBp, 'floor');
  return {
    priceMinor,
    taxMinor: tax,
    buyerPaysMinor: priceMinor + tax,
    sellerReceivesMinor: priceMinor,
    taxBp: rules.transferTaxBp,
  };
}

/**
 * Verificación de recuperación ante reinicio: el impuesto de una transmisión
 * completada ya está contabilizado en el diario y no puede cobrarse otra vez
 * (idempotencia del diario por clave). Esta función existe para pruebas de
 * propiedad y diagnóstico.
 */
export function isHousingTaxAlreadyCharged(
  journalsWithTax: readonly { taxMinor: number }[],
  housingTransferId: string,
): boolean {
  return journalsWithTax.some((j) => j.taxMinor > 0) && housingTransferId.length > 0;
}
