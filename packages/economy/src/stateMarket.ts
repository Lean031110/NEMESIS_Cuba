/**
 * Mercado estatal: precios administrados, existencias reales y compra con
 * impuesto (doc 25 §7; doc 56 §8.1).
 *
 * El mercado no crea mercancía: cada unidad vendida descuenta existencias y
 * cada reposición tiene presupuesto de la Tesorería. El precio no se
 * recalcula por operación: es política versionada.
 */

import { EconomyError } from './errors.js';
import { mulBp } from './money.js';
import type { StateMarketRules } from './ruleSet.js';

export interface StateProductView {
  readonly productId: string;
  readonly priceMinor: number;
  readonly stockUnits: number;
  readonly maxPerBuyer: number;
  readonly active: boolean;
}

export interface StatePurchasePlan {
  readonly productId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly grossMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
}

function assertUnits(units: number): void {
  if (!Number.isSafeInteger(units) || units < 1) {
    throw new EconomyError('invalid_units', 'las unidades deben ser enteras >= 1');
  }
}

export function planStatePurchase(
  product: StateProductView,
  units: number,
  rules: StateMarketRules,
): StatePurchasePlan {
  assertUnits(units);
  if (!product.active) {
    throw new EconomyError('product_inactive', `producto ${product.productId} inactivo`);
  }
  if (units > product.stockUnits) {
    throw new EconomyError('stock_exceeded', `stock ${product.stockUnits} < ${units} unidades`);
  }
  if (units > product.maxPerBuyer) {
    throw new EconomyError('buyer_limit_exceeded', `máximo por comprador ${product.maxPerBuyer}`);
  }
  const gross = product.priceMinor * units;
  const tax = mulBp(gross, rules.salesTaxBp, 'floor');
  return {
    productId: product.productId,
    units,
    unitPriceMinor: product.priceMinor,
    grossMinor: gross,
    taxMinor: tax,
    totalMinor: gross + tax,
  };
}

/**
 * Reposición administrada: devuelve las unidades a reponer y su coste para la
 * Tesorería. Nunca rellena más que `restockUnits` ni más allá del stock
 * inicial de referencia (el mercado estatal no es un grifo infinito).
 */
export function planRestock(
  product: { stockUnits: number; restockUnits: number },
  referenceStockUnits: number,
): { restockUnits: number; costMinor: number } {
  if (product.restockUnits <= 0) {
    return { restockUnits: 0, costMinor: 0 };
  }
  const headroom = Math.max(0, referenceStockUnits - product.stockUnits);
  const units = Math.min(product.restockUnits, headroom);
  return { restockUnits: units, costMinor: units };
}
