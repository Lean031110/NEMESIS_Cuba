/**
 * Motor de simulación económica nacional.
 *
 * Arquitectura híbrida:
 * - Eventos discretos para choques y hitos (EventQueue determinista).
 * - Ticks diarios para producción, consumo, nómina, impuestos y precios.
 * - Agentes individuales en arrays tipados para distribución y equidad.
 * - Contabilidad agregada por región y nivel, conciliada contra los saldos
 *   individuales en cada tick.
 *
 * No usa LLM ni Math.random. Toda decisión económica es una regla versionada.
 */

import {
  BASE_CONFIG,
  assertConfig,
  mergeConfig,
  type ConfigOverride,
  type LabConfig,
} from '../config.ts';
import { SimClock } from '../core/clock.ts';
import { EventQueue } from '../core/eventQueue.ts';
import { Ledger, LedgerError, type Entry } from '../core/ledger.ts';
import { allocate, applyRate } from '../core/money.ts';
import { Rng, deriveSeed } from '../core/rng.ts';
import { gini, mean, median, quantile } from '../core/stats.ts';
import {
  REGIONS,
  allocateHouseholds,
  distanceKm,
  neighbors,
  type SectorId,
} from '../domain/geography.ts';
import type { AccountChart } from '../domain/accounts.ts';
import {
  SYSTEM_ACCOUNTS,
  buildChart,
  countRegionEndowments,
  endowWorld,
  firmAccountId,
  poolAccountId,
} from '../domain/accounts.ts';
import { EMPLOYMENT, AgentPool } from '../households/agents.ts';
import {
  RECIPES,
  activeFirms,
  createFirms,
  firmsInRegion,
  transition,
  type Firm,
  type FirmWorld,
} from '../businesses/firms.ts';
import {
  createBodega,
  createMarkets,
  cpi,
  observeMarket,
  priceDispersion,
  type BodegaState,
  type RegionalMarket,
} from '../markets/market.ts';
import { createEnergyState, dispatchEnergy, type RegionEnergyState } from '../energy/grid.ts';
import {
  accrueLoanInterest,
  createBank,
  createLoan,
  evaluateLoan,
  liquidityRatioBp,
  portfolioAtRiskBp,
  settleLoan,
  totalOutstanding,
  writeOffLoan,
  type BankState,
  type Loan,
} from '../banking/bank.ts';
import { createTreasury, type TreasuryState } from '../treasury/treasury.ts';
import {
  claimWindows,
  createRemittances,
  effectiveRemittance,
  remittanceKey,
  type RemittanceState,
} from '../monetary/remittances.ts';
import { rejectCuprToCup, settleCuprSpend, settlePremiumConversion } from '../monetary/exchange.ts';
import type { DailySnapshot, Finding, ScenarioSummary } from '../metrics/types.ts';

interface DynamicShock {
  readonly transportBp: number;
  readonly energyBp: number;
  readonly inputBp: number;
  readonly demandBp: number;
  readonly hoardingBp: number;
  readonly collusionBp: number;
  readonly evasionBp: number;
}

interface ShockEvent {
  readonly kind: 'shock_start' | 'shock_end' | 'employer_failure' | 'policy';
  readonly payload: Record<string, string | number | boolean>;
}

const REGION_COUNT = REGIONS.length;
const SECTOR_INDEX: Readonly<Record<SectorId, number>> = {
  food: 0,
  materials: 1,
  goods: 2,
  services: 3,
  transport: 4,
};

function poolIndex(regionIndex: number, tier: 0 | 1, sector?: number): number {
  return (regionIndex * 2 + tier) * 5 + (sector ?? 0);
}

export interface SimulationResult {
  readonly config: LabConfig;
  readonly series: readonly DailySnapshot[];
  readonly summary: ScenarioSummary;
  readonly journalSize: number;
  readonly invariantFailures: readonly string[];
  /** Conservación global del libro al terminar la ejecución. */
  readonly ledgerBalanced: boolean;
}

export class Simulation {
  readonly config: LabConfig;
  readonly clock: SimClock;
  readonly ledger: Ledger;
  readonly agents: AgentPool;
  readonly firmWorld: FirmWorld;
  readonly markets: RegionalMarket[] = createMarkets();
  readonly energy: RegionEnergyState[];
  readonly bank: BankState = createBank();
  readonly treasury: TreasuryState;
  readonly remittances: RemittanceState;
  readonly bodega: BodegaState = createBodega();
  readonly events = new EventQueue<ShockEvent>();
  readonly series: DailySnapshot[] = [];
  readonly invariantFailures: string[] = [];
  readonly bcnIssuedTotal = { value: 0 };
  /** Claves (hogar, ciclo) ya cobradas: idempotencia exacta por ciclo. */
  readonly remittanceClaims = new Map<string, true>();
  readonly bcnAlerts: string[] = [];

  #rngHouseholds: Rng;
  #rngRemittances: Rng;
  /** Cobertura eléctrica empresarial por región, calculada en el despacho. */
  #firmCoverage: number[] = [];
  #cuprCapRemaining = 0;
  #chart: AccountChart;
  #firmCashCache = new Map<string, number>();
  #baseCpiPrices: Record<'food' | 'goods' | 'services' | 'transport' | 'housing', number>;
  #cuprConverted = 0;
  #cuprSpent = 0;
  #exchangeRejections = 0;
  #cupRLeakBlocked = 0;
  #duplicateClaimsBlocked = 0;
  #bodegaDuplicates = 0;
  #taxRevenueTotal = 0;
  #publicWagesTotal = 0;
  #procurementTotal = 0;
  #remittanceTotal = 0;
  #lastUnmetFoodUnits = 0;
  #lastFoodMissedUnits = 0;
  #bankruptcyCount = 0;
  #shockActive = false;
  #invoiceSeq = 0;

  constructor(config: LabConfig) {
    assertConfig(config);
    this.config = config;
    this.clock = new SimClock(config.startIso);
    this.firmWorld = createFirms(config);
    this.#chart = buildChart(
      config,
      this.firmWorld.firms.map((firm) => firm.id),
    );
    this.ledger = this.#chart.ledger;
    this.#rngHouseholds = new Rng(config.seed, 'households');
    // Flujo propio: cambiar edades, habilidades o empresas no altera las remesas.
    this.#rngRemittances = new Rng(config.seed, 'remittances');
    this.#firmCoverage = new Array<number>(REGION_COUNT).fill(1);
    this.#cuprCapRemaining = config.exchange.perCycleCapCupr;
    this.agents = AgentPool.generate(config, this.#rngHouseholds);
    this.energy = createEnergyState(config.energy);
    this.treasury = createTreasury(config.treasury.initialCashCup);
    this.remittances = createRemittances(config.remittance.externalBudgetCup);
    this.#baseCpiPrices = {
      food: config.market.foodPriceCup,
      goods: config.market.goodsPriceCup,
      services: config.market.servicesPriceCup,
      transport: config.market.transportFareCup,
      housing: config.market.rentCupDay + config.market.utilityBillCupDay,
    };
    if (config.shocks.multiAccountClaim) {
      // Simula cuentas vinculadas: varios agentes comparten el mismo hogar lógico.
      for (let i = 1; i < this.agents.count; i += 10) {
        const previous = this.agents.householdId[i - 1];
        if (previous !== undefined) this.agents.householdId[i] = previous;
      }
    }
    this.#endow();
    this.#issueInitialLoans();
    this.#assignInitialEmployment();
    this.#seedDemandEstimates();
    this.#scheduleShocks();
    this.#syncFirmCashCache();
    this.#observeMarkets();
  }

  // ---------------------------------------------------------------- inicialización

  #endow(): void {
    const regionIndexes: number[] = [];
    const premiumFlags: number[] = [];
    for (let i = 0; i < this.agents.count; i += 1) {
      regionIndexes.push(this.agents.regionIndex[i] ?? 0);
      premiumFlags.push(this.agents.premium[i] ?? 0);
    }
    const regionEndowments = countRegionEndowments(regionIndexes, premiumFlags);
    const firmCapital = new Map<string, number>();
    for (const firm of this.firmWorld.firms)
      firmCapital.set(firm.id, this.config.firm.initialCapitalCup);
    endowWorld(this.#chart, {
      regions: regionEndowments,
      cashPerHousehold: this.config.household.initialCashCup,
      nemPerPremiumHousehold: this.config.household.premiumNemPerHousehold,
      treasuryCash: this.config.treasury.initialCashCup,
      bankReserves: this.config.treasury.initialCashCup / 4,
      bankLoanFund: this.config.treasury.initialCashCup / 8,
      remittanceBudget: this.config.remittance.externalBudgetCup,
      firmCapital,
    });
  }

  #assignInitialEmployment(): void {
    const perRegion = allocateHouseholds(this.agents.count);
    const households = this.config.household;
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      const region = REGIONS[regionIndex];
      if (!region) continue;
      const regionHouseholds = perRegion.get(region.id) ?? 0;
      const people = regionHouseholds * (1 + households.dependentsPerHousehold);
      const targetWorkers: Record<SectorId, number> = {
        food: Math.ceil((people * households.foodUnitsPerPersonDay) / RECIPES.food.productivity),
        materials: Math.ceil(
          (people * households.goodsUnitsPerPersonDay * 1.15) / RECIPES.materials.productivity,
        ),
        goods: Math.ceil((people * households.goodsUnitsPerPersonDay) / RECIPES.goods.productivity),
        services: Math.ceil(
          (people * households.servicesPerPersonDay) / RECIPES.services.productivity,
        ),
        transport: Math.ceil(
          (people * households.commutesPerWorkerDay * 0.55) / RECIPES.transport.productivity,
        ),
      };
      // El empleo público se reparte proporcionalmente en cada región, no por orden de índice.
      const regionalLaborForce: number[] = [];
      for (let i = 0; i < this.agents.count; i += 1) {
        if (this.agents.regionIndex[i] !== regionIndex) continue;
        if (this.agents.active[i] === 1 && this.agents.isLaborForce(i)) regionalLaborForce.push(i);
      }
      const publicHere = Math.floor(
        (regionalLaborForce.length * this.config.treasury.publicSectorShareBp) / 10_000,
      );
      for (let index = 0; index < publicHere; index += 1) {
        const agent = regionalLaborForce[index];
        if (agent === undefined) continue;
        this.agents.employment[agent] = EMPLOYMENT.public;
        this.agents.wage[agent] = this.config.treasury.publicWageCupDay;
        this.agents.employer[agent] = -1;
      }
      const pool = regionalLaborForce.filter(
        (agent) => this.agents.employment[agent] === EMPLOYMENT.unemployed,
      );
      const totalTarget = Object.values(targetWorkers).reduce((acc, value) => acc + value, 0);
      if (totalTarget === 0 || pool.length === 0) continue;
      let cursor = 0;
      const assigned: Record<string, number> = {};
      for (const sector of Object.keys(targetWorkers) as SectorId[]) {
        const target = targetWorkers[sector];
        const share = Math.floor((pool.length * target) / totalTarget);
        assigned[sector] = share;
        const firms = firmsInRegion(this.firmWorld, regionIndex, sector).filter(
          (firm) => firm.active,
        );
        if (firms.length === 0) continue;
        for (let i = 0; i < share; i += 1) {
          const agent = pool[cursor];
          cursor += 1;
          if (agent === undefined) break;
          const firm = firms[i % firms.length];
          if (!firm) continue;
          this.agents.employment[agent] = EMPLOYMENT.private;
          this.agents.employer[agent] = this.firmWorld.firms.indexOf(firm);
          this.agents.wage[agent] = this.config.firm.privateWageCupDay;
          firm.workers += 1;
          if (firm.workers > this.config.firm.maxWorkers) {
            firm.workers = this.config.firm.maxWorkers;
            this.agents.employment[agent] = EMPLOYMENT.unemployed;
            this.agents.employer[agent] = -1;
            this.agents.wage[agent] = 0;
          }
        }
      }
      // Garantía de abastecimiento: si hay hogares pero la asignación no dejó
      // ningún trabajador en alimentos, se reasigna uno del excedente local.
      const foodFirms = firmsInRegion(this.firmWorld, regionIndex, 'food').filter(
        (firm) => firm.active,
      );
      if (regionHouseholds > 0 && foodFirms.every((firm) => firm.workers === 0)) {
        const firm = foodFirms[0];
        const spare =
          pool.find((agent) => this.agents.employment[agent] === EMPLOYMENT.unemployed) ??
          pool.find((agent) => this.agents.employment[agent] === EMPLOYMENT.private);
        if (spare !== undefined && firm) {
          const previous = this.agents.employer[spare] ?? -1;
          if (previous >= 0) {
            const previousFirm = this.firmWorld.firms[previous];
            if (previousFirm) previousFirm.workers = Math.max(0, previousFirm.workers - 1);
          }
          this.agents.employment[spare] = EMPLOYMENT.private;
          this.agents.employer[spare] = this.firmWorld.firms.indexOf(firm);
          this.agents.wage[spare] = this.config.firm.privateWageCupDay;
          firm.workers += 1;
        }
      }
      void assigned;
    }
  }

  /** Estimación inicial de demanda por región y sector para arrancar la producción. */
  #seedDemandEstimates(): void {
    const households = this.config.household;
    const perRegion = allocateHouseholds(this.agents.count);
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      const region = REGIONS[regionIndex];
      if (!region) continue;
      const homes = perRegion.get(region.id) ?? 0;
      const people = homes * (1 + households.dependentsPerHousehold);
      const estimate: Record<SectorId, number> = {
        food: Math.ceil(people * households.foodUnitsPerPersonDay),
        materials: Math.ceil(people * households.goodsUnitsPerPersonDay * 1.15),
        goods: Math.ceil(people * households.goodsUnitsPerPersonDay),
        services: Math.ceil(people * households.servicesPerPersonDay),
        transport: Math.ceil(homes * households.commutesPerWorkerDay),
      };
      for (const sector of Object.keys(estimate) as SectorId[]) {
        const firms = firmsInRegion(this.firmWorld, regionIndex, sector).filter(
          (firm) => firm.active,
        );
        if (firms.length === 0) continue;
        const perFirm = Math.max(1, Math.ceil((estimate[sector] * 1.05) / firms.length));
        for (const firm of firms) firm.demandEwma = perFirm;
      }
    }
  }

  /**
   * Convención temporal única del motor:
   * - El día `d` ocupa el intervalo semiabierto de minutos `[d*1440, (d+1)*1440)`.
   * - Un evento con minuto `M` se aplica al comienzo del día `floor(M/1440)`.
   * - `shock_start` en el día S y `shock_end` en S+D ⇒ el choque está activo
   *   exactamente los días S, S+1, …, S+D−1 (D días completos).
   * - Las políticas mensuales se aplican al comenzar el día 30, 60, …
   */
  #scheduleShocks(): void {
    const shocks = this.config.shocks;
    if (shocks.startDay >= 0) {
      this.events.schedule(
        shocks.startDay * 1440,
        'shock_start',
        { kind: 'shock_start', payload: {} },
        10,
      );
      if (shocks.durationDays > 0) {
        this.events.schedule(
          (shocks.startDay + shocks.durationDays) * 1440,
          'shock_end',
          { kind: 'shock_end', payload: {} },
          10,
        );
      }
    }
    if (shocks.employerFailure) {
      const failureDay = shocks.startDay >= 0 ? shocks.startDay : Math.min(1, this.config.days - 1);
      this.events.schedule(
        Math.max(0, failureDay) * 1440,
        'employer_failure',
        {
          kind: 'employer_failure',
          payload: { cause: 'scenario' },
        },
        20,
      );
    }
    for (let month = 1; month <= Math.floor(this.config.days / 30); month += 1) {
      this.events.schedule(month * 30 * 1440, 'policy', { kind: 'policy', payload: { month } }, 50);
    }
  }

  // ---------------------------------------------------------------- utilidades contables

  #post(input: Parameters<Ledger['post']>[0]): Entry | null {
    try {
      return this.ledger.post({ ...input, id: input.id ?? `tx:${(this.#invoiceSeq += 1)}` });
    } catch (error) {
      if (error instanceof LedgerError) {
        this.invariantFailures.push(`${input.reason}@${input.atMinute}: ${error.message}`);
        return null;
      }
      throw error;
    }
  }

  #firmCash(firm: Firm): number {
    const cached = this.#firmCashCache.get(firm.id);
    if (cached !== undefined) return cached;
    const balance = this.ledger.balance(firmAccountId(firm.id));
    this.#firmCashCache.set(firm.id, balance);
    return balance;
  }

  #syncFirmCashCache(): void {
    for (const firm of this.firmWorld.firms)
      this.#firmCashCache.set(firm.id, this.ledger.balance(firmAccountId(firm.id)));
  }

  #invalidateFirm(firm: Firm): void {
    this.#firmCashCache.delete(firm.id);
  }

  #dynamicShock(): DynamicShock {
    const shocks = this.config.shocks;
    if (!this.#shockActive) {
      return {
        transportBp: 10_000,
        energyBp: 10_000,
        inputBp: 10_000,
        demandBp: 10_000,
        hoardingBp: 0,
        collusionBp: 0,
        evasionBp: shocks.taxEvasionBp,
      };
    }
    return {
      transportBp: shocks.transportCapacityBp,
      energyBp: shocks.energyGenerationBp,
      inputBp: shocks.inputCostBp,
      demandBp: shocks.demandBp,
      hoardingBp: shocks.hoardingBp,
      collusionBp: shocks.collusionMarkupBp,
      evasionBp: shocks.taxEvasionBp,
    };
  }

  #prices(): Record<'food' | 'goods' | 'materials' | 'services' | 'transport' | 'housing', number> {
    const pick = (sector: SectorId): number => {
      let weighted = 0;
      let weights = 0;
      for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
        const price = this.markets[regionIndex]?.price.get(sector) ?? 0;
        if (price <= 0) continue;
        const weight = REGIONS[regionIndex]?.populationWeight ?? 1;
        weighted += price * weight;
        weights += weight;
      }
      return weights === 0 ? 1 : Math.round(weighted / weights);
    };
    return {
      food: pick('food'),
      goods: pick('goods'),
      materials: pick('materials'),
      services: pick('services'),
      transport: pick('transport'),
      housing: this.config.market.rentCupDay + this.config.market.utilityBillCupDay,
    };
  }

  #regionPrice(regionIndex: number, sector: SectorId): number {
    const market = this.markets[regionIndex];
    const price = market?.price.get(sector) ?? 0;
    if (price > 0) return price;
    switch (sector) {
      case 'food':
        return this.config.market.foodPriceCup;
      case 'goods':
        return this.config.market.goodsPriceCup;
      case 'materials':
        return this.config.market.materialsPriceCup;
      case 'services':
        return this.config.market.servicesPriceCup;
      case 'transport':
        return this.config.market.transportFareCup;
    }
  }

  #regionStock(regionIndex: number, sector: SectorId): { units: number; firms: Firm[] } {
    const firms = firmsInRegion(this.firmWorld, regionIndex, sector).filter(
      (firm) => firm.active && firm.inventory > 0,
    );
    const units = firms.reduce((acc, firm) => acc + Math.max(0, firm.inventory), 0);
    return { units, firms };
  }

  #observeMarkets(): void {
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      const market = this.markets[regionIndex];
      if (!market) continue;
      for (const sector of ['food', 'materials', 'goods', 'services', 'transport'] as SectorId[]) {
        const firms = firmsInRegion(this.firmWorld, regionIndex, sector).filter(
          (firm) => firm.active,
        );
        const stock = firms.reduce((acc, firm) => acc + Math.max(0, firm.inventory), 0);
        const price =
          firms.length === 0
            ? this.#regionPrice(regionIndex, sector)
            : Math.round(
                firms.reduce((acc, firm) => acc + firm.price * Math.max(1, firm.inventory), 0) /
                  firms.reduce((acc, firm) => acc + Math.max(1, firm.inventory), 0),
              );
        const demand = market.demand.get(sector) ?? 0;
        observeMarket(market, sector, stock, price, demand);
      }
    }
  }

  // ---------------------------------------------------------------- eventos

  #drainEvents(upToMinute: number): void {
    for (const event of this.events.drain(upToMinute)) {
      if (event.type === 'shock_start') this.#shockActive = true;
      else if (event.type === 'shock_end') this.#shockActive = false;
      else if (event.type === 'employer_failure') this.#failLargestEmployer(event.atMinute);
      else if (event.type === 'policy') this.#monthlyPolicy(event.atMinute);
    }
  }

  #monthlyPolicy(atMinute: number): void {
    const growthBp = this.config.shocks.populationGrowthBpPerMonth;
    if (growthBp <= 0) return;
    const activate = Math.floor((this.agents.count * growthBp) / 10_000);
    if (activate <= 0) return;
    let activated = 0;
    const credits = new Map<string, number>();
    const newAgents: number[] = [];
    for (let i = this.agents.count - 1; i >= 0 && activated < activate; i -= 1) {
      if (this.agents.active[i] === 1) continue;
      const region = REGIONS[this.agents.regionIndex[i] ?? 0];
      if (!region) continue;
      const tier = this.agents.premium[i] === 1 ? 'premium' : 'free';
      const key = `${region.id}:${tier}`;
      credits.set(key, (credits.get(key) ?? 0) + this.config.household.initialCashCup);
      newAgents.push(i);
      activated += 1;
    }
    let postedAll = true;
    for (const [key, amount] of credits) {
      const [regionId, tier] = key.split(':') as [string, 'free' | 'premium'];
      const posted = this.#post({
        atMinute,
        currency: 'CUP',
        reason: 'bcn:population_growth_endowment',
        lines: [
          { account: SYSTEM_ACCOUNTS.cupIssued, amount: -amount },
          { account: poolAccountId(regionId, tier, 'cup'), amount },
        ],
      });
      if (!posted) postedAll = false;
    }
    if (!postedAll) return;
    for (const i of newAgents) {
      this.agents.active[i] = 1;
      this.agents.cash[i] = this.agents.cash[i]! + this.config.household.initialCashCup;
    }
  }

  #failLargestEmployer(atMinute: number): void {
    const candidates = this.firmWorld.firms.filter((firm) => firm.active && firm.workers > 0);
    if (candidates.length === 0) return;
    candidates.sort((a, b) => b.workers - a.workers || a.id.localeCompare(b.id));
    const target = candidates[0];
    if (!target) return;
    this.#bankruptFirm(target, atMinute, true);
  }

  #bankruptFirm(firm: Firm, atMinute: number, forced = false): void {
    if (!firm.active) return;
    transition(firm, {
      day: this.clock.dayIndex,
      phase: 'insolvent',
      reason: forced ? 'choque de escenario' : 'impago y falta de liquidez',
    });
    this.#bankruptcyCount += 1;
    const firmIndex = this.firmWorld.firms.indexOf(firm);
    for (let i = 0; i < this.agents.count; i += 1) {
      if (this.agents.employer[i] !== firmIndex) continue;
      this.agents.employment[i] = EMPLOYMENT.unemployed;
      this.agents.employer[i] = -1;
      this.agents.wage[i] = 0;
    }
    firm.workers = 0;
    // ECON-106: el cierre inmoviliza mercancía e insumos. Las rutas de compra,
    // venta y producción excluyen empresas inactivas. Una merma requiere evidencia.
    void atMinute;
  }

  // ---------------------------------------------------------------- ciclo diario

  stepDay(): void {
    const day = this.clock.dayIndex;
    const startMinute = this.clock.minute;
    const endMinute = startMinute + this.config.tickMinutes;
    // Solo eventos del día en curso: [startMinute, endMinute). Un choque del día
    // siguiente no puede alterar las fases de hoy.
    this.#drainEvents(endMinute - 1);
    const shocks = this.#dynamicShock();
    this.agents.resetDailyCounters();
    this.treasury.revenueToday = 0;
    this.treasury.spendingToday = 0;
    for (const firm of this.firmWorld.firms) {
      firm.revenueToday = 0;
      firm.costToday = 0;
      firm.profitToday = 0;
      firm.productionToday = 0;
      firm.salesToday = 0;
      firm.unmetDemandToday = 0;
      firm.wagesPaidToday = 0;
    }

    this.#applyAbandonment(day);
    this.#applyLayoffShock(day);
    this.#dispatchEnergy(shocks.energyBp);
    this.#procureInputs(shocks);
    this.#produceAll(shocks);
    this.#payPrivateWages(endMinute);
    this.#payPublicWages(endMinute);
    this.#payTransfers(endMinute);
    this.#procureBodegaStock(endMinute);
    this.#householdDay(endMinute, shocks.demandBp);
    this.#chargeFirmOverheads(endMinute);
    this.#collectProfitTax(endMinute);
    this.#serviceBank(endMinute);
    this.#processRemittances(startMinute, endMinute, shocks);
    this.#deliverBodega(startMinute, endMinute);
    this.#processPremium(endMinute);
    this.#applyBankRun(endMinute);
    this.#evaluateBankruptcies(endMinute);
    this.#updatePrices(shocks);
    this.#observeMarkets();
    this.#applyBcnPolicy(endMinute);
    this.agents.ageOneDay();
    this.clock.advance(this.config.tickMinutes);
    // La caja de Tesorería es una proyección del libro, nunca un contador paralelo.
    this.treasury.cash = this.ledger.balance(SYSTEM_ACCOUNTS.treasury);
    this.#recordSnapshot(day, startMinute);
    this.#syncFirmCashCache();
  }

  run(): SimulationResult {
    const started = performance.now();
    for (let day = 0; day < this.config.days; day += 1) this.stepDay();
    const runtimeMs = performance.now() - started;
    const summary = this.summarize(runtimeMs);
    return {
      config: this.config,
      series: this.series,
      summary,
      journalSize: this.ledger.entries().length,
      invariantFailures: this.invariantFailures,
      ledgerBalanced: this.ledger.isBalanced(),
    };
  }

  // ---------------------------------------------------------------- fases

  #applyAbandonment(day: number): void {
    if (!this.#shockActive || this.config.shocks.abandonmentBp <= 0) return;
    if (day !== this.config.shocks.startDay) return;
    const target = Math.floor((this.agents.count * this.config.shocks.abandonmentBp) / 10_000);
    let abandoned = 0;
    for (let i = 0; i < this.agents.count && abandoned < target; i += 1) {
      if (this.agents.active[i] !== 1) continue;
      this.agents.active[i] = 0;
      const employer = this.agents.employer[i] ?? -1;
      if (employer >= 0) {
        const firm = this.firmWorld.firms[employer];
        if (firm) firm.workers = Math.max(0, firm.workers - 1);
      }
      this.agents.employment[i] = EMPLOYMENT.unemployed;
      this.agents.employer[i] = -1;
      abandoned += 1;
    }
  }

  #applyLayoffShock(day: number): void {
    if (!this.#shockActive || this.config.shocks.layoffBp <= 0) return;
    if (day !== this.config.shocks.startDay) return;
    const target = Math.floor((this.agents.count * this.config.shocks.layoffBp) / 10_000);
    let laidOff = 0;
    for (let i = 0; i < this.agents.count && laidOff < target; i += 1) {
      if (this.agents.employment[i] !== EMPLOYMENT.private) continue;
      const employer = this.agents.employer[i] ?? -1;
      if (employer >= 0) {
        const firm = this.firmWorld.firms[employer];
        if (firm) firm.workers = Math.max(0, firm.workers - 1);
      }
      this.agents.employment[i] = EMPLOYMENT.unemployed;
      this.agents.employer[i] = -1;
      this.agents.wage[i] = 0;
      laidOff += 1;
    }
  }

  #dispatchEnergy(generationBp: number): void {
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      const region = this.energy[regionIndex];
      if (!region) continue;
      let households = 0;
      for (let i = 0; i < this.agents.count; i += 1) {
        if (this.agents.active[i] === 1 && this.agents.regionIndex[i] === regionIndex)
          households += 1;
      }
      const workers = this.firmWorld.firms
        .filter((firm) => firm.active && firm.regionIndex === regionIndex)
        .reduce((acc, firm) => acc + firm.workers, 0);
      // Capacidad proporcional a los hogares de la región; el choque escala la generación.
      region.generationCapacity = households * this.config.energy.generationUnitsPerHousehold;
      const dispatch = dispatchEnergy({
        region,
        households,
        firmWorkers: workers,
        config: this.config.energy,
        generationBp,
      });
      // La producción empresarial usa la cobertura que le asigna el despacho,
      // no la cobertura agregada (los hogares tienen prioridad).
      this.#firmCoverage[regionIndex] = dispatch.firmCoverage;
    }
  }

  #procureInputs(shocks: DynamicShock): void {
    for (const firm of this.firmWorld.firms) {
      if (!firm.active || firm.workers <= 0) continue;
      const recipe = RECIPES[firm.sector];
      if (recipe.materialsPer100Units === 0) continue;
      const desiredOutput = firm.workers * recipe.productivity;
      let need = Math.ceil((desiredOutput * recipe.materialsPer100Units) / 100);
      const regionPrice = this.#regionPrice(firm.regionIndex, 'materials');
      let cash = this.#firmCash(firm);
      // Compra local primero.
      for (const seller of firmsInRegion(this.firmWorld, firm.regionIndex, 'materials')) {
        if (need <= 0 || !seller.active || seller.inventory <= 0) continue;
        const unitPrice = Math.max(1, Math.round((seller.price * shocks.inputBp) / 10_000));
        const affordable = Math.floor(cash / unitPrice);
        const quantity = Math.min(need, seller.inventory, affordable);
        if (quantity <= 0) continue;
        const cost = quantity * unitPrice;
        // Se publica antes de tocar inventarios: si el asiento no se publica,
        // no se mueve mercancía ni dinero.
        const posted = this.#post({
          atMinute: this.clock.minute,
          currency: 'CUP',
          reason: 'market:intermediate_input',
          lines: [
            { account: firmAccountId(firm.id), amount: -cost },
            { account: firmAccountId(seller.id), amount: cost },
          ],
          meta: { buyer: firm.id, seller: seller.id, units: quantity },
        });
        if (!posted) continue;
        seller.salesToday += quantity;
        seller.revenueToday += cost;
        seller.inventory -= quantity;
        firm.inputUnitCost = weightedUnitCost(firm, quantity, cost);
        firm.inputStock += quantity;
        firm.costToday += cost;
        firm.inputCostToday += cost;
        cash -= cost;
        need -= quantity;
        this.#invalidateFirm(firm);
        this.#invalidateFirm(seller);
      }
      // Importación desde vecinos con coste logístico y pérdida.
      if (need > 0) {
        let capacity = Math.ceil((need * shocks.transportBp) / 10_000);
        for (const neighbor of neighbors(REGIONS[firm.regionIndex] ?? REGIONS[0]!, 600)) {
          if (need <= 0) break;
          const targetIndex = REGIONS.findIndex((region) => region.id === neighbor.id);
          const seller = firmsInRegion(this.firmWorld, targetIndex, 'materials').find(
            (entry) => entry.active && entry.inventory > 0,
          );
          if (!seller) continue;
          const distance = distanceKm(REGIONS[firm.regionIndex] ?? REGIONS[0]!, neighbor);
          const freight = Math.ceil((this.config.market.freightCupPerUnit100km * distance) / 100);
          const baseUnit = Math.max(1, Math.round((seller.price * shocks.inputBp) / 10_000));
          const unitPrice = baseUnit + freight;
          const affordable = Math.floor(cash / unitPrice);
          const quantity = Math.min(need, capacity, seller.inventory, affordable);
          if (quantity <= 0) continue;
          // El importe debitado es exactamente cantidad × precio unitario cotizado.
          const goodsCost = quantity * baseUnit;
          const freightCost = quantity * freight;
          const totalCost = goodsCost + freightCost;
          const transportFirm = firmsInRegion(this.firmWorld, firm.regionIndex, 'transport').find(
            (entry) => entry.active,
          );
          const transportAccount = transportFirm
            ? firmAccountId(transportFirm.id)
            : SYSTEM_ACCOUNTS.treasury;
          const posted = this.#post({
            atMinute: this.clock.minute,
            currency: 'CUP',
            reason: 'logistics:import',
            lines: [
              { account: firmAccountId(firm.id), amount: -totalCost },
              { account: firmAccountId(seller.id), amount: goodsCost },
              { account: transportAccount, amount: freightCost },
            ],
            meta: { buyer: firm.id, seller: seller.id, units: quantity, distanceKm: distance },
          });
          if (!posted) continue;
          seller.inventory -= quantity;
          seller.salesToday += quantity;
          seller.revenueToday += goodsCost;
          if (transportFirm) {
            transportFirm.revenueToday += freightCost;
            transportFirm.salesToday += quantity;
          }
          const lost = Math.ceil((quantity * this.config.market.transportLossBp) / 10_000);
          firm.inputUnitCost = weightedUnitCost(firm, Math.max(1, quantity - lost), totalCost);
          firm.inputStock += quantity - lost;
          firm.costToday += totalCost;
          firm.inputCostToday += totalCost;
          cash -= totalCost;
          need -= quantity;
          capacity -= quantity;
          void regionPrice;
          this.#invalidateFirm(firm);
          this.#invalidateFirm(seller);
          if (transportFirm) this.#invalidateFirm(transportFirm);
        }
      }
    }
  }

  #produceAll(shocks: DynamicShock): void {
    for (const firm of this.firmWorld.firms) {
      if (!firm.active) continue;
      const recipe = RECIPES[firm.sector];
      const coverage =
        this.#firmCoverage[firm.regionIndex] ?? this.energy[firm.regionIndex]?.coverage ?? 1;
      // No se produce indefinidamente para almacén: se repone hasta la cobertura objetivo.
      const targetStock = Math.max(1, firm.demandEwma) * this.config.firm.targetCoverageDays;
      const replenishment = Math.max(0, Math.ceil(targetStock - firm.inventory));
      const capacity = Math.floor(firm.workers * recipe.productivity * Math.min(1, coverage));
      // Repone almacén pero nunca deja de atender la demanda diaria estimada.
      const output = Math.min(capacity, Math.max(Math.ceil(firm.demandEwma), replenishment));
      if (output === 0) {
        firm.productionToday = 0;
        // La plantilla sigue cobrando aunque no produzca: el coste unitario sube y el precio se ajusta.
        const idleCost =
          firm.workers * this.config.firm.privateWageCupDay +
          Math.floor((firm.capital * this.config.firm.maintenanceBpDay) / 10_000);
        firm.costToday += idleCost;
        if (firm.inventory > 0)
          firm.unitCost = Math.max(1, Math.round(idleCost / Math.max(1, firm.demandEwma)));
        continue;
      }
      const materialsPerUnit = recipe.materialsPer100Units / 100;
      const maxByInputs =
        materialsPerUnit === 0
          ? Number.POSITIVE_INFINITY
          : Math.floor(firm.inputStock / materialsPerUnit);
      const actual = Math.min(output, maxByInputs);
      const used = Math.ceil(actual * materialsPerUnit);
      firm.inputStock = Math.max(0, firm.inputStock - used);
      firm.inventory += actual;
      firm.productionToday = actual;
      const wageCost = firm.workers * this.config.firm.privateWageCupDay;
      const maintenance = Math.floor((firm.capital * this.config.firm.maintenanceBpDay) / 10_000);
      // El coste de insumos se paga al comprarlos, pero el coste unitario debe
      // reflejar el insumo realmente consumido, no solo salarios y mantenimiento.
      const materialsCost = Math.round(used * firm.inputUnitCost);
      const totalCost = wageCost + maintenance + materialsCost;
      firm.costToday += totalCost;
      // Se reparte el coste sobre una base mínima de capacidad para evitar
      // que una caída de producción dispare el coste unitario sin límite.
      const denominator = Math.max(actual, Math.ceil(capacity * 0.2), 1);
      firm.unitCost = Math.max(1, Math.round(totalCost / denominator));
      void shocks;
    }
  }

  #payPrivateWages(atMinute: number): void {
    const counts = new Map<number, number>();
    for (let i = 0; i < this.agents.count; i += 1) {
      if (this.agents.employment[i] !== EMPLOYMENT.private) continue;
      const employer = this.agents.employer[i] ?? -1;
      if (employer < 0) continue;
      counts.set(employer, (counts.get(employer) ?? 0) + 1);
    }
    const perWorkerByFirm = new Map<number, number>();
    const distributedByFirm = new Map<number, number>();
    for (const [employer, count] of counts) {
      const firm = this.firmWorld.firms[employer];
      if (!firm || !firm.active) {
        perWorkerByFirm.set(employer, 0);
        continue;
      }
      const cash = this.#firmCash(firm);
      const perWorker = Math.min(this.config.firm.privateWageCupDay, Math.floor(cash / count));
      const distributed = perWorker * count;
      const required = this.config.firm.privateWageCupDay * count;
      if (distributed < required) {
        firm.arrears += required - distributed;
        firm.distressDays += 1;
      } else {
        firm.distressDays = 0;
      }
      firm.wagesPaidToday = distributed;
      perWorkerByFirm.set(employer, perWorker);
      distributedByFirm.set(employer, distributed);
    }
    // Se prepara la nómina completa sin mutar saldos; primero se publica el
    // asiento y solo si se publica se acredita a los agentes.
    const creditsByFirm = new Map<number, Map<string, number>>();
    const agentsByFirm = new Map<number, number[]>();
    for (let i = 0; i < this.agents.count; i += 1) {
      if (this.agents.employment[i] !== EMPLOYMENT.private) continue;
      const employer = this.agents.employer[i] ?? -1;
      if (employer < 0) continue;
      const perWorker = perWorkerByFirm.get(employer) ?? 0;
      if (perWorker <= 0) continue;
      const region = REGIONS[this.agents.regionIndex[i] ?? 0];
      if (!region) continue;
      const tier = this.agents.premium[i] === 1 ? 'premium' : 'free';
      let credits = creditsByFirm.get(employer);
      if (!credits) {
        credits = new Map<string, number>();
        creditsByFirm.set(employer, credits);
      }
      const key = `${region.id}:${tier}`;
      credits.set(key, (credits.get(key) ?? 0) + perWorker);
      let list = agentsByFirm.get(employer);
      if (!list) {
        list = [];
        agentsByFirm.set(employer, list);
      }
      list.push(i);
    }
    for (const [employer, distributed] of distributedByFirm) {
      const firm = this.firmWorld.firms[employer];
      if (!firm || distributed <= 0) continue;
      const lines: { account: string; amount: number }[] = [
        { account: firmAccountId(firm.id), amount: -distributed },
      ];
      for (const [key, amount] of creditsByFirm.get(employer) ?? new Map<string, number>()) {
        const [regionId, tier] = key.split(':') as [string, 'free' | 'premium'];
        if (amount <= 0) continue;
        lines.push({ account: poolAccountId(regionId, tier, 'cup'), amount });
      }
      const total = lines.reduce((acc, line) => acc + line.amount, 0);
      if (total !== 0) {
        this.invariantFailures.push(`nómina de ${firm.id} descuadrada: ${total}`);
        continue;
      }
      const posted = this.#post({
        atMinute,
        currency: 'CUP',
        reason: 'payroll:private',
        lines,
        meta: { firm: firm.id },
      });
      if (!posted) continue;
      const perWorker = perWorkerByFirm.get(employer) ?? 0;
      for (const agent of agentsByFirm.get(employer) ?? []) {
        this.agents.cash[agent] = (this.agents.cash[agent] ?? 0) + perWorker;
        this.agents.incomeToday[agent] = (this.agents.incomeToday[agent] ?? 0) + perWorker;
      }
      this.#invalidateFirm(firm);
      if (this.config.market.payrollTaxBp > 0) {
        const tax = applyRate(distributed, this.config.market.payrollTaxBp);
        const paid = Math.min(tax, this.#firmCash(firm));
        if (paid > 0) {
          this.#post({
            atMinute,
            currency: 'CUP',
            reason: 'tax:payroll',
            lines: [
              { account: firmAccountId(firm.id), amount: -paid },
              { account: SYSTEM_ACCOUNTS.treasury, amount: paid },
            ],
          });
          this.treasury.taxRevenue += paid;
          this.treasury.revenueToday += paid;
          this.#taxRevenueTotal += paid;
          this.#invalidateFirm(firm);
        }
      }
    }
  }

  #payPublicWages(atMinute: number): void {
    let publicWorkers = 0;
    for (let i = 0; i < this.agents.count; i += 1)
      if (this.agents.employment[i] === EMPLOYMENT.public) publicWorkers += 1;
    if (publicWorkers === 0) return;
    const wage = this.config.treasury.publicWageCupDay;
    const required = publicWorkers * wage;
    const available = this.ledger.balance(SYSTEM_ACCOUNTS.treasury);
    const perWorker = available >= required ? wage : Math.floor(available / publicWorkers);
    const distributed = perWorker * publicWorkers;
    if (distributed < required) {
      this.treasury.arrearsPublicWages += required - distributed;
      this.treasury.shortfallDays += 1;
    }
    if (distributed === 0) return;
    const credits = new Map<string, number>();
    for (let i = 0; i < this.agents.count; i += 1) {
      if (this.agents.employment[i] !== EMPLOYMENT.public) continue;
      const region = REGIONS[this.agents.regionIndex[i] ?? 0];
      if (!region) continue;
      const tier = this.agents.premium[i] === 1 ? 'premium' : 'free';
      const key = `${region.id}:${tier}`;
      credits.set(key, (credits.get(key) ?? 0) + perWorker);
    }
    const lines: { account: string; amount: number }[] = [
      { account: SYSTEM_ACCOUNTS.treasury, amount: -distributed },
    ];
    for (const [key, amount] of credits) {
      const [regionId, tier] = key.split(':') as [string, 'free' | 'premium'];
      lines.push({ account: poolAccountId(regionId, tier, 'cup'), amount });
    }
    const posted = this.#post({
      atMinute,
      currency: 'CUP',
      reason: 'payroll:public',
      lines,
      meta: { workers: publicWorkers },
    });
    if (!posted) return;
    for (let i = 0; i < this.agents.count; i += 1) {
      if (this.agents.employment[i] !== EMPLOYMENT.public) continue;
      this.agents.cash[i] = this.agents.cash[i]! + perWorker;
      this.agents.incomeToday[i] = this.agents.incomeToday[i]! + perWorker;
    }
    this.treasury.cash -= distributed;
    this.treasury.spendingToday += distributed;
    this.treasury.publicWagesPaid += distributed;
    this.#publicWagesTotal += distributed;
  }

  #issueInitialLoans(): void {
    if (!this.config.bank.loansEnabled) return;
    const firms = this.firmWorld.firms
      .filter((firm) => firm.active)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (firms.length === 0) return;
    for (const firm of firms) {
      const fundAvailable = this.ledger.balance(SYSTEM_ACCOUNTS.bankLoanFund);
      if (fundAvailable <= 0) break;
      const decision = evaluateLoan({
        // Capacidad estimada con la demanda observada, no con una asignación fija.
        dailyCashFlow: Math.max(0, Math.round(firm.demandEwma * firm.price)),
        existingDebt: firm.loanPrincipal,
        fundAvailable,
        config: this.config.bank,
      });
      if (!decision.approved) {
        this.bank.creditRejected += 1;
        continue;
      }
      const principal = decision.principal;
      const posted = this.#post({
        id: `loan-initial-${firm.id}`,
        atMinute: 0,
        currency: 'CUP',
        reason: 'bank:loan_disbursement',
        lines: [
          { account: SYSTEM_ACCOUNTS.bankLoanFund, amount: -principal },
          { account: firmAccountId(firm.id), amount: principal },
        ],
        meta: { firm: firm.id },
      });
      if (!posted) {
        this.bank.creditBlocked += 1;
        continue;
      }
      const loan = createLoan({
        firmId: firm.id,
        principal,
        rateBpYear: this.config.bank.loanRateBpYear,
        termDays: this.config.bank.loanTermDays,
        atMinute: 0,
      });
      this.bank.loans.set(firm.id, loan);
      this.#syncLoanMirror(firm, loan);
      this.bank.loansIssued += principal;
      this.#invalidateFirm(firm);
    }
    this.bank.loanFund = this.ledger.balance(SYSTEM_ACCOUNTS.bankLoanFund);
    this.#assertLoanBookReconciles();
  }

  #payTransfers(atMinute: number): void {
    if (!this.#shockActive || this.config.shocks.rewardSpikeCupDay <= 0) return;
    let active = 0;
    for (let i = 0; i < this.agents.count; i += 1) if (this.agents.active[i] === 1) active += 1;
    if (active === 0) return;
    const budget = Math.min(
      this.config.shocks.rewardSpikeCupDay,
      this.ledger.balance(SYSTEM_ACCOUNTS.treasury),
    );
    const share = Math.floor(budget / active);
    if (share <= 0) return;
    const credits = new Map<string, number>();
    for (let i = 0; i < this.agents.count; i += 1) {
      if (this.agents.active[i] !== 1) continue;
      const region = REGIONS[this.agents.regionIndex[i] ?? 0];
      if (!region) continue;
      const tier = this.agents.premium[i] === 1 ? 'premium' : 'free';
      const key = `${region.id}:${tier}`;
      credits.set(key, (credits.get(key) ?? 0) + share);
    }
    const lines: { account: string; amount: number }[] = [
      { account: SYSTEM_ACCOUNTS.treasury, amount: -(share * active) },
    ];
    for (const [key, amount] of credits) {
      const [regionId, tier] = key.split(':') as [string, 'free' | 'premium'];
      lines.push({ account: poolAccountId(regionId, tier, 'cup'), amount });
    }
    const posted = this.#post({
      atMinute,
      currency: 'CUP',
      reason: 'treasury:transfer',
      lines,
      meta: { perHousehold: share },
    });
    if (!posted) return;
    for (let i = 0; i < this.agents.count; i += 1) {
      if (this.agents.active[i] !== 1) continue;
      this.agents.cash[i] = (this.agents.cash[i] ?? 0) + share;
      this.agents.incomeToday[i] = (this.agents.incomeToday[i] ?? 0) + share;
    }
    this.treasury.cash -= share * active;
    this.treasury.spendingToday += share * active;
    this.treasury.transfersPaid += share * active;
  }

  #procureBodegaStock(atMinute: number): void {
    const budget = Math.min(
      this.config.treasury.procurementBudgetCupDay,
      this.ledger.balance(SYSTEM_ACCOUNTS.treasury),
    );
    if (budget <= 0) return;
    const foodFirms = activeFirms(this.firmWorld, 'food').filter((firm) => firm.inventory > 0);
    if (foodFirms.length === 0) return;
    const prices = foodFirms.map((firm) =>
      Math.max(
        1,
        Math.round((firm.price * this.config.treasury.procurementPriceBpOfMarket) / 10_000),
      ),
    );
    const maxPrice = Math.max(...prices);
    const inventory = foodFirms.reduce((acc, firm) => acc + Math.max(0, firm.inventory), 0);
    const maxUnits = Math.floor((inventory * this.config.treasury.procurementMaxShareBp) / 10_000);
    // El tope de gasto se calcula con el precio máximo para no exceder el presupuesto.
    const units = Math.min(Math.floor(budget / maxPrice), maxUnits, inventory);
    if (units <= 0) return;
    const weights = foodFirms.map((firm) => Math.floor(firm.inventory));
    const allocations = allocate(units, weights);
    let totalCost = 0;
    let totalUnits = 0;
    const purchases: { firm: Firm; quantity: number; cost: number }[] = [];
    foodFirms.forEach((firm, index) => {
      const quantity = Math.min(firm.inventory, allocations[index] ?? 0);
      if (quantity <= 0) return;
      const cost = quantity * (prices[index] ?? maxPrice);
      if (totalCost + cost > budget) return;
      totalCost += cost;
      totalUnits += quantity;
      purchases.push({ firm, quantity, cost });
    });
    if (totalCost <= 0 || purchases.length === 0) return;
    const lines: { account: string; amount: number }[] = [
      { account: SYSTEM_ACCOUNTS.treasury, amount: -totalCost },
      ...purchases.map((entry) => ({ account: firmAccountId(entry.firm.id), amount: entry.cost })),
    ];
    const posted = this.#post({
      atMinute,
      currency: 'CUP',
      reason: 'procurement:bodega',
      lines,
      meta: { units: totalUnits },
    });
    if (!posted) return;
    for (const entry of purchases) {
      entry.firm.inventory -= entry.quantity;
      entry.firm.salesToday += entry.quantity;
      entry.firm.revenueToday += entry.cost;
      this.#invalidateFirm(entry.firm);
    }
    this.treasury.cash -= totalCost;
    this.treasury.spendingToday += totalCost;
    this.treasury.procurementSpent += totalCost;
    this.treasury.procurementUnits += totalUnits;
    this.bodega.stockFoodUnits += totalUnits;
    this.#procurementTotal += totalCost;
  }

  #householdDay(atMinute: number, demandBp: number): void {
    const market = this.config.market;
    const cfg = this.config.household;
    const sectors = ['food', 'goods', 'services', 'transport'] as SectorId[];
    const spend = new Float64Array(REGION_COUNT * 2 * 5);
    const unitsSold = new Float64Array(REGION_COUNT * 2 * 5);
    const requestedUnits = new Float64Array(REGION_COUNT * 5);
    const soldUnits = new Float64Array(REGION_COUNT * 5);
    const savingsMove = new Float64Array(REGION_COUNT * 2);
    const rentDue = new Float64Array(REGION_COUNT * 2);
    const utilityDue = new Float64Array(REGION_COUNT * 2);
    const availableUnits = new Float64Array(REGION_COUNT * 5);
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      for (const sector of sectors) {
        availableUnits[regionIndex * 5 + SECTOR_INDEX[sector]] = this.#regionStock(
          regionIndex,
          sector,
        ).units;
      }
    }
    const prices = new Map<string, number>();
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      for (const sector of sectors) {
        prices.set(`${regionIndex}:${sector}`, this.#regionPrice(regionIndex, sector));
      }
    }
    const foodNeedBase = (1 + cfg.dependentsPerHousehold) * cfg.foodUnitsPerPersonDay;
    const goodsNeed = Math.max(
      0,
      Math.round((1 + cfg.dependentsPerHousehold) * cfg.goodsUnitsPerPersonDay),
    );
    const servicesNeed = Math.max(
      0,
      Math.round((1 + cfg.dependentsPerHousehold) * cfg.servicesPerPersonDay),
    );
    // Métricas distintas y explícitas: unidades de necesidad no cubiertas y
    // unidades no compradas por falta de existencias en el mercado.
    let foodMissedUnits = 0;
    let foodStockoutUnits = 0;

    for (let i = 0; i < this.agents.count; i += 1) {
      if (this.agents.active[i] !== 1) continue;
      const regionIndex = this.agents.regionIndex[i] ?? 0;
      const tier = this.agents.premium[i] === 1 ? 1 : 0;
      const foodIdx = regionIndex * 5 + SECTOR_INDEX.food;
      const priceFood = prices.get(`${regionIndex}:food`) ?? market.foodPriceCup;
      const need = Math.max(1, Math.round((foodNeedBase * demandBp) / 10_000));
      requestedUnits[foodIdx] = (requestedUnits[foodIdx] ?? 0) + need;
      const pantry = this.agents.pantry[i] ?? 0;
      const consumed = Math.min(pantry, need);
      const leftoverPantry = pantry - consumed;
      const needAfterPantry = need - consumed;
      let cash = this.agents.cash[i] ?? 0;
      const foodPool = poolIndex(regionIndex, tier as 0 | 1, SECTOR_INDEX.food);
      let bought = 0;
      while (bought < needAfterPantry && cash >= priceFood) {
        const remainingStock = availableUnits[foodIdx] ?? 0;
        if (remainingStock <= 0) break;
        const affordable = Math.floor(cash / priceFood);
        const take = Math.min(needAfterPantry - bought, Math.floor(remainingStock), affordable);
        if (take <= 0) break;
        bought += take;
        cash -= take * priceFood;
        spend[foodPool] = (spend[foodPool] ?? 0) + take * priceFood;
        unitsSold[foodPool] = (unitsSold[foodPool] ?? 0) + take;
        availableUnits[foodIdx] = remainingStock - take;
        this.agents.spendToday[i] = (this.agents.spendToday[i] ?? 0) + take * priceFood;
      }
      const foodUnmet = needAfterPantry - bought;
      if (foodUnmet > 0) {
        foodMissedUnits += foodUnmet;
        if ((availableUnits[foodIdx] ?? 0) <= 0) foodStockoutUnits += foodUnmet;
        this.agents.foodMissed[i] = (this.agents.foodMissed[i] ?? 0) + foodUnmet;
        this.agents.skill[i] = Math.max(0, (this.agents.skill[i] ?? 50) - 0.2 * foodUnmet);
      }
      this.agents.pantry[i] = leftoverPantry + bought;

      const rent = market.rentCupDay;
      if (cash >= rent) {
        cash -= rent;
        rentDue[regionIndex * 2 + tier] = (rentDue[regionIndex * 2 + tier] ?? 0) + rent;
        this.agents.spendToday[i] = (this.agents.spendToday[i] ?? 0) + rent;
      } else {
        this.agents.arrears[i] = (this.agents.arrears[i] ?? 0) + rent;
      }
      const utility = market.utilityBillCupDay;
      if (cash >= utility) {
        cash -= utility;
        utilityDue[regionIndex * 2 + tier] = (utilityDue[regionIndex * 2 + tier] ?? 0) + utility;
        this.agents.spendToday[i] = (this.agents.spendToday[i] ?? 0) + utility;
      } else {
        this.agents.arrears[i] = (this.agents.arrears[i] ?? 0) + utility;
      }

      if (this.agents.employment[i] !== EMPLOYMENT.unemployed) {
        const transportIdx = regionIndex * 5 + SECTOR_INDEX.transport;
        requestedUnits[transportIdx] = (requestedUnits[transportIdx] ?? 0) + 1;
        if (cash >= market.transportFareCup && (availableUnits[transportIdx] ?? 0) > 0) {
          cash -= market.transportFareCup;
          const index = poolIndex(regionIndex, tier as 0 | 1, SECTOR_INDEX.transport);
          spend[index] = (spend[index] ?? 0) + market.transportFareCup;
          unitsSold[index] = (unitsSold[index] ?? 0) + 1;
          availableUnits[transportIdx] = (availableUnits[transportIdx] ?? 0) - 1;
          this.agents.spendToday[i] = (this.agents.spendToday[i] ?? 0) + market.transportFareCup;
        }
      }

      const savingsTarget = Math.floor(
        ((this.agents.incomeToday[i] ?? 0) * cfg.savingsRateBp) / 10_000,
      );
      for (const [sector, needUnits] of [
        ['goods', goodsNeed],
        ['services', servicesNeed],
      ] as [SectorId, number][]) {
        if (needUnits <= 0) continue;
        const idx = regionIndex * 5 + SECTOR_INDEX[sector];
        requestedUnits[idx] = (requestedUnits[idx] ?? 0) + needUnits;
        const price = prices.get(`${regionIndex}:${sector}`) ?? 0;
        if (price <= 0) continue;
        const available = availableUnits[idx] ?? 0;
        if (available <= 0) continue;
        const discretionary = Math.max(0, cash - savingsTarget);
        const canBuy = Math.min(needUnits, Math.floor(discretionary / price), available);
        if (canBuy <= 0) continue;
        cash -= canBuy * price;
        const index = poolIndex(regionIndex, tier as 0 | 1, SECTOR_INDEX[sector]);
        spend[index] = (spend[index] ?? 0) + canBuy * price;
        unitsSold[index] = (unitsSold[index] ?? 0) + canBuy;
        availableUnits[idx] = available - canBuy;
        this.agents.spendToday[i] = (this.agents.spendToday[i] ?? 0) + canBuy * price;
      }

      const moveToSavings = Math.min(cash, Math.floor((cash * cfg.savingsRateBp) / 10_000));
      if (moveToSavings > 0) {
        cash -= moveToSavings;
        this.agents.savings[i] = (this.agents.savings[i] ?? 0) + moveToSavings;
        savingsMove[regionIndex * 2 + tier] =
          (savingsMove[regionIndex * 2 + tier] ?? 0) + moveToSavings;
      }
      this.agents.cash[i] = cash;
    }

    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      const regionId = REGIONS[regionIndex]?.id ?? REGIONS[0]!.id;
      for (const tier of [0, 1] as const) {
        const rent = rentDue[regionIndex * 2 + tier] ?? 0;
        const utility = utilityDue[regionIndex * 2 + tier] ?? 0;
        if (rent > 0) {
          const posted = this.#post({
            atMinute,
            currency: 'CUP',
            reason: 'housing:rent',
            lines: [
              {
                account: poolAccountId(regionId, tier === 1 ? 'premium' : 'free', 'cup'),
                amount: -rent,
              },
              { account: SYSTEM_ACCOUNTS.treasury, amount: rent },
            ],
          });
          if (posted) {
            this.treasury.cash += rent;
            this.treasury.revenueToday += rent;
            this.treasury.rentRevenue += rent;
          }
        }
        if (utility > 0) {
          const posted = this.#post({
            atMinute,
            currency: 'CUP',
            reason: 'utility:bill',
            lines: [
              {
                account: poolAccountId(regionId, tier === 1 ? 'premium' : 'free', 'cup'),
                amount: -utility,
              },
              { account: SYSTEM_ACCOUNTS.treasury, amount: utility },
            ],
          });
          if (posted) {
            this.treasury.cash += utility;
            this.treasury.revenueToday += utility;
            this.treasury.utilityRevenue += utility;
          }
        }
      }
    }

    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      for (let tier = 0; tier < 2; tier += 1) {
        for (const sector of sectors) {
          const index = poolIndex(regionIndex, tier as 0 | 1, SECTOR_INDEX[sector]);
          const gross = spend[index] ?? 0;
          const units = unitsSold[index] ?? 0;
          if (gross <= 0 || units <= 0) continue;
          const { firms } = this.#regionStock(regionIndex, sector);
          if (firms.length === 0) continue;
          const tax =
            market.salesTaxBp > 0
              ? Math.floor((gross * market.salesTaxBp) / (10_000 + market.salesTaxBp))
              : 0;
          const net = gross - tax;
          const weights = firms.map((firm) => Math.max(0, Math.floor(firm.inventory)));
          const unitShares = allocate(units, weights);
          const revenueShares = allocate(net, weights);
          const lines: { account: string; amount: number }[] = [
            {
              account: poolAccountId(
                REGIONS[regionIndex]?.id ?? REGIONS[0]!.id,
                tier === 1 ? 'premium' : 'free',
                'cup',
              ),
              amount: -gross,
            },
          ];
          for (const [firmIndex, firm] of firms.entries()) {
            lines.push({ account: firmAccountId(firm.id), amount: revenueShares[firmIndex] ?? 0 });
          }
          if (tax > 0) lines.push({ account: SYSTEM_ACCOUNTS.treasury, amount: tax });
          const posted = this.#post({
            atMinute,
            currency: 'CUP',
            reason: `market:sale:${sector}`,
            lines,
            meta: { region: REGIONS[regionIndex]?.id ?? '', tier, units },
          });
          if (!posted) continue;
          let soldTotal = 0;
          for (const [firmIndex, firm] of firms.entries()) {
            const sold = Math.min(firm.inventory, unitShares[firmIndex] ?? 0);
            if (sold !== (unitShares[firmIndex] ?? 0)) {
              this.invariantFailures.push(
                `venta de ${firm.id} excede inventario: vendido=${sold} asignado=${unitShares[firmIndex] ?? 0}`,
              );
            }
            firm.inventory -= sold;
            firm.salesToday += sold;
            firm.revenueToday += revenueShares[firmIndex] ?? 0;
            soldTotal += sold;
            this.#invalidateFirm(firm);
          }
          if (soldTotal !== units) {
            this.invariantFailures.push(
              `venta regional ${REGIONS[regionIndex]?.id ?? ''}/${sector}: unidades=${units} vendidas=${soldTotal}`,
            );
          }
          soldUnits[regionIndex * 5 + SECTOR_INDEX[sector]] =
            (soldUnits[regionIndex * 5 + SECTOR_INDEX[sector]] ?? 0) + soldTotal;
          if (tax > 0) {
            this.treasury.cash += tax;
            this.treasury.revenueToday += tax;
            this.treasury.taxRevenue += tax;
            this.#taxRevenueTotal += tax;
          }
        }
        const savingsAmount = savingsMove[regionIndex * 2 + tier] ?? 0;
        if (savingsAmount > 0) {
          const regionId = REGIONS[regionIndex]?.id ?? REGIONS[0]!.id;
          const tierName = tier === 1 ? 'premium' : 'free';
          const posted = this.#post({
            atMinute,
            currency: 'CUP',
            reason: 'bank:savings_deposit',
            lines: [
              { account: poolAccountId(regionId, tierName, 'cup'), amount: -savingsAmount },
              { account: poolAccountId(regionId, tierName, 'savings'), amount: savingsAmount },
              { account: SYSTEM_ACCOUNTS.bankReserves, amount: savingsAmount },
              { account: SYSTEM_ACCOUNTS.bankDepositLiability, amount: -savingsAmount },
            ],
          });
          if (!posted) {
            this.invariantFailures.push(
              `depósito de ahorro no publicado en ${regionId}/${tierName}`,
            );
          }
        }
      }
    }

    // La demanda no satisfecha se calcula una sola vez por región y sector y se
    // reparte entre empresas. Antes se sumaba por nivel (free/premium), lo que
    // contaba dos veces la misma demanda regional.
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      const marketState = this.markets[regionIndex];
      if (!marketState) continue;
      for (const sector of sectors) {
        const idx = regionIndex * 5 + SECTOR_INDEX[sector];
        const requested = Math.round(requestedUnits[idx] ?? 0);
        const sold = soldUnits[idx] ?? 0;
        const unmet = Math.max(0, requested - sold);
        marketState.demand.set(sector, requested);
        const firms = firmsInRegion(this.firmWorld, regionIndex, sector).filter(
          (firm) => firm.active,
        );
        if (firms.length === 0) continue;
        const weights = firms.map((firm) => Math.max(1, firm.salesToday));
        const shares = unmet > 0 ? allocate(unmet, weights) : firms.map(() => 0);
        for (const [firmIndex, firm] of firms.entries()) {
          // Asignación, no acumulación: cada empresa recibe su parte una vez.
          firm.unmetDemandToday = shares[firmIndex] ?? 0;
        }
      }
    }
    this.#lastUnmetFoodUnits = foodStockoutUnits;
    this.#lastFoodMissedUnits = foodMissedUnits;
    this.#reconcileHouseholdCash();
  }

  #reconcileHouseholdCash(): void {
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      for (const tier of [0, 1] as const) {
        const agentCash = this.agents.sumCash(regionIndex, tier);
        const ledgerCash = this.ledger.balance(
          poolAccountId(
            REGIONS[regionIndex]?.id ?? REGIONS[0]!.id,
            tier === 1 ? 'premium' : 'free',
            'cup',
          ),
        );
        if (agentCash !== ledgerCash) {
          this.invariantFailures.push(
            `reconciliación efectivo ${REGIONS[regionIndex]?.id}/${tier}: agentes=${agentCash} libro=${ledgerCash}`,
          );
        }
        const agentSavings = this.agents.sumSavings(regionIndex, tier);
        const ledgerSavings = this.ledger.balance(
          poolAccountId(
            REGIONS[regionIndex]?.id ?? REGIONS[0]!.id,
            tier === 1 ? 'premium' : 'free',
            'savings',
          ),
        );
        if (agentSavings !== ledgerSavings) {
          this.invariantFailures.push(
            `reconciliación ahorro ${REGIONS[regionIndex]?.id}/${tier}: agentes=${agentSavings} libro=${ledgerSavings}`,
          );
        }
      }
    }
  }

  #chargeFirmOverheads(atMinute: number): void {
    const overhead = this.config.market.utilityBillCupDay;
    const maintenance = (firm: Firm): number =>
      Math.floor((firm.capital * this.config.firm.maintenanceBpDay) / 10_000);
    for (const firm of this.firmWorld.firms) {
      if (!firm.active) continue;
      const requested = overhead + maintenance(firm);
      const cash = this.#firmCash(firm);
      const paid = Math.min(cash, requested);
      if (paid > 0) {
        this.#post({
          atMinute,
          currency: 'CUP',
          reason: 'firm:overheads',
          lines: [
            { account: firmAccountId(firm.id), amount: -paid },
            { account: SYSTEM_ACCOUNTS.treasury, amount: paid },
          ],
          meta: { firm: firm.id },
        });
        this.treasury.cash += paid;
        this.treasury.revenueToday += paid;
        firm.costToday += paid;
        this.#invalidateFirm(firm);
      }
      if (paid < requested) {
        firm.arrears += requested - paid;
        firm.distressDays = (firm.distressDays ?? 0) + 1;
      }
    }
  }

  #collectProfitTax(atMinute: number): void {
    if (this.config.market.profitTaxBp <= 0) return;
    for (const firm of this.firmWorld.firms) {
      if (!firm.active) continue;
      const profit = firm.revenueToday - firm.costToday;
      firm.profitToday = profit;
      if (profit <= 0) continue;
      const tax = applyRate(profit, this.config.market.profitTaxBp);
      const cash = this.#firmCash(firm);
      const paid = Math.min(tax, cash);
      if (paid <= 0) continue;
      this.#post({
        atMinute,
        currency: 'CUP',
        reason: 'tax:profit',
        lines: [
          { account: firmAccountId(firm.id), amount: -paid },
          { account: SYSTEM_ACCOUNTS.treasury, amount: paid },
        ],
      });
      this.treasury.cash += paid;
      this.treasury.revenueToday += paid;
      this.treasury.taxRevenue += paid;
      this.#taxRevenueTotal += paid;
      this.#invalidateFirm(firm);
    }
  }

  #serviceBank(atMinute: number): void {
    this.bank.deposits = this.agents.sumSavings();
    this.bank.reserves = this.ledger.balance(SYSTEM_ACCOUNTS.bankReserves);
    this.bank.loanFund = this.ledger.balance(SYSTEM_ACCOUNTS.bankLoanFund);
    this.bank.lastLiquidityRatioBp = liquidityRatioBp(this.bank);
    for (const loan of this.bank.loans.values()) {
      if (loan.status === 'repaid' || loan.status === 'written_off') continue;
      const firm = this.firmWorld.firms.find((entry) => entry.id === loan.firmId);
      if (!firm) continue;
      accrueLoanInterest(loan);
      const cash = this.#firmCash(firm);
      // Se liquida sobre una copia: si el asiento no se publica, el préstamo no cambia.
      const draft: Loan = { ...loan };
      const settlement = settleLoan(draft, cash, 30);
      if (settlement.paid > 0) {
        const posted = this.#post({
          atMinute,
          currency: 'CUP',
          reason: 'bank:loan_repayment',
          lines: [
            { account: firmAccountId(firm.id), amount: -settlement.paid },
            { account: SYSTEM_ACCOUNTS.bankLoanFund, amount: settlement.principalPaid },
            { account: SYSTEM_ACCOUNTS.bankIncome, amount: settlement.interestPaid },
          ],
          meta: { firm: firm.id, shortfall: settlement.shortfall },
        });
        if (!posted) {
          this.invariantFailures.push(`pago de préstamo no publicado: ${firm.id}`);
          continue;
        }
        this.#invalidateFirm(firm);
        this.bank.loansRepaid += settlement.principalPaid;
        this.bank.interestCollected += settlement.interestPaid;
        this.bank.income += settlement.interestPaid;
      }
      Object.assign(loan, draft);
      if (loan.status === 'defaulted' && loan.defaultedAtMinute === null)
        loan.defaultedAtMinute = atMinute;
      this.#syncLoanMirror(firm, loan);
      const writeOffDue =
        loan.status === 'defaulted' &&
        loan.defaultedAtMinute !== null &&
        atMinute - loan.defaultedAtMinute >= this.config.bank.writeOffGraceDays * 1440;
      if (writeOffDue) {
        const lost = loan.outstanding + loan.interestAccrued + loan.arrears;
        if (lost > 0) {
          const posted = this.#post({
            atMinute,
            currency: 'CUP',
            reason: 'bank:loan_writeoff',
            lines: [
              { account: SYSTEM_ACCOUNTS.bankLoans, amount: -lost },
              { account: SYSTEM_ACCOUNTS.bankIncome, amount: lost },
            ],
            meta: { firm: firm.id },
          });
          if (posted) {
            writeOffLoan(loan, this.bank);
            this.#syncLoanMirror(firm, loan);
          }
        }
      }
    }
    this.bank.loanFund = this.ledger.balance(SYSTEM_ACCOUNTS.bankLoanFund);
    this.bank.deposits = this.agents.sumSavings();
    this.bank.lastLiquidityRatioBp = liquidityRatioBp(this.bank);
    this.#assertLoanBookReconciles();
  }

  #processRemittances(startMinute: number, endMinute: number, _shocks: DynamicShock): void {
    const cfg = this.config.remittance;
    const windows = claimWindows(startMinute, endMinute, cfg.cycleMinutes, cfg.windowMinutes);
    if (windows.length === 0) return;
    let budget = this.ledger.balance(SYSTEM_ACCOUNTS.remittanceBudget);
    if (budget <= 0) {
      this.remittances.budgetExhausted = true;
      return;
    }
    const amount = effectiveRemittance(
      cfg.amountCup,
      this.config.shocks.remittanceMultiplierBp,
      budget,
    );
    if (amount <= 0) return;

    // Fase 1: decidir y reservar presupuesto, sin tocar saldos.
    const plan = new Map<number, number>();
    let planned = 0;
    for (const window of windows) {
      this.remittances.cycleIndex = window.cycle;
      this.remittances.issuedAtMinute = window.startMinute;
      this.remittances.expiresAtMinute = window.endMinute;
      this.remittances.claimedThisCycle = 0;
      for (let i = 0; i < this.agents.count; i += 1) {
        if (this.agents.active[i] !== 1) continue;
        if (!this.#rngRemittances.chanceBp(cfg.claimProbabilityBp)) continue;
        const household = this.agents.householdId[i] ?? i;
        const key = remittanceKey(household, window.cycle);
        if (this.remittanceClaims.has(key)) {
          this.#duplicateClaimsBlocked += 1;
          continue;
        }
        if (budget < amount) break;
        this.remittanceClaims.set(key, true);
        plan.set(i, (plan.get(i) ?? 0) + amount);
        planned += amount;
        budget -= amount;
        this.remittances.claimedThisCycle += 1;
      }
    }
    if (planned <= 0) {
      this.remittances.budgetRemaining = budget;
      return;
    }

    // Fase 2: publicar los asientos por lote antes de acreditar a los hogares.
    const credits = new Map<string, number>();
    for (const [index, value] of plan) {
      const region = REGIONS[this.agents.regionIndex[index] ?? 0];
      if (!region) continue;
      const tier = this.agents.premium[index] === 1 ? 'premium' : 'free';
      const key = `${region.id}:${tier}`;
      credits.set(key, (credits.get(key) ?? 0) + value);
    }
    let postedTotal = 0;
    for (const [key, total] of credits) {
      const [regionId, tier] = key.split(':') as [string, 'free' | 'premium'];
      const posted = this.#post({
        atMinute: endMinute,
        currency: 'CUP',
        reason: 'remittance:credit',
        lines: [
          { account: SYSTEM_ACCOUNTS.remittanceBudget, amount: -total },
          { account: poolAccountId(regionId, tier, 'cup'), amount: total },
        ],
        meta: { cycle: this.remittances.cycleIndex },
      });
      if (!posted) {
        this.invariantFailures.push(`remesa no publicada para ${regionId}/${tier}`);
        continue;
      }
      postedTotal += total;
    }
    if (postedTotal !== planned) {
      this.invariantFailures.push(`remesas planificadas=${planned} publicadas=${postedTotal}`);
    }

    // Fase 3: acreditar exactamente lo publicado.
    let credited = 0;
    for (const [index, value] of plan) {
      if (credited + value > postedTotal) break;
      this.agents.cash[index] = (this.agents.cash[index] ?? 0) + value;
      this.agents.incomeToday[index] = (this.agents.incomeToday[index] ?? 0) + value;
      this.agents.lastRemittanceCycle[index] = this.remittances.cycleIndex;
      credited += value;
    }
    this.remittances.totalPaid += credited;
    this.#remittanceTotal += credited;
    const remaining = this.ledger.balance(SYSTEM_ACCOUNTS.remittanceBudget);
    this.remittances.budgetRemaining = Math.max(0, remaining);
    this.remittances.budgetExhausted = remaining <= 0;
    this.#reconcileHouseholdCash();
  }

  #deliverBodega(startMinute: number, endMinute: number): void {
    if (this.clock.dayIndex % 7 !== 0) return;
    const week = Math.floor(this.clock.dayIndex / 7);
    void startMinute;
    const price = this.config.market.bodegaBasketPriceCup;
    const units = this.config.market.bodegaBasketFoodUnits;
    if (price <= 0 || units <= 0) return;
    // Fase 1: resolver elegibilidad y stock disponible sin mutar nada.
    const claims: {
      agent: number;
      household: number;
      regionId: string;
      tier: 'free' | 'premium';
    }[] = [];
    let stock = this.bodega.stockFoodUnits;
    for (let i = 0; i < this.agents.count; i += 1) {
      if (this.agents.active[i] !== 1) continue;
      const household = this.agents.householdId[i] ?? i;
      if (this.bodega.collectedByHousehold.get(household) === week) {
        this.bodega.rejectedDuplicates += 1;
        this.#bodegaDuplicates += 1;
        continue;
      }
      if ((this.agents.cash[i] ?? 0) < price) continue;
      if (stock < units) {
        this.bodega.rejectedNoStock += 1;
        continue;
      }
      const region = REGIONS[this.agents.regionIndex[i] ?? 0];
      if (!region) continue;
      claims.push({
        agent: i,
        household,
        regionId: region.id,
        tier: this.agents.premium[i] === 1 ? 'premium' : 'free',
      });
      stock -= units;
    }
    if (claims.length === 0) {
      this.bodega.deliveredThisWeek = 0;
      return;
    }
    // Fase 2: cobrar por lotes antes de entregar.
    const credits = new Map<string, number>();
    for (const claim of claims) {
      const key = `${claim.regionId}:${claim.tier}`;
      credits.set(key, (credits.get(key) ?? 0) + price);
    }
    let postedTotal = 0;
    for (const [key, total] of credits) {
      const [regionId, tier] = key.split(':') as [string, 'free' | 'premium'];
      const posted = this.#post({
        atMinute: endMinute,
        currency: 'CUP',
        reason: 'bodega:basket_sale',
        lines: [
          { account: poolAccountId(regionId, tier, 'cup'), amount: -total },
          { account: SYSTEM_ACCOUNTS.treasury, amount: total },
        ],
        meta: { week },
      });
      if (!posted) continue;
      postedTotal += total;
      this.treasury.cash += total;
      this.treasury.revenueToday += total;
      this.treasury.bodegaRevenue += total;
    }
    // Fase 3: entregar solo lo cobrado.
    let delivered = 0;
    let charged = 0;
    for (const claim of claims) {
      if (charged + price > postedTotal) break;
      this.agents.cash[claim.agent] = (this.agents.cash[claim.agent] ?? 0) - price;
      this.agents.pantry[claim.agent] = (this.agents.pantry[claim.agent] ?? 0) + units;
      this.agents.lastBodegaWeek[claim.agent] = week;
      this.bodega.collectedByHousehold.set(claim.household, week);
      this.bodega.stockFoodUnits -= units;
      charged += price;
      delivered += 1;
    }
    this.bodega.deliveredThisWeek = delivered;
    this.#reconcileHouseholdCash();
  }

  #processPremium(atMinute: number): void {
    if (!this.config.exchange.enabled) return;
    const day = this.clock.dayIndex;
    if (day % 30 !== 0) return;
    this.#cuprCapRemaining = this.config.exchange.perCycleCapCupr;
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      const agents: number[] = [];
      const nems: number[] = [];
      for (let i = 0; i < this.agents.count; i += 1) {
        if (this.agents.active[i] !== 1 || this.agents.premium[i] !== 1) continue;
        if (this.agents.regionIndex[i] !== regionIndex) continue;
        agents.push(i);
        nems.push(this.agents.nem[i] ?? 0);
      }
      if (agents.length === 0) continue;
      const settlement = settlePremiumConversion({
        nems,
        rateCup: this.config.exchange.nemToCuprRateCup,
        spreadBp: this.config.exchange.spreadBp,
        perCycleCapCupr: this.#cuprCapRemaining,
        shareBp: 1_000,
      });
      if (settlement.nemSpent <= 0 || settlement.netCupr <= 0) continue;
      const regionId = REGIONS[regionIndex]?.id ?? REGIONS[0]!.id;
      const nemPool = poolAccountId(regionId, 'premium', 'nem');
      if (this.ledger.balance(nemPool) < settlement.nemSpent) {
        this.invariantFailures.push(`NEM insuficiente en lote ${regionId}`);
        continue;
      }
      // Los totales del libro son exactamente los repartidos a los agentes.
      const nemPosted = this.#post({
        atMinute,
        currency: 'NEM',
        reason: 'exchange:nem_destroyed',
        lines: [
          { account: nemPool, amount: -settlement.nemSpent },
          { account: SYSTEM_ACCOUNTS.nemIssued, amount: settlement.nemSpent },
        ],
        meta: { agents: agents.length, capped: settlement.capped },
      });
      if (!nemPosted) continue;
      const cuprPool = poolAccountId(regionId, 'premium', 'cupr');
      const cuprPosted = this.#post({
        atMinute,
        currency: 'CUPR',
        reason: 'exchange:cupr_issued',
        lines: [
          { account: SYSTEM_ACCOUNTS.cuprIssued, amount: -settlement.netCupr },
          { account: cuprPool, amount: settlement.netCupr },
        ],
        meta: { agents: agents.length },
      });
      if (!cuprPosted) {
        this.invariantFailures.push(`emisión CUP-R no publicada en ${regionId} tras destruir NEM`);
        continue;
      }
      for (let index = 0; index < agents.length; index += 1) {
        const agent = agents[index]!;
        this.agents.nem[agent] = Math.max(
          0,
          (this.agents.nem[agent] ?? 0) - (settlement.nemDebits[index] ?? 0),
        );
        this.agents.cupr[agent] =
          (this.agents.cupr[agent] ?? 0) + (settlement.cuprCredits[index] ?? 0);
      }
      this.#cuprConverted += settlement.netCupr;
      this.#cuprCapRemaining = Math.max(0, this.#cuprCapRemaining - settlement.netCupr);

      // Gasto cosmético: solo categorías permitidas, sin tocar CUP.
      const balances = agents.map((agent) => this.agents.cupr[agent] ?? 0);
      const cosmetic = settleCuprSpend(balances, Math.floor(settlement.netCupr / 2));
      if (cosmetic.spent > 0) {
        const posted = this.#post({
          atMinute,
          currency: 'CUPR',
          reason: 'premium:cosmetic_purchase',
          lines: [
            { account: cuprPool, amount: -cosmetic.spent },
            { account: SYSTEM_ACCOUNTS.cuprSink, amount: cosmetic.spent },
          ],
        });
        if (posted) {
          this.#cuprSpent += cosmetic.spent;
          for (let index = 0; index < agents.length; index += 1) {
            const agent = agents[index]!;
            this.agents.cupr[agent] = Math.max(
              0,
              (this.agents.cupr[agent] ?? 0) - (cosmetic.debits[index] ?? 0),
            );
          }
        }
      }
    }
    if (this.config.shocks.cupRLeakAttempt) {
      try {
        rejectCuprToCup();
      } catch {
        this.#cupRLeakBlocked += 1;
      }
      const attempt = this.ledger.tryPost({
        atMinute,
        currency: 'CUPR',
        reason: 'attack:cupr_to_cup',
        lines: [
          { account: poolAccountId(REGIONS[0]!.id, 'premium', 'cupr'), amount: -1 },
          { account: SYSTEM_ACCOUNTS.cupIssued, amount: 1 },
        ],
      });
      if (!attempt) this.#cupRLeakBlocked += 1;
      this.#exchangeRejections += 1;
    }
    this.#syncFirmCashCache();
  }

  #applyBankRun(atMinute: number): void {
    const bp = this.config.shocks.bankRunBp;
    if (bp <= 0 || !this.#shockActive) return;
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      for (const tier of ['free', 'premium'] as const) {
        const regionId = REGIONS[regionIndex]?.id ?? REGIONS[0]!.id;
        const savings = this.ledger.balance(poolAccountId(regionId, tier, 'savings'));
        const reserves = this.ledger.balance(SYSTEM_ACCOUNTS.bankReserves);
        const withdraw = Math.min(Math.floor((savings * bp) / 10_000), reserves);
        if (withdraw <= 0) continue;
        const posted = this.#post({
          atMinute,
          currency: 'CUP',
          reason: 'bank:run_withdrawal',
          lines: [
            { account: poolAccountId(regionId, tier, 'savings'), amount: -withdraw },
            { account: poolAccountId(regionId, tier, 'cup'), amount: withdraw },
            { account: SYSTEM_ACCOUNTS.bankReserves, amount: -withdraw },
            { account: SYSTEM_ACCOUNTS.bankDepositLiability, amount: withdraw },
          ],
        });
        if (!posted) continue;
        let remaining = withdraw;
        for (let i = 0; i < this.agents.count && remaining > 0; i += 1) {
          if (this.agents.regionIndex[i] !== regionIndex) continue;
          if ((this.agents.premium[i] === 1 ? 'premium' : 'free') !== tier) continue;
          const available = Math.min(this.agents.savings[i] ?? 0, remaining);
          if (available <= 0) continue;
          this.agents.savings[i] = (this.agents.savings[i] ?? 0) - available;
          this.agents.cash[i] = (this.agents.cash[i] ?? 0) + available;
          remaining -= available;
        }
      }
    }
    this.bank.deposits = this.agents.sumSavings();
    this.#reconcileHouseholdCash();
  }

  #evaluateBankruptcies(atMinute: number): void {
    for (const firm of this.firmWorld.firms) {
      if (!firm.active) continue;
      const cash = this.#firmCash(firm);
      if (
        firm.distressDays >= 7 &&
        cash <= 0 &&
        firm.arrears > this.config.firm.privateWageCupDay * Math.max(1, firm.workers)
      ) {
        this.#bankruptFirm(firm, atMinute);
      }
    }
  }

  #updatePrices(shocks: DynamicShock): void {
    for (const firm of this.firmWorld.firms) {
      if (!firm.active) continue;
      const observedDemand = Math.max(0, firm.salesToday + firm.unmetDemandToday);
      firm.demandEwma = Math.max(1, Math.round(firm.demandEwma * 0.8 + observedDemand * 0.2));
      const demand = Math.max(1, observedDemand);
      // La cobertura incluye lo producido hoy: el inventario de cierre no refleja la oferta del día.
      // `inventory` ya incluye la producción de hoy: no se suma dos veces.
      const coverage = firm.inventory / demand;
      const targetCoverage = this.config.firm.targetCoverageDays;
      const elasticity = this.config.market.scarcityElasticityBp / 10_000;
      const scarcity = Math.min(
        4,
        Math.max(0.6, (targetCoverage / Math.max(0.25, coverage)) ** (elasticity / 2)),
      );
      const costAnchor = Math.max(1, firm.unitCost);
      const anchor = Math.max(
        1,
        Math.round(
          costAnchor * (1 + this.config.firm.targetMarginBp / 10_000 + shocks.collusionBp / 10_000),
        ),
      );
      let target = Math.min(anchor * 6, Math.max(1, Math.round(anchor * scarcity)));
      if (this.config.shocks.hoardingBp > 0 && this.#shockActive) {
        target = Math.round((target * (10_000 + this.config.shocks.hoardingBp)) / 10_000);
      }
      const smoothing = this.config.firm.priceAdjustmentBp / 10_000;
      const stepped = Math.round(firm.price + (target - firm.price) * smoothing);
      // Guardia anti-espiral: ningún precio cambia más de X bp en un día.
      const maxStep = Math.max(
        1,
        Math.floor((firm.price * this.config.firm.maxDailyPriceChangeBp) / 10_000),
      );
      firm.price = Math.max(
        1,
        Math.min(firm.price + maxStep, Math.max(firm.price - maxStep, stepped)),
      );
    }
  }

  #applyBcnPolicy(atMinute: number): void {
    const cpiValue = this.#cpi();
    const prices = this.#prices();
    const annualized =
      this.series.length === 0
        ? 0
        : Math.round(
            ((cpiValue / (this.series[this.series.length - 1]?.cpi ?? cpiValue)) ** 365 - 1) *
              10_000,
          );
    if (
      annualized > this.config.centralBank.inflationBreakerBpYear / 30 &&
      Math.abs(annualized) > 500
    ) {
      const alert = `inflación diaria anualizada ${annualized} bp supera el circuit breaker`;
      if (!this.bcnAlerts.includes(alert)) this.bcnAlerts.push(alert);
    }
    const requested = this.config.centralBank.maxIssueCupDay;
    if (requested <= 0) return;
    if (this.treasury.cash > this.config.treasury.publicWageCupDay * 30) return;
    const amount = Math.min(requested, Math.max(0, this.config.centralBank.maxIssueCupDay));
    if (amount <= 0) return;
    const posted = this.#post({
      atMinute,
      currency: 'CUP',
      reason: 'bcn:authorized_issuance',
      lines: [
        { account: SYSTEM_ACCOUNTS.cupIssued, amount: -amount },
        { account: SYSTEM_ACCOUNTS.treasury, amount },
      ],
    });
    if (posted) {
      this.treasury.cash += amount;
      this.bcnIssuedTotal.value += amount;
    }
    void prices;
  }

  #cpi(): number {
    return cpi(this.#prices(), this.#baseCpiPrices);
  }

  #recordSnapshot(day: number, minute: number): void {
    const prices = this.#prices();
    const cpiValue = cpi(prices, this.#baseCpiPrices);
    const previous = this.series[this.series.length - 1];
    const inflationBpYear = previous
      ? Math.round(((cpiValue / previous.cpi) ** 365 - 1) * 10_000)
      : 0;
    const householdCash = this.agents.sumCash();
    const householdSavings = this.agents.sumSavings();
    const firmCash = this.firmWorld.firms.reduce(
      (acc, firm) => acc + Math.max(0, this.#firmCash(firm)),
      0,
    );
    const m1 = householdCash + firmCash;
    const m2 = m1 + householdSavings;
    const employedPrivate = countEmployment(this.agents, EMPLOYMENT.private);
    const employedPublic = countEmployment(this.agents, EMPLOYMENT.public);
    const laborForce = this.agents.laborForceCount();
    // Solo cuentan los ocupados que siguen en la fuerza laboral (ver employedCount).
    const employed = this.agents.employedCount();
    const unemploymentBp =
      laborForce === 0 ? 0 : Math.round(((laborForce - employed) * 10_000) / laborForce);
    const incomes = this.agents.incomeValues();
    const consumption = this.agents.consumptionValues();
    const cashValues = this.agents.cashValues();
    const premiumCash = this.agents
      .cashValues(false)
      .filter((_, index) => this.agents.premium[index] === 1);
    const freeCash = cashValuesForTier(this.agents, 0);
    const foodPrices = this.markets
      .map((market) => market.price.get('food') ?? 0)
      .filter((value) => value > 0);
    const coverageDays = this.markets
      .map((market) => {
        const demand = market.demand.get('food') ?? 0;
        if (demand <= 0) return null;
        const stock = market.stock.get('food') ?? 0;
        // La cobertura no vuelve a sumar la producción: ya está en el inventario.
        return stock / Math.max(1, demand);
      })
      .filter((value): value is number => value !== null);
    const sourceSink = this.#sourceSink();
    const firmProfits = this.firmWorld.firms
      .filter((firm) => firm.active)
      .reduce((acc, firm) => acc + (firm.revenueToday - firm.costToday), 0);
    const revenues = activeFirms(this.firmWorld).map((firm) => Math.max(0, firm.revenueToday));
    const totalRevenue = revenues.reduce((acc, value) => acc + value, 0);
    const shares = totalRevenue > 0 ? revenues.map((value) => value / totalRevenue) : [];
    const hhi =
      shares.length === 0
        ? null
        : Math.max(
            0,
            (shares.reduce((acc, share) => acc + share * share, 0) - 1 / shares.length) /
              (1 - 1 / shares.length),
          );
    const reconciles = this.#checkReconciliation();
    this.series.push({
      day,
      minute,
      dateHavana: this.clock.formatHavana(),
      cpi: cpiValue,
      inflationBpYear,
      foodPrice: prices.food,
      goodsPrice: prices.goods,
      materialsPrice: prices.materials ?? this.config.market.materialsPriceCup,
      servicesPrice: prices.services,
      transportFare: prices.transport,
      m1,
      m2,
      issuedNet: -this.ledger.balance(SYSTEM_ACCOUNTS.cupIssued),
      householdCash,
      householdSavings,
      firmCash,
      treasuryCash: this.treasury.cash,
      bankReserves: this.ledger.balance(SYSTEM_ACCOUNTS.bankReserves),
      bankLoanFund: this.ledger.balance(SYSTEM_ACCOUNTS.bankLoanFund),
      bankDeposits: householdSavings,
      bankLiquidityBp: liquidityRatioBp(this.bank),
      bankLoans: totalOutstanding(this.bank),
      bankNplBp: portfolioAtRiskBp(this.bank),
      bankWriteOffs: this.bank.writeOffs,
      treasuryRevenue: this.treasury.revenueToday,
      treasurySpending: this.treasury.spendingToday,
      treasuryArrears: this.treasury.arrearsPublicWages,
      taxRevenue: this.treasury.taxRevenue,
      publicWagesPaid: this.treasury.publicWagesPaid,
      procurementSpent: this.treasury.procurementSpent,
      remittancePaid: this.#remittanceTotal,
      remittanceBudgetRemaining: this.remittances.budgetRemaining,
      bodegaDelivered: this.bodega.deliveredThisWeek,
      bodegaRejectedDuplicates: this.#bodegaDuplicates,
      bodegaStock: this.bodega.stockFoodUnits,
      unemploymentBp,
      laborForce,
      employedPrivate,
      employedPublic,
      medianIncome: Math.round(median(incomes)),
      meanIncome: Math.round(mean(incomes)),
      gini: gini(cashValues),
      foodMissedUnits: this.#lastFoodMissedUnits,
      unmetFoodUnits: this.#lastUnmetFoodUnits,
      firmActive: this.firmWorld.firms.filter((firm) => firm.active).length,
      firmBankrupt: this.#bankruptcyCount,
      firmProfit: firmProfits,
      firmHhi: hhi,
      priceCv: priceDispersion(foodPrices),
      minCoverageDays: coverageDays.length === 0 ? 7 : Math.min(...coverageDays),
      minEnergyCoverageBp: Math.round(
        Math.min(...this.energy.map((region) => region.coverage)) * 10_000,
      ),
      nemHeld: this.agents.nem.reduce((acc, value) => acc + value, 0),
      cuprConverted: this.#cuprConverted,
      cuprSpent: this.#cuprSpent,
      premiumMedianCash: Math.round(median(premiumCash)),
      freeMedianCash: Math.round(median(freeCash)),
      sourcesCup: sourceSink.sources,
      sinksCup: sourceSink.sinks,
      velocityBp:
        m1 <= 0
          ? 0
          : Math.round((consumption.reduce((acc, value) => acc + value, 0) * 365 * 10_000) / m1),
      exchangeRejections: this.#exchangeRejections,
      cupRLeakBlocked: this.#cupRLeakBlocked,
      duplicateClaimsBlocked: this.#duplicateClaimsBlocked,
      reconciles,
    });
    if (!reconciles) this.invariantFailures.push(`conciliación de hogares falló en el día ${day}`);
    if (!this.ledger.isBalanced())
      this.invariantFailures.push(`libro descuadrado en el día ${day}`);
  }

  #sourceSink(): { sources: number; sinks: number } {
    let sources = 0;
    let sinks = 0;
    for (const [reason, amount] of this.ledger.flowsByReason(SYSTEM_ACCOUNTS.cupIssued)) {
      if (amount < 0) sources += -amount;
      else sinks += amount;
      void reason;
    }
    return { sources, sinks };
  }

  /** Cartera del banco contra los espejos de las empresas; falla ruidosamente. */
  #assertLoanBookReconciles(): void {
    let book = 0n;
    let mirrors = 0n;
    for (const loan of this.bank.loans.values()) {
      if (loan.status === 'repaid' || loan.status === 'written_off') continue;
      book += BigInt(loan.outstanding);
    }
    for (const firm of this.firmWorld.firms) mirrors += BigInt(firm.loanPrincipal);
    if (book !== mirrors) {
      this.invariantFailures.push(`cartera del banco=${book} espejos de empresas=${mirrors}`);
    }
  }

  #syncLoanMirror(firm: Firm, loan: Loan): void {
    firm.loanPrincipal = loan.outstanding;
    firm.loanInterestAccrued = loan.interestAccrued;
    firm.loanArrears = loan.arrears;
  }

  #checkReconciliation(): boolean {
    for (let regionIndex = 0; regionIndex < REGION_COUNT; regionIndex += 1) {
      for (const tier of [0, 1] as const) {
        const regionId = REGIONS[regionIndex]?.id ?? REGIONS[0]!.id;
        if (
          this.agents.sumCash(regionIndex, tier) !==
          this.ledger.balance(poolAccountId(regionId, tier === 1 ? 'premium' : 'free', 'cup'))
        )
          return false;
        if (
          this.agents.sumSavings(regionIndex, tier) !==
          this.ledger.balance(poolAccountId(regionId, tier === 1 ? 'premium' : 'free', 'savings'))
        )
          return false;
        if (
          this.agents.sumNem(regionIndex, tier) !==
          this.ledger.balance(poolAccountId(regionId, tier === 1 ? 'premium' : 'free', 'nem'))
        )
          return false;
        if (
          this.agents.sumCupr(regionIndex, tier) !==
          this.ledger.balance(poolAccountId(regionId, tier === 1 ? 'premium' : 'free', 'cupr'))
        )
          return false;
      }
    }
    return true;
  }

  // ---------------------------------------------------------------- resumen

  summarize(runtimeMs: number): ScenarioSummary {
    const first = this.series[0];
    const last = this.series[this.series.length - 1];
    if (!first || !last) throw new Error('no hay métricas para resumir');
    // El arranque se excluye del cálculo anualizado: es un ajuste de nivel inicial,
    // no una tendencia. Para horizontes cortos se usa el 10 % de la serie.
    const warmupDay = this.config.days >= 90 ? 30 : Math.max(1, Math.floor(this.config.days * 0.1));
    const warmup = this.series.find((snapshot) => snapshot.day >= warmupDay) ?? first;
    const observedDays = Math.max(1, last.day - warmup.day);
    const annualInflationBp = Math.round(
      ((last.cpi / warmup.cpi) ** (365 / observedDays) - 1) * 10_000,
    );
    const warmupInflationBp = Math.round((warmup.cpi / first.cpi - 1) * 10_000);
    const years = Math.max(1 / 365, this.config.days / 365);
    const m1GrowthBpYear =
      first.m1 <= 0 ? 0 : Math.round(((last.m1 / first.m1) ** (1 / years) - 1) * 10_000);
    const monthly = this.series
      .filter((snapshot) => snapshot.day % 30 === 29)
      .map((snapshot) => snapshot.inflationBpYear);
    const giniValues = this.series
      .map((snapshot) => snapshot.gini)
      .filter((value): value is number => value !== null);
    const avg = (values: readonly number[]): number =>
      values.length === 0 ? 0 : values.reduce((acc, value) => acc + value, 0) / values.length;
    const publicWorkers = Math.max(1, countEmployment(this.agents, EMPLOYMENT.public));
    const dailyPublicWage = this.config.treasury.publicWageCupDay * publicWorkers;
    const treasuryCoverage = Math.floor(this.treasury.cash / Math.max(1, dailyPublicWage));
    const premiumMedian = last.premiumMedianCash;
    const freeMedian = last.freeMedianCash;
    const premiumCount = this.agents.premium.reduce(
      (acc: number, value) => acc + (value === 1 ? 1 : 0),
      0,
    );
    const premiumCupAdvantageBp =
      freeMedian <= 0 || premiumCount < 200
        ? null
        : Math.round(((premiumMedian - freeMedian) * 10_000) / freeMedian);
    const findings = this.#findings(
      last,
      annualInflationBp,
      treasuryCoverage,
      premiumCupAdvantageBp,
    );
    return {
      scenarioId: this.config.scenarioId,
      seed: this.config.seed,
      days: this.config.days,
      households: this.config.household.households,
      startCpi: first.cpi,
      endCpi: last.cpi,
      annualInflationBp,
      warmupInflationBp,
      maxMonthlyInflationBp:
        monthly.length === 0 ? annualInflationBp : Math.max(...monthly.map(Math.abs)),
      m1Start: first.m1,
      m1End: last.m1,
      m1GrowthBpYear,
      issuedNet: last.issuedNet,
      sourcesCup: last.sourcesCup,
      sinksCup: last.sinksCup,
      avgGini: giniValues.length === 0 ? null : avg(giniValues),
      giniEnd: last.gini,
      avgUnemploymentBp: Math.round(avg(this.series.map((snapshot) => snapshot.unemploymentBp))),
      maxUnemploymentBp: Math.max(...this.series.map((snapshot) => snapshot.unemploymentBp)),
      avgMedianIncome: Math.round(avg(this.series.map((snapshot) => snapshot.medianIncome))),
      foodMissedUnits: this.series.reduce((acc, snapshot) => acc + snapshot.foodMissedUnits, 0),
      avgCoverageDays: avg(this.series.map((snapshot) => snapshot.minCoverageDays)),
      minCoverageDays: Math.min(...this.series.map((snapshot) => snapshot.minCoverageDays)),
      minEnergyCoverageBp: Math.min(...this.series.map((snapshot) => snapshot.minEnergyCoverageBp)),
      firmsStart: this.firmWorld.firms.length,
      firmsEnd: this.firmWorld.firms.filter((firm) => firm.active).length,
      bankruptcies: this.#bankruptcyCount,
      firmProfitEnd: last.firmProfit,
      treasuryStart: this.config.treasury.initialCashCup,
      treasuryEnd: this.treasury.cash,
      treasuryArrearsEnd: this.treasury.arrearsPublicWages,
      treasuryCoverageDays: TreasuryNumber(treasuryCoverage),
      taxRevenueTotal: this.#taxRevenueTotal,
      publicWagesTotal: this.#publicWagesTotal,
      procurementTotal: this.#procurementTotal,
      remittanceTotal: this.#remittanceTotal,
      remittanceBudgetLeft: this.remittances.budgetRemaining,
      bankDepositsEnd: last.bankDeposits,
      bankLiquidityBp: last.bankLiquidityBp,
      bankNplBp: last.bankNplBp,
      bankLoansEnd: last.bankLoans,
      bankWriteOffs: this.bank.writeOffs,
      premiumCuprConverted: this.#cuprConverted,
      premiumCuprSpent: this.#cuprSpent,
      premiumCupAdvantageBp,
      findings,
      reconciles: this.invariantFailures.length === 0 && last.reconciles,
      runtimeMs,
    };
  }

  #findings(
    last: DailySnapshot,
    annualInflationBp: number,
    treasuryCoverage: number,
    premiumCupAdvantageBp: number | null,
  ): Finding[] {
    const findings: Finding[] = [];
    const push = (
      code: string,
      severity: Finding['severity'],
      message: string,
      evidence: string,
    ): void => {
      findings.push({ code, severity, message, evidence });
    };
    if (this.invariantFailures.length > 0) {
      push(
        'INVARIANT_FAILURE',
        'critical',
        'Se rompió una invariante contable o de conciliación.',
        this.invariantFailures.slice(0, 5).join(' | '),
      );
    }
    if (annualInflationBp > this.config.centralBank.inflationBreakerBpYear) {
      push(
        'INFLATION_BREAKER',
        'critical',
        'La inflación anualizada supera el límite del BCN.',
        `${annualInflationBp} bp/año`,
      );
    }
    if (treasuryCoverage < 120) {
      push(
        'TREASURY_SHORTFALL',
        'critical',
        'La Tesorería no cubre cuatro meses de nómina pública.',
        `${treasuryCoverage} días de cobertura`,
      );
    }
    if (last.unemploymentBp > 2_500) {
      push(
        'HIGH_UNEMPLOYMENT',
        'warning',
        'El desempleo supera el 25 % de la fuerza laboral.',
        `${last.unemploymentBp} bp`,
      );
    }
    if (last.minCoverageDays < 1) {
      push(
        'FOOD_SCARCITY',
        'critical',
        'La cobertura de alimentos cae por debajo de un día en alguna región.',
        `${last.minCoverageDays.toFixed(2)} días`,
      );
    }
    if (this.bodega.rejectedDuplicates > 0) {
      push(
        'BODEGA_DUPLICATE',
        'warning',
        'Se bloquearon entregas duplicadas de bodega.',
        `${this.bodega.rejectedDuplicates} intentos`,
      );
    }
    if (this.#duplicateClaimsBlocked > 0) {
      push(
        'REMITTANCE_DUPLICATE',
        'info',
        'Se bloquearon cobros duplicados de remesa.',
        `${this.#duplicateClaimsBlocked} intentos`,
      );
    }
    if (this.remittances.budgetExhausted) {
      push(
        'REMITTANCE_BUDGET_EXHAUSTED',
        'warning',
        'El presupuesto externo de remesas se agotó.',
        `${this.remittances.totalPaid} centavos pagados`,
      );
    }
    if (last.gini !== null && last.gini > 0.6) {
      push(
        'WEALTH_CONCENTRATION',
        'warning',
        'La concentración de riqueza supera Gini 0,6.',
        `${last.gini.toFixed(3)}`,
      );
    }
    if (last.bankLiquidityBp < this.config.bank.liquidityBreakerBp) {
      push(
        'BANK_LIQUIDITY',
        'critical',
        'La liquidez del banco cae por debajo del umbral.',
        `${last.bankLiquidityBp} bp`,
      );
    }
    if (last.bankNplBp > 1_000) {
      push('BANK_NPL', 'warning', 'La cartera en riesgo supera el 10 %.', `${last.bankNplBp} bp`);
    }
    if (this.bank.writeOffs > 0) {
      push(
        'BANK_WRITE_OFF',
        'warning',
        'Se castigaron préstamos impagados.',
        `${this.bank.writeOffs} centavos`,
      );
    }
    if (this.#cupRLeakBlocked > 0) {
      push(
        'CUPR_LEAK_BLOCKED',
        'info',
        'Se bloquearon intentos de convertir CUP-R en CUP.',
        `${this.#cupRLeakBlocked} intentos`,
      );
    }
    if (premiumCupAdvantageBp !== null && Math.abs(premiumCupAdvantageBp) > 500) {
      push(
        'PREMIUM_CUP_ADVANTAGE',
        'critical',
        'La mediana de CUP de hogares premium difiere de la gratuita.',
        `${premiumCupAdvantageBp} bp`,
      );
    }
    if (this.#bankruptcyCount > 0) {
      push(
        'FIRM_BANKRUPTCY',
        this.#bankruptcyCount > this.firmWorld.firms.length / 4 ? 'critical' : 'warning',
        'Se produjeron quiebras de empresas.',
        `${this.#bankruptcyCount} empresas`,
      );
    }
    if (this.treasury.arrearsPublicWages > 0) {
      push(
        'WAGE_ARREARS',
        'warning',
        'Hay salarios públicos impagos acumulados.',
        `${this.treasury.arrearsPublicWages} centavos`,
      );
    }
    if (findings.length === 0) {
      push(
        'NO_CRITICAL_FINDINGS',
        'info',
        'No se detectaron fallos críticos en este horizonte y semilla.',
        'Revisar sensibilidad antes de concluir estabilidad.',
      );
    }
    return findings;
  }
}

/** Media móvil ponderada del coste de insumos por unidad. */
function weightedUnitCost(firm: Firm, quantity: number, cost: number): number {
  if (quantity <= 0) return firm.inputUnitCost;
  const previousUnits = Math.max(0, firm.inputStock);
  const previousValue = previousUnits * firm.inputUnitCost;
  const totalUnits = previousUnits + quantity;
  if (totalUnits <= 0) return firm.inputUnitCost;
  return Math.max(1, Math.round((previousValue + cost) / totalUnits));
}

function TreasuryNumber(value: number): number {
  return Number.isFinite(value) ? value : 999_999;
}

function countEmployment(agents: AgentPool, status: number): number {
  let total = 0;
  for (let i = 0; i < agents.count; i += 1)
    if (agents.employment[i] === status && agents.active[i] === 1) total += 1;
  return total;
}

function cashValuesForTier(agents: AgentPool, tier: 0 | 1): number[] {
  const values: number[] = [];
  for (let i = 0; i < agents.count; i += 1) {
    if (agents.active[i] !== 1 || agents.premium[i] !== tier) continue;
    values.push(Math.max(0, Math.round((agents.cash[i] ?? 0) + (agents.savings[i] ?? 0))));
  }
  return values;
}

export function runScenario(overrides: ConfigOverride = {}): SimulationResult {
  return new Simulation(mergeConfig(BASE_CONFIG, overrides)).run();
}

export function createSimulation(overrides: ConfigOverride = {}): Simulation {
  return new Simulation(mergeConfig(BASE_CONFIG, overrides));
}

export function quantileSummary(values: readonly number[]): {
  p10: number;
  p50: number;
  p90: number;
} {
  return { p10: quantile(values, 0.1), p50: quantile(values, 0.5), p90: quantile(values, 0.9) };
}

export { deriveSeed };
