import { describe, expect, it } from 'vitest';
import {
  NPC_PRICE_POLICY_V1,
  chooseSupply,
  planNpcWage,
  planPurchaseIntake,
  quoteNpcPrice,
} from '../src/index.js';

describe('economic-intelligence — precios y decisiones deterministas', () => {
  it('sube el precio con escasez y demanda, con banda máxima', () => {
    const quote = quoteNpcPrice({
      productId: 'pan',
      anchorPriceMinor: 1_000,
      stockUnits: 2,
      demandUnits: 20,
      supplyUnits: 5,
      competitorPriceMinor: 1_100,
    });
    expect(quote.reason).toBe('escasez');
    expect(quote.scarcityBp).toBe(6_667);
    expect(quote.elasticityBp).toBe(6_000);
    expect(quote.competitorBp).toBe(1_000);
    expect(quote.deltaBp).toBe(2_000);
    expect(quote.priceMinor).toBe(1_200);
  });

  it('mantiene el ancla con existencias y oferta suficientes', () => {
    const quote = quoteNpcPrice({
      productId: 'pan',
      anchorPriceMinor: 1_000,
      stockUnits: 10,
      demandUnits: 10,
      supplyUnits: 10,
      competitorPriceMinor: null,
    });
    expect(quote.priceMinor).toBe(1_000);
    expect(quote.deltaBp).toBe(0);
    expect(quote.reason).toBe('ancla');
  });

  it('respeta mínimo, máximo y paso de redondeo', () => {
    const quote = quoteNpcPrice(
      {
        productId: 'pan',
        anchorPriceMinor: 1_000,
        stockUnits: 0,
        demandUnits: 100,
        supplyUnits: 0,
        competitorPriceMinor: null,
      },
      { ...NPC_PRICE_POLICY_V1, maxPriceMinor: 1_100, roundingMinor: 50 },
    );
    expect(quote.priceMinor).toBe(1_100);
    const floor = quoteNpcPrice(
      {
        productId: 'pan',
        anchorPriceMinor: 1_000,
        stockUnits: 10,
        demandUnits: 0,
        supplyUnits: 100,
        competitorPriceMinor: null,
      },
      { ...NPC_PRICE_POLICY_V1, minPriceMinor: 990, roundingMinor: 100 },
    );
    expect(floor.priceMinor).toBe(1_000);
  });

  it('limita la compra por caja, reserva y cupo', () => {
    const constrained = planPurchaseIntake({
      productId: 'pan',
      wantsUnits: 10,
      unitPriceMinor: 1_500,
      availableCashMinor: 10_000,
      reserveCashMinor: 2_000,
      maxUnitsPerCycle: 3,
    });
    expect(constrained).toMatchObject({
      units: 3,
      totalMinor: 4_500,
      affordableUnits: 5,
      reason: 'limitado_por_ciclo',
    });
    const poor = planPurchaseIntake({
      productId: 'pan',
      wantsUnits: 1,
      unitPriceMinor: 1_500,
      availableCashMinor: 1_000,
      reserveCashMinor: 500,
      maxUnitsPerCycle: 5,
    });
    expect(poor.units).toBe(0);
    expect(poor.reason).toBe('sin_liquidez');
  });

  it('calcula salario por mérito y lo ajusta al presupuesto', () => {
    const full = planNpcWage({
      npcId: 'npc-1',
      role: 'bodeguero',
      skillBp: 10_000,
      attendanceBp: 10_000,
      productivityBp: 10_000,
      baseWageMinor: 1_000,
      treasuryBudgetMinor: 1_200,
      minWageMinor: 600,
      maxWageMinor: 2_000,
    });
    expect(full.requestedMinor).toBe(1_500);
    expect(full.wageMinor).toBe(1_200);
    expect(full.withinBudget).toBe(false);
    expect(full.reason).toBe('ajustado_a_presupuesto');
    const empty = planNpcWage({
      npcId: 'npc-1',
      role: 'bodeguero',
      skillBp: 0,
      attendanceBp: 0,
      productivityBp: 0,
      baseWageMinor: 1_000,
      treasuryBudgetMinor: 500,
      minWageMinor: 600,
      maxWageMinor: 2_000,
    });
    expect(empty.wageMinor).toBe(0);
    expect(empty.reason).toBe('presupuesto_insuficiente');
  });

  it('elige proveedor por coste efectivo con empate estable', () => {
    const best = chooseSupply(
      [
        {
          supplierId: 'b',
          unitPriceMinor: 1_050,
          stockUnits: 5,
          reliabilityBp: 9_000,
          distanceUnits: 10,
        },
        {
          supplierId: 'a',
          unitPriceMinor: 1_000,
          stockUnits: 5,
          reliabilityBp: 10_000,
          distanceUnits: 100,
        },
      ],
      3,
    );
    expect(best?.supplierId).toBe('a');
    expect(best?.units).toBe(3);
    const tie = chooseSupply(
      [
        {
          supplierId: 'z',
          unitPriceMinor: 1_000,
          stockUnits: 5,
          reliabilityBp: 9_000,
          distanceUnits: 10,
        },
        {
          supplierId: 'a',
          unitPriceMinor: 1_000,
          stockUnits: 5,
          reliabilityBp: 9_000,
          distanceUnits: 10,
        },
      ],
      5,
    );
    expect(tie?.supplierId).toBe('a');
    expect(chooseSupply([], 2)).toBeNull();
  });

  it('rechaza observaciones y políticas inválidas', () => {
    expect(() =>
      quoteNpcPrice({
        productId: 'pan',
        anchorPriceMinor: 0,
        stockUnits: 1,
        demandUnits: 1,
        supplyUnits: 1,
        competitorPriceMinor: null,
      }),
    ).toThrow('anchorPriceMinor');
    expect(() =>
      quoteNpcPrice(
        {
          productId: 'pan',
          anchorPriceMinor: 1_000,
          stockUnits: 1,
          demandUnits: 1,
          supplyUnits: 1,
          competitorPriceMinor: null,
        },
        { ...NPC_PRICE_POLICY_V1, maxAdjustmentBp: 20_000 },
      ),
    ).toThrow('maxAdjustmentBp');
  });
});
