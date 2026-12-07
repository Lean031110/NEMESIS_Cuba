/**
 * CADECA: conversión unidireccional NEM → CUP-R y catálogo restringido.
 *
 * Se aplican tres barreras independientes:
 * 1. Solo existe NEM → CUP-R; no hay ruta CUP-R → CUP ni CUP-R → NEM.
 * 2. CUP-R solo compra categorías cosméticas/no comerciables/ocio opcional.
 * 3. La conversión no toca ninguna cuenta CUP: ocurre en libros separados.
 */

import { allocate, applyRate } from '../core/money.ts';

export type CuprCategory =
  | 'cosmetic'
  | 'decor'
  | 'theme'
  | 'emote'
  | 'collectible_non_tradeable'
  | 'optional_entertainment'
  | 'transport'
  | 'food'
  | 'energy'
  | 'housing'
  | 'savings'
  | 'loan'
  | 'inventory'
  | 'production'
  | 'advertising'
  | 'votes'
  | 'employment';

export const ALLOWED_CUPR_CATEGORIES: readonly CuprCategory[] = [
  'cosmetic',
  'decor',
  'theme',
  'emote',
  'collectible_non_tradeable',
  'optional_entertainment',
];

export function isAllowedCuprCategory(category: CuprCategory): boolean {
  return ALLOWED_CUPR_CATEGORIES.includes(category);
}

export class CuprPolicyError extends Error {}

export interface ExchangeQuote {
  readonly nemSpent: number;
  readonly grossCupr: number;
  readonly feeCupr: number;
  readonly netCupr: number;
  readonly rateCup: number;
  readonly spreadBp: number;
}

/** Cotización visible: bruto = NEM × tasa; neto = bruto − spread publicado. */
export function quoteExchange(nemAmount: number, rateCup: number, spreadBp: number): ExchangeQuote {
  if (!Number.isSafeInteger(nemAmount) || nemAmount <= 0)
    throw new CuprPolicyError('cantidad NEM inválida');
  if (!Number.isSafeInteger(rateCup) || rateCup <= 0) throw new CuprPolicyError('tasa inválida');
  if (spreadBp < 0 || spreadBp > 10_000) throw new CuprPolicyError('spread inválido');
  const gross = nemAmount * rateCup;
  if (!Number.isSafeInteger(gross)) throw new CuprPolicyError('desbordamiento en conversión');
  const fee = applyRate(gross, spreadBp);
  return {
    nemSpent: nemAmount,
    grossCupr: gross,
    feeCupr: fee,
    netCupr: gross - fee,
    rateCup,
    spreadBp,
  };
}

/**
 * Verifica que una compra CUP-R no sustituya un gasto CUP. Se rechaza cualquier
 * categoría que libere CUP o financiación productiva, aunque el ítem sea cosmético.
 */
export function assertCuprPurchaseAllowed(
  category: CuprCategory,
  substitutesCupExpense: boolean,
): void {
  if (!isAllowedCuprCategory(category)) {
    throw new CuprPolicyError(`categoría CUP-R no autorizada: ${category}`);
  }
  if (substitutesCupExpense) {
    throw new CuprPolicyError('ventaja económica indirecta: la compra sustituye un gasto CUP');
  }
}

export interface PremiumSettlementInput {
  /** Saldo NEM de cada agente premium del ámbito, en unidades enteras. */
  readonly nems: readonly number[];
  readonly rateCup: number;
  readonly spreadBp: number;
  /** Tope de CUP-R emitido por ciclo y ámbito. 0 = sin tope. */
  readonly perCycleCapCupr: number;
  /** Fracción del saldo NEM que se convierte, en puntos básicos. */
  readonly shareBp: number;
}

export interface PremiumSettlement {
  /** NEM descontado a cada agente; suma exactamente `nemSpent`. */
  readonly nemDebits: readonly number[];
  /** CUP-R acreditado a cada agente; suma exactamente `netCupr`. */
  readonly cuprCredits: readonly number[];
  readonly nemSpent: number;
  readonly grossCupr: number;
  readonly feeCupr: number;
  readonly netCupr: number;
  /** true si el tope por ciclo recortó la conversión solicitada. */
  readonly capped: boolean;
}

/**
 * Liquida una conversión NEM → CUP-R repartiendo cada unidad menor con el método
 * del resto mayor. Garantiza, por construcción:
 *   sum(nemDebits) === nemSpent
 *   sum(cuprCredits) === netCupr
 *   netCupr <= perCycleCapCupr (cuando el tope es > 0)
 * Ningún agente recibe CUP-R que no haya pagado en NEM, y no se destruye NEM sin
 * su contrapartida exacta en CUP-R.
 */
export function settlePremiumConversion(input: PremiumSettlementInput): PremiumSettlement {
  if (input.nems.length === 0) throw new CuprPolicyError('conversión sin agentes');
  for (const nem of input.nems) {
    if (!Number.isSafeInteger(nem) || nem < 0) throw new CuprPolicyError('saldo NEM inválido');
  }
  if (!Number.isSafeInteger(input.shareBp) || input.shareBp < 0 || input.shareBp > 10_000) {
    throw new CuprPolicyError('fracción de conversión inválida');
  }
  if (!Number.isSafeInteger(input.perCycleCapCupr) || input.perCycleCapCupr < 0) {
    throw new CuprPolicyError('tope por ciclo inválido');
  }
  const totalNem = input.nems.reduce((acc, value) => acc + value, 0);
  if (!Number.isSafeInteger(totalNem)) throw new CuprPolicyError('desbordamiento en saldo NEM');
  let nemSpent = Math.floor((totalNem * input.shareBp) / 10_000);
  let capped = false;
  if (nemSpent <= 0) {
    return {
      nemDebits: input.nems.map(() => 0),
      cuprCredits: input.nems.map(() => 0),
      nemSpent: 0,
      grossCupr: 0,
      feeCupr: 0,
      netCupr: 0,
      capped: false,
    };
  }
  if (input.perCycleCapCupr > 0) {
    // Tope expresado en CUP-R neto: se convierte a NEM máximo que puede gastarse.
    const netPerNem = (input.rateCup * (10_000 - input.spreadBp)) / 10_000;
    const maxNemForCap = netPerNem <= 0 ? 0 : Math.floor(input.perCycleCapCupr / netPerNem);
    if (nemSpent > maxNemForCap) {
      nemSpent = maxNemForCap;
      capped = true;
    }
  }
  if (nemSpent <= 0) {
    return {
      nemDebits: input.nems.map(() => 0),
      cuprCredits: input.nems.map(() => 0),
      nemSpent: 0,
      grossCupr: 0,
      feeCupr: 0,
      netCupr: 0,
      capped,
    };
  }
  const nemDebits = allocate(nemSpent, input.nems);
  for (let i = 0; i < nemDebits.length; i += 1) {
    if ((nemDebits[i] ?? 0) > (input.nems[i] ?? 0))
      throw new CuprPolicyError('descuento NEM superior al saldo');
  }
  const quote = quoteExchange(nemSpent, input.rateCup, input.spreadBp);
  let netCupr = quote.netCupr;
  if (input.perCycleCapCupr > 0 && netCupr > input.perCycleCapCupr) {
    netCupr = input.perCycleCapCupr;
    capped = true;
  }
  const cuprCredits = allocate(netCupr, nemDebits);
  return {
    nemDebits,
    cuprCredits,
    nemSpent,
    grossCupr: quote.grossCupr,
    feeCupr: quote.feeCupr,
    netCupr,
    capped,
  };
}

/**
 * Reparte un gasto cosmético entre saldos CUP-R sin crear ni destruir unidades.
 * Devuelve lo efectivamente gastado y el descuento por agente (suma exacta).
 */
export function settleCuprSpend(
  balances: readonly number[],
  requested: number,
): {
  spent: number;
  debits: readonly number[];
} {
  if (!Number.isSafeInteger(requested) || requested < 0)
    throw new CuprPolicyError('gasto CUP-R inválido');
  const total = balances.reduce((acc, value) => acc + value, 0);
  const spent = Math.min(requested, Math.max(0, total));
  if (spent === 0) return { spent: 0, debits: balances.map(() => 0) };
  const debits = allocate(
    spent,
    balances.map((value) => Math.max(0, value)),
  );
  return { spent, debits };
}

/** Prueba negativa: no existe operación CUP-R → CUP. */
export function rejectCuprToCup(): never {
  throw new CuprPolicyError('CUP-R no puede convertirse en CUP libre, transferirse ni retirarse');
}

/**
 * Detector de rutas indirectas: dado un ítem y sus efectos declarados, marca
 * cualquier efecto que altere dinero, producción, energía, transporte o acceso.
 */
export interface PremiumItemEffects {
  readonly category: CuprCategory;
  readonly grantsCup: boolean;
  readonly grantsNem: boolean;
  readonly grantsIncome: boolean;
  readonly grantsInventory: boolean;
  readonly grantsProductionBonusBp: number;
  readonly grantsSpeedBonusBp: number;
  readonly grantsEnergy: boolean;
  readonly grantsJobAccess: boolean;
  readonly grantsVoteWeight: boolean;
  readonly grantsAdvertisingReach: boolean;
  readonly tradable: boolean;
}

export interface FairnessVerdict {
  readonly safe: boolean;
  readonly violations: string[];
}

export function auditPremiumItem(effects: PremiumItemEffects): FairnessVerdict {
  const violations: string[] = [];
  if (!isAllowedCuprCategory(effects.category))
    violations.push(`categoría no permitida: ${effects.category}`);
  if (effects.grantsCup) violations.push('concede CUP');
  if (effects.grantsNem) violations.push('concede NEM');
  if (effects.grantsIncome) violations.push('genera renta');
  if (effects.grantsInventory) violations.push('concede inventario');
  if (effects.grantsProductionBonusBp > 0) violations.push('bonifica producción');
  if (effects.grantsSpeedBonusBp > 0) violations.push('bonifica velocidad económica');
  if (effects.grantsEnergy) violations.push('concede energía');
  if (effects.grantsJobAccess) violations.push('concede empleo');
  if (effects.grantsVoteWeight) violations.push('concede peso de voto');
  if (effects.grantsAdvertisingReach) violations.push('concede alcance comercial');
  if (effects.tradable) violations.push('es comerciable');
  return { safe: violations.length === 0, violations };
}
