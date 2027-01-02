import { describe, expect, it } from 'vitest';
import {
  MERCHANT_MARKDOWN_POLICY_V1,
  MERCHANT_POLICY_V1,
  decideMerchantSale,
  forecastDailyDemand,
  planMerchantMarkdowns,
  planMerchantRestock,
  type MerchantStockLine,
} from '../src/merchant.js';

function line(overrides: Partial<MerchantStockLine> = {}): MerchantStockLine {
  return {
    goodId: 'pan',
    units: 4,
    capacityUnits: 100,
    unitCostMinor: 800,
    recentDailySales: [10, 10, 12],
    ...overrides,
  };
}

describe('reposición del comerciante', () => {
  it('calcula demanda con media móvil ponderada', () => {
    expect(forecastDailyDemand([10, 10, 20])).toBe(15);
    expect(forecastDailyDemand([])).toBe(0);
    expect(forecastDailyDemand([0, 0, 0])).toBe(0);
  });

  it('ordena la reposición por urgencia y no supera el presupuesto', () => {
    const plan = planMerchantRestock({
      merchantId: 'bodega',
      cashMinor: 20_000,
      lines: [
        line({ goodId: 'pan', units: 2, recentDailySales: [20, 20, 20], unitCostMinor: 800 }),
        line({ goodId: 'arroz', units: 40, recentDailySales: [2, 2, 2], unitCostMinor: 3_000 }),
      ],
    });
    expect(plan.lines[0]?.goodId).toBe('pan');
    expect(plan.plannedCostMinor).toBeLessThanOrEqual(20_000 - MERCHANT_POLICY_V1.cashReserveMinor);
    expect(plan.cashLeftMinor).toBeGreaterThanOrEqual(MERCHANT_POLICY_V1.cashReserveMinor);
  });

  it('no inventa demanda si no hay historial ni base observada', () => {
    const plan = planMerchantRestock({
      merchantId: 'bodega',
      cashMinor: 50_000,
      lines: [line({ goodId: 'leche', recentDailySales: [], baselineDailyUnits: undefined })],
    });
    expect(plan.lines[0]?.unitsOrdered).toBe(0);
    expect(plan.lines[0]?.reason).toBe('sin_demanda_observada');
  });

  it('usa una base observada explícita cuando existe', () => {
    const plan = planMerchantRestock({
      merchantId: 'bodega',
      cashMinor: 50_000,
      lines: [line({ goodId: 'leche', recentDailySales: [], baselineDailyUnits: 4 })],
    });
    expect(plan.lines[0]?.unitsOrdered).toBeGreaterThan(0);
    expect(plan.lines[0]?.reason).toBe('sin_demanda_observada');
  });

  it('no repone productos caducados ni capacidad llena', () => {
    const plan = planMerchantRestock({
      merchantId: 'bodega',
      cashMinor: 50_000,
      lines: [
        line({ goodId: 'yogur', daysRemaining: 0 }),
        line({ goodId: 'pan', units: 100, capacityUnits: 100 }),
      ],
    });
    expect(plan.lines.find((item) => item.goodId === 'yogur')?.reason).toBe('caducado');
    expect(plan.lines.find((item) => item.goodId === 'pan')?.reason).toBe('lleno');
  });

  it('respeta topes por producto y totales', () => {
    const plan = planMerchantRestock({
      merchantId: 'bodega',
      cashMinor: 10_000_000,
      lines: Array.from({ length: 10 }, (_, index) =>
        line({ goodId: `bien-${index}`, units: 0, recentDailySales: [100, 100, 100] }),
      ),
    });
    const total = plan.lines.reduce((sum, item) => sum + item.unitsOrdered, 0);
    expect(total).toBeLessThanOrEqual(MERCHANT_POLICY_V1.maxOrderUnitsTotal);
    for (const item of plan.lines) {
      expect(item.unitsOrdered).toBeLessThanOrEqual(MERCHANT_POLICY_V1.maxOrderUnitsPerGood);
    }
  });

  it('rechaza entradas inválidas', () => {
    expect(() => planMerchantRestock({ merchantId: 'b', cashMinor: -1, lines: [] })).toThrow();
    expect(() =>
      planMerchantRestock({
        merchantId: 'b',
        cashMinor: 100,
        lines: [line({ units: 1.5 })],
      }),
    ).toThrow();
  });
});

describe('rebajas de perecederos', () => {
  it('aplica descuento por vida útil sin bajar del coste', () => {
    const result = planMerchantMarkdowns({
      lines: [
        { goodId: 'pan', priceMinor: 2_000, unitCostMinor: 800, daysRemaining: 1 },
        { goodId: 'arroz', priceMinor: 4_800, unitCostMinor: 3_000 },
      ],
    });
    expect(result[0]?.discountBp).toBe(5_000);
    expect(result[0]?.priceMinor).toBe(1_000);
    expect(result[1]?.reason).toBe('sin_rebaja');
  });

  it('respeta el suelo de coste aunque el descuento sea mayor', () => {
    const result = planMerchantMarkdowns({
      lines: [{ goodId: 'leche', priceMinor: 1_000, unitCostMinor: 900, daysRemaining: 1 }],
      policy: { ...MERCHANT_MARKDOWN_POLICY_V1, maxDiscountBp: 9_000 },
    });
    expect(result[0]?.priceMinor).toBeGreaterThanOrEqual(900);
  });
});

describe('decisión de venta', () => {
  it('acepta una venta válida y calcula el total', () => {
    const decision = decideMerchantSale({
      requestedUnits: 3,
      stockUnits: 10,
      priceMinor: 1_200,
      minPriceMinor: 800,
      buyerMoneyMinor: 10_000,
    });
    expect(decision).toEqual({ acceptedUnits: 3, totalMinor: 3_600, reason: 'aceptada' });
  });

  it('rechaza por precio, existencias o saldo', () => {
    expect(
      decideMerchantSale({
        requestedUnits: 1,
        stockUnits: 5,
        priceMinor: 500,
        minPriceMinor: 800,
        buyerMoneyMinor: 10_000,
      }).reason,
    ).toBe('precio_bajo_minimo');
    expect(
      decideMerchantSale({
        requestedUnits: 1,
        stockUnits: 0,
        priceMinor: 1_000,
        minPriceMinor: 800,
        buyerMoneyMinor: 10_000,
      }).reason,
    ).toBe('sin_existencias');
    expect(
      decideMerchantSale({
        requestedUnits: 1,
        stockUnits: 5,
        priceMinor: 1_000,
        minPriceMinor: 800,
        buyerMoneyMinor: 0,
      }).reason,
    ).toBe('comprador_sin_saldo');
  });

  it('limita la venta al saldo y al cupo diario', () => {
    const byMoney = decideMerchantSale({
      requestedUnits: 10,
      stockUnits: 10,
      priceMinor: 1_000,
      minPriceMinor: 800,
      buyerMoneyMinor: 2_500,
    });
    expect(byMoney.acceptedUnits).toBe(2);
    expect(byMoney.totalMinor).toBe(2_000);

    const byLimit = decideMerchantSale({
      requestedUnits: 10,
      stockUnits: 10,
      priceMinor: 1_000,
      minPriceMinor: 800,
      buyerMoneyMinor: 100_000,
      soldTodayUnits: 9,
      dailyLimitUnits: 10,
    });
    expect(byLimit.acceptedUnits).toBe(1);

    const blocked = decideMerchantSale({
      requestedUnits: 1,
      stockUnits: 10,
      priceMinor: 1_000,
      minPriceMinor: 800,
      buyerMoneyMinor: 100_000,
      soldTodayUnits: 10,
      dailyLimitUnits: 10,
    });
    expect(blocked.reason).toBe('limite_diario');
  });
});
