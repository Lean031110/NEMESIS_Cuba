/**
 * Regla económica versionada `economy-v0`.
 *
 * Estado: **TEST_ONLY** (doc 44 §2: ECON-001/003/004, REM-003, EVENT-001,
 * BANK-002 PENDING). Estos valores alimentan las pruebas, el laboratorio de
 * PostgreSQL y el simulador; no son parámetros aprobados para producción y no
 * pueden activarse solos.
 *
 * Todo importe está en unidades menores (centavos) enteras. La persistencia
 * la copia en `economy_rule_set.params` y cada diario registra la regla que
 * aplicó (`rule_set`), de modo que un cambio nunca es retroactivo.
 */

import type { CurrencyCode } from '@nemesis/domain';

export const ECONOMY_RULE_SET_ID = 'economy-v0';
export const ECONOMY_RULE_SET_VERSION = 1;
export const ECONOMY_RULE_SET_STATUS = 'TEST_ONLY' as const;
export type EconomyRuleSetStatus = 'TEST_ONLY' | 'APPROVED';

export interface TransferRules {
  /** Importe mínimo transferible entre personajes (minor). */
  readonly minMinor: number;
  /** Techo por operación. SOCIAL-001: importes altos restringidos. */
  readonly maxMinor: number;
  /** Máximo de transferencias por personaje y día de juego. */
  readonly maxPerDay: number;
  /** Comisión en puntos básicos sobre el importe. */
  readonly commissionBp: number;
}

export interface CadecaRules {
  /** Tasa NEM→CUP-R en unidades menores de CUP-R por NEM entero. */
  readonly rateMinor: number;
  /** Spread publicado sobre el bruto (bp). */
  readonly spreadBp: number;
  /** Banda máxima de variación de la tasa entre revisiones (bp). */
  readonly bandBp: number;
  readonly minNem: number;
  readonly maxNem: number;
  /** Techo de NEM convertidos por personaje y día de juego. */
  readonly dailyCapNem: number;
  /** Vigencia de una cotización (ms). */
  readonly quoteTtlMs: number;
}

export interface StateMarketProductSeed {
  readonly productId: string;
  readonly displayName: string;
  readonly category: string;
  readonly unit: string;
  readonly priceMinor: number;
  readonly stockUnits: number;
  readonly restockUnits: number;
  readonly maxPerBuyer: number;
}

export interface StateMarketRules {
  readonly salesTaxBp: number;
  readonly products: readonly StateMarketProductSeed[];
}

export interface RevolicoRules {
  /** Comisión del mercado pagada por el vendedor (bp sobre la venta). */
  readonly commissionBp: number;
  /** Precio mínimo del anuncio como fracción del precio de referencia (bp). */
  readonly minPriceRatioBp: number;
  /** Precio máximo del anuncio como fracción del precio de referencia (bp). */
  readonly maxPriceRatioBp: number;
  readonly maxActiveListingsPerSeller: number;
  readonly listingExpiryDays: number;
  /** Precio de referencia por producto (minor) para la banda de manipulación. */
  readonly referencePriceMinor: Readonly<Record<string, number>>;
}

export interface HousingRules {
  /** Impuesto de transmisión (bp) sobre el precio (ECON-004). */
  readonly transferTaxBp: number;
  /** Techo del precio de una transmisión (minor). */
  readonly maxPriceMinor: number;
}

export interface WelcomeRules {
  readonly enabled: boolean;
  /** Beca única de bienvenida en CUP para que nadie empiece excluido. */
  readonly cupMinor: number;
}

export interface BootstrapRules {
  /** Caja inicial de la Tesorería emitida por el BCN al crear el mundo. */
  readonly treasuryInitialMinor: number;
  /** Flotante inicial de caja del mercado estatal. */
  readonly stateMarketFloatMinor: number;
}

export interface EconomyRuleSet {
  readonly ruleSet: typeof ECONOMY_RULE_SET_ID;
  readonly version: number;
  readonly status: EconomyRuleSetStatus;
  readonly currency: Extract<CurrencyCode, 'CUP' | 'NEM' | 'CUP-R'>;
  readonly transfer: TransferRules;
  readonly cadeca: CadecaRules;
  readonly stateMarket: StateMarketRules;
  readonly revolico: RevolicoRules;
  readonly housing: HousingRules;
  readonly welcome: WelcomeRules;
  readonly bootstrap: BootstrapRules;
}

/**
 * Regla v0 (TEST_ONLY). Los valores se eligieron para que el laboratorio
 * macroeconómico (docs 54/55) tenga una Tesorería que sobreviva un año con
 * impuestos moderados y una CADECA sin arbitraje; son cifras de arranque,
 * no equilibrio calibrado.
 */
export const ECONOMY_RULE_SET_V0: EconomyRuleSet = {
  ruleSet: ECONOMY_RULE_SET_ID,
  version: ECONOMY_RULE_SET_VERSION,
  status: ECONOMY_RULE_SET_STATUS,
  currency: 'CUP',
  transfer: {
    minMinor: 100,
    maxMinor: 5_000_000,
    maxPerDay: 20,
    commissionBp: 0,
  },
  cadeca: {
    rateMinor: 12_000,
    spreadBp: 300,
    bandBp: 500,
    minNem: 1,
    maxNem: 100,
    dailyCapNem: 200,
    quoteTtlMs: 60_000,
  },
  stateMarket: {
    salesTaxBp: 500,
    products: [
      {
        productId: 'pan',
        displayName: 'Pan (unidad)',
        category: 'alimentos',
        unit: 'u',
        priceMinor: 100,
        stockUnits: 500,
        restockUnits: 100,
        maxPerBuyer: 5,
      },
      {
        productId: 'arroz',
        displayName: 'Arroz (libra)',
        category: 'alimentos',
        unit: 'lb',
        priceMinor: 4_800,
        stockUnits: 300,
        restockUnits: 60,
        maxPerBuyer: 4,
      },
      {
        productId: 'frijol',
        displayName: 'Frijol negro (libra)',
        category: 'alimentos',
        unit: 'lb',
        priceMinor: 9_500,
        stockUnits: 200,
        restockUnits: 40,
        maxPerBuyer: 3,
      },
      {
        productId: 'aceite',
        displayName: 'Aceite (litro)',
        category: 'alimentos',
        unit: 'l',
        priceMinor: 12_000,
        stockUnits: 150,
        restockUnits: 30,
        maxPerBuyer: 2,
      },
      {
        productId: 'jabon',
        displayName: 'Jabón de baño',
        category: 'higiene',
        unit: 'u',
        priceMinor: 2_500,
        stockUnits: 200,
        restockUnits: 50,
        maxPerBuyer: 4,
      },
      {
        productId: 'papel-higienico',
        displayName: 'Papel higiénico (rollo)',
        category: 'higiene',
        unit: 'u',
        priceMinor: 1_800,
        stockUnits: 250,
        restockUnits: 50,
        maxPerBuyer: 6,
      },
    ],
  },
  revolico: {
    commissionBp: 300,
    minPriceRatioBp: 2_500,
    maxPriceRatioBp: 40_000,
    maxActiveListingsPerSeller: 20,
    listingExpiryDays: 14,
    referencePriceMinor: {
      pan: 120,
      arroz: 5_500,
      frijol: 10_000,
      aceite: 13_500,
      jabon: 3_000,
      'papel-higienico': 2_200,
    },
  },
  housing: {
    transferTaxBp: 400,
    maxPriceMinor: 2_000_000_000,
  },
  welcome: {
    enabled: true,
    cupMinor: 5_000,
  },
  bootstrap: {
    treasuryInitialMinor: 500_000_000,
    stateMarketFloatMinor: 100_000_000,
  },
};

/** Importes permitidos de transferencia, como función pura. */
export function transferWithinLimits(amountMinor: number, rules: TransferRules): boolean {
  return (
    Number.isSafeInteger(amountMinor) &&
    amountMinor >= rules.minMinor &&
    amountMinor <= rules.maxMinor
  );
}
