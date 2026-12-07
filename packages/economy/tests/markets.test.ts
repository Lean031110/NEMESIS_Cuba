import { describe, expect, it } from 'vitest';
import {
  EconomyError,
  ECONOMY_RULE_SET_V0,
  planHousingTransfer,
  planListing,
  planPurchase,
  planRestock,
  planStatePurchase,
  referencePriceFor,
  transferWithinLimits,
} from '../src/index.js';

describe('mercado estatal', () => {
  const product = {
    productId: 'arroz',
    priceMinor: 4_800,
    stockUnits: 100,
    maxPerBuyer: 4,
    active: true,
  };

  it('calcula compra con impuesto sobre el bruto', () => {
    const plan = planStatePurchase(product, 3, ECONOMY_RULE_SET_V0.stateMarket);
    expect(plan.grossMinor).toBe(14_400);
    expect(plan.taxMinor).toBe(720);
    expect(plan.totalMinor).toBe(15_120);
  });

  it('rechaza comprar más que el stock, el máximo por comprador o producto inactivo', () => {
    expect(() => planStatePurchase(product, 101, ECONOMY_RULE_SET_V0.stateMarket)).toThrowError(
      EconomyError,
    );
    expect(() => planStatePurchase(product, 5, ECONOMY_RULE_SET_V0.stateMarket)).toThrowError(
      EconomyError,
    );
    expect(() =>
      planStatePurchase({ ...product, active: false }, 1, ECONOMY_RULE_SET_V0.stateMarket),
    ).toThrowError(EconomyError);
  });

  it('la reposición nunca supera el stock de referencia', () => {
    expect(planRestock({ stockUnits: 40, restockUnits: 60 }, 100)).toEqual({
      restockUnits: 60,
      costMinor: 60,
    });
    expect(planRestock({ stockUnits: 90, restockUnits: 60 }, 100)).toEqual({
      restockUnits: 10,
      costMinor: 10,
    });
    expect(planRestock({ stockUnits: 100, restockUnits: 60 }, 100)).toEqual({
      restockUnits: 0,
      costMinor: 0,
    });
  });
});

describe('Revolico', () => {
  const rules = ECONOMY_RULE_SET_V0.revolico;

  it('acepta un precio dentro de la banda de referencia', () => {
    const plan = planListing(
      { productId: 'arroz', units: 10, unitPriceMinor: 6_000, sellerId: 's1' },
      rules,
    );
    expect(plan.grossMinor).toBe(60_000);
    expect(plan.referencePriceMinor).toBe(5_500);
  });

  it('rechaza precios fuera de banda (fraude entre cuentas o especulación extrema)', () => {
    expect(() =>
      planListing({ productId: 'arroz', units: 1, unitPriceMinor: 10, sellerId: 's1' }, rules),
    ).toThrowError(EconomyError);
    expect(() =>
      planListing(
        { productId: 'arroz', units: 1, unitPriceMinor: 10_000_000, sellerId: 's1' },
        rules,
      ),
    ).toThrowError(EconomyError);
    expect(() => referencePriceFor('no-existe', rules)).toThrowError(EconomyError);
  });

  it('la comisión se descuenta del vendedor, no se la queda el comprador', () => {
    const plan = planPurchase(5_000, 4, rules);
    expect(plan.grossMinor).toBe(20_000);
    expect(plan.commissionMinor).toBe(600);
    expect(plan.sellerNetMinor).toBe(19_400);
  });
});

describe('impuestos y transferencias', () => {
  it('impuesto de transmisión inmobiliaria: base, comprador y exactamente una vez', () => {
    const plan = planHousingTransfer(1_000_000, 'seller', 'buyer', ECONOMY_RULE_SET_V0.housing);
    expect(plan.taxMinor).toBe(40_000);
    expect(plan.buyerPaysMinor).toBe(1_040_000);
    expect(plan.sellerReceivesMinor).toBe(1_000_000);
  });

  it('rechaza precio cero, sobre el máximo o auto-compra', () => {
    expect(() => planHousingTransfer(0, 'a', 'b', ECONOMY_RULE_SET_V0.housing)).toThrowError(
      EconomyError,
    );
    expect(() =>
      planHousingTransfer(3_000_000_000, 'a', 'b', ECONOMY_RULE_SET_V0.housing),
    ).toThrowError(EconomyError);
    expect(() => planHousingTransfer(500, 'a', 'a', ECONOMY_RULE_SET_V0.housing)).toThrowError(
      EconomyError,
    );
  });

  it('las transferencias P2P tienen rango permitido (SOCIAL-001)', () => {
    const rules = ECONOMY_RULE_SET_V0.transfer;
    expect(transferWithinLimits(100, rules)).toBe(true);
    expect(transferWithinLimits(5_000_000, rules)).toBe(true);
    expect(transferWithinLimits(99, rules)).toBe(false);
    expect(transferWithinLimits(5_000_001, rules)).toBe(false);
  });
});
