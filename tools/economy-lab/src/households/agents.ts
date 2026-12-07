/**
 * Población sintética en arrays tipados.
 *
 * Cada hogar es un agente con efectivo, ahorro, empleo y empresa empleadora.
 * Los saldos individuales se llevan aquí (para Gini, mediana y comparación
 * free/premium) y el libro mayor contabiliza por lotes (región × nivel), de modo
 * que 100.000 agentes no generan 100.000 cuentas. La conciliación entre la suma
 * de saldos individuales y el saldo del lote se verifica en cada tick.
 */

import { Rng, hashSeed } from '../core/rng.ts';
import { REGIONS, allocateHouseholds } from '../domain/geography.ts';
import type { LabConfig } from '../config.ts';

export const EMPLOYMENT = { unemployed: 0, private: 1, public: 2 } as const;
export type EmploymentStatus = (typeof EMPLOYMENT)[keyof typeof EMPLOYMENT];

export class AgentPool {
  readonly count: number;
  readonly regionIndex: Uint16Array;
  readonly premium: Uint8Array;
  readonly active: Uint8Array;
  readonly employment: Uint8Array;
  readonly employer: Int32Array;
  readonly wage: Float64Array;
  readonly cash: Float64Array;
  readonly savings: Float64Array;
  readonly skill: Float64Array;
  readonly incomeToday: Float64Array;
  readonly spendToday: Float64Array;
  readonly foodMissed: Float64Array;
  readonly arrears: Float64Array;
  readonly ageDays: Uint32Array;
  readonly householdId: Int32Array;
  readonly pantry: Float64Array;
  readonly nem: Float64Array;
  readonly cupr: Float64Array;
  readonly lastRemittanceCycle: Int32Array;
  readonly lastBodegaWeek: Int32Array;
  /**
   * Participación laboral: 1 si el adulto en edad de trabajar busca trabajo.
   * La inactividad (0) se excluye del desempleo; no es lo mismo que estar parado.
   */
  readonly participating: Uint8Array;

  constructor(count: number) {
    this.count = count;
    this.regionIndex = new Uint16Array(count);
    this.premium = new Uint8Array(count);
    this.active = new Uint8Array(count).fill(1);
    this.employment = new Uint8Array(count);
    this.employer = new Int32Array(count).fill(-1);
    this.wage = new Float64Array(count);
    this.cash = new Float64Array(count);
    this.savings = new Float64Array(count);
    this.skill = new Float64Array(count);
    this.incomeToday = new Float64Array(count);
    this.spendToday = new Float64Array(count);
    this.foodMissed = new Float64Array(count);
    this.arrears = new Float64Array(count);
    this.ageDays = new Uint32Array(count);
    this.householdId = new Int32Array(count);
    this.pantry = new Float64Array(count);
    this.nem = new Float64Array(count);
    this.cupr = new Float64Array(count);
    this.lastRemittanceCycle = new Int32Array(count).fill(-1);
    this.lastBodegaWeek = new Int32Array(count).fill(-1);
    this.participating = new Uint8Array(count);
    for (let i = 0; i < count; i += 1) this.householdId[i] = i;
  }

  static generate(config: LabConfig, rng: Rng): AgentPool {
    const pool = new AgentPool(config.household.households);
    const perRegion = allocateHouseholds(config.household.households);
    // Flujo propio para la asignación premium: cambiar el porcentaje de hogares
    // premium no debe alterar edades, habilidades ni el resto de la población.
    const premiumRng = rng.fork('premium-assignment');
    const regionIndexById = new Map(REGIONS.map((region, index) => [region.id, index]));
    let cursor = 0;
    for (const region of REGIONS) {
      const count = perRegion.get(region.id) ?? 0;
      const index = regionIndexById.get(region.id) ?? 0;
      const premiumCount = Math.round((count * config.household.premiumHouseholdsBp) / 10_000);
      const premiumFlags = new Uint8Array(count);
      for (let i = 0; i < premiumCount; i += 1) premiumFlags[i] = 1;
      const shuffled = premiumRng.shuffle([...premiumFlags]);
      for (let i = 0; i < count; i += 1) {
        pool.regionIndex[cursor] = index;
        pool.premium[cursor] = shuffled[i] ?? 0;
        pool.nem[cursor] = (shuffled[i] ?? 0) === 1 ? config.household.premiumNemPerHousehold : 0;
        pool.cash[cursor] = config.household.initialCashCup;
        pool.skill[cursor] = 40 + rng.nextInt(0, 60);
        pool.ageDays[cursor] = rng.nextInt(18 * 365, 65 * 365);
        // Participación determinista por hogar, independiente del orden del array:
        // cambiar el número de agentes no reasigna quién participa por posición.
        const draw = hashSeed(`${config.seed}:participation:${cursor}`) % 10_000;
        pool.participating[cursor] = draw < config.household.laborForceShareBp ? 1 : 0;
        cursor += 1;
      }
    }
    // Si el reparto dejara huecos por redondeo, se asignan a La Habana.
    for (; cursor < pool.count; cursor += 1) {
      pool.regionIndex[cursor] = 2;
      pool.cash[cursor] = config.household.initialCashCup;
      pool.skill[cursor] = 50;
      pool.ageDays[cursor] = 40 * 365;
      pool.participating[cursor] = 1;
    }
    return pool;
  }

  indexOfRegion(regionId: string): number {
    return REGIONS.findIndex((region) => region.id === regionId);
  }

  /** Elegible por edad (18–64 años). */
  isWorkingAge(index: number): boolean {
    return this.ageDays[index]! >= 18 * 365 && this.ageDays[index]! < 65 * 365;
  }

  /** Fuerza laboral = activo, en edad de trabajar y participante. */
  isLaborForce(index: number): boolean {
    return this.isWorkingAge(index) && this.participating[index] === 1;
  }

  /** Personas inactivas: en edad de trabajar pero fuera de la fuerza laboral. */
  inactiveCount(): number {
    let total = 0;
    for (let i = 0; i < this.count; i += 1) {
      if (this.active[i] === 1 && this.isWorkingAge(i) && this.participating[i] !== 1) total += 1;
    }
    return total;
  }

  laborForceCount(): number {
    let total = 0;
    for (let i = 0; i < this.count; i += 1)
      if (this.active[i] === 1 && this.isLaborForce(i)) total += 1;
    return total;
  }

  /**
   * Ocupados: solo integrantes de la fuerza laboral con empleo. Excluye a
   * menores, jubilados e inactivos, que pueden conservar un empleo asignado
   * antes de salir de la fuerza laboral; contarlos hacía que el desempleo
   * pudiera volverse negativo en horizontes largos.
   */
  employedCount(): number {
    let total = 0;
    for (let i = 0; i < this.count; i += 1) {
      if (this.active[i] !== 1 || !this.isLaborForce(i)) continue;
      if (this.employment[i] !== EMPLOYMENT.unemployed) total += 1;
    }
    return total;
  }

  sumCash(regionIndex?: number, tier?: 0 | 1): number {
    let total = 0;
    for (let i = 0; i < this.count; i += 1) {
      if (regionIndex !== undefined && this.regionIndex[i] !== regionIndex) continue;
      if (tier !== undefined && this.premium[i] !== tier) continue;
      total += this.cash[i]!;
    }
    return total;
  }

  sumSavings(regionIndex?: number, tier?: 0 | 1): number {
    let total = 0;
    for (let i = 0; i < this.count; i += 1) {
      if (regionIndex !== undefined && this.regionIndex[i] !== regionIndex) continue;
      if (tier !== undefined && this.premium[i] !== tier) continue;
      total += this.savings[i]!;
    }
    return total;
  }

  sumNem(regionIndex?: number, tier?: 0 | 1): number {
    let total = 0;
    for (let i = 0; i < this.count; i += 1) {
      if (regionIndex !== undefined && this.regionIndex[i] !== regionIndex) continue;
      if (tier !== undefined && this.premium[i] !== tier) continue;
      total += this.nem[i]!;
    }
    return total;
  }

  sumCupr(regionIndex?: number, tier?: 0 | 1): number {
    let total = 0;
    for (let i = 0; i < this.count; i += 1) {
      if (regionIndex !== undefined && this.regionIndex[i] !== regionIndex) continue;
      if (tier !== undefined && this.premium[i] !== tier) continue;
      total += this.cupr[i]!;
    }
    return total;
  }

  cashValues(activeOnly = true): number[] {
    const values: number[] = [];
    for (let i = 0; i < this.count; i += 1) {
      if (activeOnly && this.active[i] !== 1) continue;
      values.push(Math.max(0, Math.round(this.cash[i]! + this.savings[i]!)));
    }
    return values;
  }

  incomeValues(activeOnly = true): number[] {
    const values: number[] = [];
    for (let i = 0; i < this.count; i += 1) {
      if (activeOnly && this.active[i] !== 1) continue;
      values.push(Math.max(0, Math.round(this.incomeToday[i]!)));
    }
    return values;
  }

  consumptionValues(activeOnly = true): number[] {
    const values: number[] = [];
    for (let i = 0; i < this.count; i += 1) {
      if (activeOnly && this.active[i] !== 1) continue;
      values.push(Math.max(0, Math.round(this.spendToday[i]!)));
    }
    return values;
  }

  addNem(regionIndex: number, tier: 0 | 1, amount: number): void {
    if (amount <= 0) return;
    const targets: number[] = [];
    for (let i = 0; i < this.count; i += 1) {
      if (this.regionIndex[i] === regionIndex && this.premium[i] === tier) targets.push(i);
    }
    if (targets.length === 0) throw new Error('no hay agentes para acreditar NEM');
    const per = Math.floor(amount / targets.length);
    let remainder = amount - per * targets.length;
    for (const index of targets) {
      let share = per;
      if (remainder > 0) {
        share += 1;
        remainder -= 1;
      }
      this.nem[index] = this.nem[index]! + share;
    }
  }

  resetDailyCounters(): void {
    this.incomeToday.fill(0);
    this.spendToday.fill(0);
    this.foodMissed.fill(0);
  }

  ageOneDay(): void {
    for (let i = 0; i < this.count; i += 1) this.ageDays[i] = this.ageDays[i]! + 1;
  }

  /** Conciliación exacta entre saldos individuales y el lote contable. */
  totalCashOfRegion(regionIndex: number, tier: 0 | 1): number {
    return this.sumCash(regionIndex, tier);
  }
}
