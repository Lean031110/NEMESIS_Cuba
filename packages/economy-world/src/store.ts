/**
 * Implementación autoritativa de la economía productiva sobre PostgreSQL.
 *
 * Reglas de ejecución:
 *  - Cada operación mutadora es UNA transacción.
 *  - El dinero solo se mueve por `economy_journal`/`economy_posting`; nunca se
 *    edita un saldo a mano.
 *  - La cantidad física solo se mueve por lotes y `economy_inventory_movement`.
 *    Consumir un insumo exige `quantity_units - reserved_units >= x` en la
 *    misma sentencia. Las reservas activas nunca se consumen.
 *  - Los ciclos son idempotentes por `(world, cycle_kind, cycle_no)` y por
 *    claves estables en diarios, movimientos y órdenes.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  EconomyError,
  characterAccountCode,
  validateJournal,
  type AccountView,
  type JournalDraft,
} from '@nemesis/economy';
import { WORLD_EPOCH_MS } from '@nemesis/runtime';
import {
  BUDGET_TEMPLATE,
  CATALOG_VERSION,
  COHORT_SEEDS,
  COMPANY_SEEDS,
  DEFAULT_ROUTE_KM,
  FACILITY_SEEDS,
  GOODS,
  GOOD_INDEX,
  HOUSEHOLD_NEEDS,
  INITIAL_LOT_SEEDS,
  JOB_SEEDS,
  PRODUCTION_SEEDS,
  RECIPES,
  WAREHOUSE_SEEDS,
  type RecipeDefinition,
} from './catalog.js';
import { WORLD_RULE_SET_ID, WORLD_RULE_SET_V0, type WorldRuleSet } from './rules.js';
import { planProduction, type StockLine } from './production.js';
import { nextPrice, retailPrice } from './pricing.js';
import { planHouseholdConsumption, type HouseholdPrice } from './households.js';
import { planShipment, shipmentLost } from './logistics.js';
import { computeIndicators, type PriceObservation } from './indicators.js';
import type {
  AcquireCompanyRequest,
  AdminEconomyOverview,
  ApplyForJobRequest,
  BuyRetailRequest,
  CompanyDashboard,
  CompanyView,
  CreateProductionOrderRequest,
  CreateSupplierOrderRequest,
  EmploymentView,
  FacilityView,
  ForeignTradeOrderView,
  ForeignTradeRequest,
  GoodView,
  GrantCompanyAdminRequest,
  HouseholdView,
  IndicatorView,
  InventoryLotView,
  InventoryReservationView,
  JobView,
  PayrollRunView,
  PriceView,
  ProductionOrderView,
  PublicProcurementRequest,
  ReceiveShipmentRequest,
  ReleaseInventoryRequest,
  ReserveInventoryRequest,
  RecipeView,
  ScheduleProductionRequest,
  ShipmentView,
  SupplierOfferView,
  SupplierOrderView,
  VacancyView,
  WarehouseView,
  WorldContext,
  WorldEconomyService,
} from './types.js';

interface LedgerBootstrapPort {
  bootstrap(worldId: string): Promise<void>;
}

export interface EconomyWorldStoreOptions {
  readonly pool: Pool;
  readonly ledger: LedgerBootstrapPort;
  readonly ruleSet?: WorldRuleSet;
  readonly now?: () => number;
}

interface AccountRow {
  id: string;
  currency: 'CUP' | 'NEM' | 'CUP-R';
  balance_minor: string | number;
  allow_negative: boolean;
  code: string;
  owner_kind: string;
  owner_id: string;
  book_code: string;
}

interface LotRow {
  lot_id: string;
  warehouse_id: string;
  company_id: string | null;
  good_id: string;
  quantity_units: string | number;
  reserved_units: string | number;
  unit_cost_minor: string | number;
  quality_bp: number;
  produced_at_ms: string | number;
  expires_at_ms: string | number | null;
  status: string;
  source: string;
}

function asInt(value: string | number | null | undefined, label: string): number {
  const parsed = typeof value === 'number' ? value : Number(value ?? 0);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`${label} no es un entero seguro: ${String(value)}`);
  }
  return parsed;
}

function stableUuid(name: string): string {
  const hex = createHash('sha256').update(`nemesis-uuid:${name}`, 'utf8').digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function hashRequest(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex');
}

function operationHash(operation: string, payload: unknown): string {
  return hashRequest({ format: 'economy-world-v1', operation, payload });
}

// Internal keys feed world-wide unique tables; public receipts remain actor-scoped.
function internalKey(request: { characterId: string; idempotencyKey: string }): string {
  return stableUuid(JSON.stringify(['operation', request.characterId, request.idempotencyKey]));
}

function walletCode(ownerKind: string, ownerId: string): string {
  if (ownerKind === 'character') return characterAccountCode('CUP');
  const prefix = ownerKind.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  const normalized = ownerId.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  return `${prefix}_WALLET_${normalized}`.slice(0, 64);
}

// Misma frontera UTC que dailyPeriod: el día de génesis es el ciclo cero.
function utcCycle(epochMs: number, nowMs: number): number {
  if (!Number.isSafeInteger(nowMs) || nowMs < epochMs) {
    throw new Error('Instante económico fuera del calendario del mundo');
  }
  return Math.floor(nowMs / 86_400_000) - Math.floor(epochMs / 86_400_000);
}

function periodOfMs(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function routeKm(origin: string, dest: string): number {
  return DEFAULT_ROUTE_KM[`${origin}->${dest}`] ?? 100;
}

function accountView(
  row: AccountRow,
): AccountView & { code: string; ownerKind: string; ownerId: string } {
  return {
    id: row.id,
    currency: row.currency,
    balanceMinor: asInt(row.balance_minor, 'balance_minor'),
    allowNegative: row.allow_negative,
    code: row.code,
    ownerKind: row.owner_kind,
    ownerId: row.owner_id,
  };
}

export class EconomyWorldStore implements WorldEconomyService {
  readonly #pool: Pool;
  readonly #ledger: LedgerBootstrapPort;
  readonly #rules: WorldRuleSet;
  readonly #now: () => number;

  constructor(options: EconomyWorldStoreOptions) {
    this.#pool = options.pool;
    this.#ledger = options.ledger;
    this.#rules = options.ruleSet ?? WORLD_RULE_SET_V0;
    this.#now = options.now ?? (() => Date.now());
  }

  get rules(): WorldRuleSet {
    return this.#rules;
  }

  async bootstrap(worldId: string): Promise<void> {
    await this.#ledger.bootstrap(worldId);
    await this.#withTransaction(async (client) => {
      await this.#bootstrapTx(client, worldId);
    });
  }

  async #bootstrapTx(client: PoolClient, worldId: string): Promise<void> {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `world:production:${worldId}`,
    ]);
    const marker = await client.query<{ catalog_version: number; checksum: string }>(
      `SELECT catalog_version, checksum FROM economy_production_bootstrap WHERE world_id = $1`,
      [worldId],
    );
    const expected = this.#catalogChecksum();
    const existing = marker.rows[0];
    if (existing !== undefined) {
      if (existing.catalog_version !== CATALOG_VERSION || existing.checksum !== expected) {
        throw new EconomyError(
          'bootstrap_corrupt',
          'el catálogo productivo del mundo no coincide con la versión o el checksum esperado',
          500,
        );
      }
      return;
    }
    await this.#seedCatalogTx(client, worldId);
    await client.query(
      `INSERT INTO economy_production_bootstrap (world_id, catalog_version, checksum)
       VALUES ($1, $2, $3) ON CONFLICT (world_id) DO NOTHING`,
      [worldId, CATALOG_VERSION, expected],
    );
  }

  #catalogChecksum(): string {
    return hashRequest({
      catalogVersion: CATALOG_VERSION,
      goods: GOODS.map((good) => good.goodId),
      recipes: RECIPES.map((recipe) => recipe.recipeId),
      companies: COMPANY_SEEDS.map((company) => company.companyId),
      warehouses: WAREHOUSE_SEEDS.map((warehouse) => warehouse.warehouseId),
      facilities: FACILITY_SEEDS.map((facility) => facility.facilityId),
      jobs: JOB_SEEDS.map((job) => job.jobId),
      cohorts: COHORT_SEEDS.map((cohort) => cohort.cohortId),
      ruleSet: this.#rules.ruleSet,
      ruleVersion: this.#rules.version,
    });
  }

  async #seedCatalogTx(client: PoolClient, worldId: string): Promise<void> {
    await client.query(
      `INSERT INTO economy_rule_set (rule_set, version, status, params, description)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (rule_set, version) DO NOTHING`,
      [
        this.#rules.ruleSet,
        this.#rules.version,
        this.#rules.status,
        JSON.stringify(this.#rules),
        'regla TEST_ONLY de la economía productiva (docs 44 y 92+)',
      ],
    );

    for (const good of GOODS) {
      await client.query(
        `INSERT INTO economy_good
           (world_id, good_id, display_name, category, subcategory, unit, description,
            storage_type, perishable_days, reference_cost_minor, reference_price_minor,
            economic_class, transport_class, substitutes, marketing_restrictions, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,'TEST_ONLY')
         ON CONFLICT (world_id, good_id) DO NOTHING`,
        [
          worldId,
          good.goodId,
          good.displayName,
          good.category,
          good.subcategory,
          good.unit,
          good.description,
          good.storageType,
          good.perishableDays,
          good.referenceCostMinor,
          good.referencePriceMinor,
          good.economicClass,
          good.transportClass,
          JSON.stringify(good.substitutes),
          JSON.stringify(good.marketingRestrictions),
        ],
      );
    }

    for (const recipe of RECIPES) {
      await client.query(
        `INSERT INTO economy_recipe
           (world_id, recipe_id, display_name, output_good_id, output_units, labor_minutes,
            energy_milli_kwh, operating_cost_minor, waste_bp, min_capacity_units, duration_ticks, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'TEST_ONLY')
         ON CONFLICT (world_id, recipe_id) DO NOTHING`,
        [
          worldId,
          recipe.recipeId,
          recipe.displayName,
          recipe.outputGoodId,
          recipe.outputUnits,
          recipe.laborMinutes,
          recipe.energyMilliKwh,
          recipe.operatingCostMinor,
          recipe.wasteBp,
          recipe.minCapacityUnits,
          recipe.durationTicks,
        ],
      );
      for (const input of recipe.inputs) {
        await client.query(
          `INSERT INTO economy_recipe_input (world_id, recipe_id, good_id, units, loss_bp)
           VALUES ($1,$2,$3,$4,$5) ON CONFLICT (world_id, recipe_id, good_id) DO NOTHING`,
          [worldId, recipe.recipeId, input.goodId, input.units, input.lossBp],
        );
      }
      for (const byproduct of recipe.byproducts) {
        await client.query(
          `INSERT INTO economy_recipe_byproduct (world_id, recipe_id, good_id, units_per_batch)
           VALUES ($1,$2,$3,$4) ON CONFLICT (world_id, recipe_id, good_id) DO NOTHING`,
          [worldId, recipe.recipeId, byproduct.goodId, byproduct.unitsPerBatch],
        );
      }
    }

    for (const company of COMPANY_SEEDS) {
      await client.query(
        `INSERT INTO economy_company (world_id, company_id, display_name, ownership, status, sector)
         VALUES ($1,$2,$3,$4,'active',$5) ON CONFLICT (world_id, company_id) DO NOTHING`,
        [worldId, company.companyId, company.displayName, company.ownership, company.sector],
      );
      const wallet = await this.#ensureWallet(client, worldId, 'firm', company.companyId);
      await client.query(
        `UPDATE economy_company SET wallet_account_id = $3 WHERE world_id = $1 AND company_id = $2`,
        [worldId, company.companyId, wallet.id],
      );
    }

    for (const warehouse of WAREHOUSE_SEEDS) {
      await client.query(
        `INSERT INTO economy_warehouse
           (world_id, warehouse_id, company_id, display_name, warehouse_kind, capacity_units)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (world_id, warehouse_id) DO NOTHING`,
        [
          worldId,
          warehouse.warehouseId,
          warehouse.companyId,
          warehouse.displayName,
          warehouse.warehouseKind,
          warehouse.capacityUnits,
        ],
      );
    }

    for (const facility of FACILITY_SEEDS) {
      await client.query(
        `INSERT INTO economy_facility
           (world_id, facility_id, company_id, display_name, facility_kind, capacity_units,
            raw_warehouse_id, output_warehouse_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (world_id, facility_id) DO NOTHING`,
        [
          worldId,
          facility.facilityId,
          facility.companyId,
          facility.displayName,
          facility.facilityKind,
          facility.capacityUnits,
          facility.rawWarehouseId,
          facility.outputWarehouseId,
        ],
      );
      for (const recipeId of facility.recipeIds) {
        await client.query(
          `INSERT INTO economy_facility_recipe (world_id, facility_id, recipe_id)
           VALUES ($1,$2,$3) ON CONFLICT (world_id, facility_id, recipe_id) DO NOTHING`,
          [worldId, facility.facilityId, recipeId],
        );
      }
    }

    for (const job of JOB_SEEDS) {
      await client.query(
        `INSERT INTO economy_job
           (world_id, job_id, company_id, facility_id, profession, positions, wage_minor, shift)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (world_id, job_id) DO NOTHING`,
        [
          worldId,
          job.jobId,
          job.companyId,
          job.facilityId,
          job.profession,
          job.positions,
          job.wageMinor,
          job.shift,
        ],
      );
    }

    for (const cohort of COHORT_SEEDS) {
      await client.query(
        `INSERT INTO economy_household_cohort
           (world_id, cohort_id, display_name, territory_code, population, employed_bp, need_profile)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) ON CONFLICT (world_id, cohort_id) DO NOTHING`,
        [
          worldId,
          cohort.cohortId,
          cohort.displayName,
          cohort.territoryCode,
          cohort.population,
          cohort.employedBp,
          JSON.stringify(HOUSEHOLD_NEEDS),
        ],
      );
      const wallet = await this.#ensureWallet(client, worldId, 'household', cohort.cohortId);
      await client.query(
        `UPDATE economy_household_cohort SET wallet_account_id = $3
          WHERE world_id = $1 AND cohort_id = $2`,
        [worldId, cohort.cohortId, wallet.id],
      );
    }

    for (const good of GOODS) {
      await client.query(
        `INSERT INTO economy_price_state (world_id, good_id, price_minor, cost_basis_minor)
         VALUES ($1,$2,$3,$4) ON CONFLICT (world_id, good_id) DO NOTHING`,
        [worldId, good.goodId, good.referencePriceMinor, good.referenceCostMinor],
      );
    }

    for (const lot of INITIAL_LOT_SEEDS) {
      const good = GOOD_INDEX.get(lot.goodId);
      if (good === undefined) continue;
      await this.#createLot(client, {
        worldId,
        warehouseId: lot.warehouseId,
        companyId: lot.companyId,
        goodId: lot.goodId,
        units: lot.units,
        unitCostMinor: lot.unitCostMinor,
        qualityBp: 10_000,
        status: 'available',
        source: 'initial',
        reason: 'initial',
        sourceRef: 'bootstrap:endowment',
        producedAtMs: WORLD_EPOCH_MS,
        expiresAtMs:
          good.perishableDays > 0 ? WORLD_EPOCH_MS + good.perishableDays * 86_400_000 : null,
        idempotencyKey: `initial:${worldId}:${lot.warehouseId}:${lot.goodId}`,
      });
    }

    for (const production of PRODUCTION_SEEDS) {
      await client.query(
        `INSERT INTO economy_production_order
           (world_id, order_id, company_id, facility_id, recipe_id, planned_units, status,
            created_cycle, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,'scheduled',0,$7)
         ON CONFLICT (world_id, idempotency_key) DO NOTHING`,
        [
          worldId,
          stableUuid(`production-order:${production.orderId}`),
          production.companyId,
          production.facilityId,
          production.recipeId,
          production.plannedUnits,
          `seed:${production.orderId}`,
        ],
      );
    }

    const cohortIds = COHORT_SEEDS.map((cohort) => cohort.cohortId);
    let jobIndex = 0;
    for (const job of JOB_SEEDS) {
      const cohortId = cohortIds[jobIndex % cohortIds.length];
      if (cohortId === undefined) break;
      jobIndex += 1;
      const npcPositions =
        job.jobId === 'job-comercio-dependiente' ? Math.max(0, job.positions - 1) : job.positions;
      await client.query(
        `INSERT INTO economy_employment
           (world_id, employment_id, job_id, worker_kind, worker_id, positions, wage_minor, status)
         VALUES ($1,$2,$3,'household',$4,$5,$6,'active')
         ON CONFLICT (world_id, job_id, worker_kind, worker_id) DO NOTHING`,
        [
          worldId,
          stableUuid(`employment:${job.jobId}:${cohortId}`),
          job.jobId,
          cohortId,
          npcPositions,
          job.wageMinor,
        ],
      );
      await client.query(
        `UPDATE economy_job
            SET filled = $3,
                status = CASE WHEN $3 < positions THEN 'open' ELSE 'filled' END,
                updated_at = now()
          WHERE world_id = $1 AND job_id = $2`,
        [worldId, job.jobId, npcPositions],
      );
    }

    await this.#ensureBudgetPeriod(client, worldId, periodOfMs(WORLD_EPOCH_MS));

    for (const company of COMPANY_SEEDS) {
      if (company.initialCapitalMinor <= 0) continue;
      const treasury = await this.#systemAccount(client, worldId, 'TREASURY_MAIN');
      const wallet = await this.#ensureWallet(client, worldId, 'firm', company.companyId);
      await this.#postJournal(client, worldId, {
        operation: 'economy.company.capital',
        ruleSet: WORLD_RULE_SET_ID,
        actorId: 'system-bootstrap',
        idempotencyKey: `world:capital:${worldId}:${company.companyId}`,
        memo: 'capital inicial de empresa (TEST_ONLY)',
        lines: [
          { accountId: treasury.id, amountMinor: -company.initialCapitalMinor },
          { accountId: wallet.id, amountMinor: company.initialCapitalMinor },
        ],
      });
    }

    for (const cohort of COHORT_SEEDS) {
      if (cohort.initialFloatMinor <= 0) continue;
      const treasury = await this.#systemAccount(client, worldId, 'TREASURY_MAIN');
      const wallet = await this.#ensureWallet(client, worldId, 'household', cohort.cohortId);
      await this.#postJournal(client, worldId, {
        operation: 'economy.household.float',
        ruleSet: WORLD_RULE_SET_ID,
        actorId: 'system-bootstrap',
        idempotencyKey: `world:household-float:${worldId}:${cohort.cohortId}`,
        memo: 'fondo inicial de hogares NPC (TEST_ONLY)',
        lines: [
          { accountId: treasury.id, amountMinor: -cohort.initialFloatMinor },
          { accountId: wallet.id, amountMinor: cohort.initialFloatMinor },
        ],
      });
    }
  }

  async #worldNowMs(client: PoolClient, worldId: string): Promise<number> {
    return (await this.#worldClock(client, worldId)).nowMs;
  }

  async #worldClock(client: PoolClient, worldId: string) {
    const {
      rows: [row],
    } = await client.query<{
      tick: string | number;
      epoch_ms: string | number;
      tick_ms: string | number;
    }>('SELECT tick, epoch_ms, tick_ms FROM runtime_world WHERE id=$1', [worldId]);
    if (!row) {
      const nowMs = this.#now();
      return {
        tick: Math.max(0, Math.floor((nowMs - WORLD_EPOCH_MS) / 60000)),
        nowMs,
        epochMs: WORLD_EPOCH_MS,
      };
    }
    const tick = asInt(row.tick, 'tick');
    const epochMs = asInt(row.epoch_ms, 'epoch_ms');
    return { tick, epochMs, nowMs: epochMs + tick * asInt(row.tick_ms, 'tick_ms') };
  }

  async #worldTick(client: PoolClient, worldId: string): Promise<number> {
    try {
      const world = await client.query<{ tick: string | number }>(
        `SELECT tick FROM runtime_world WHERE id = $1`,
        [worldId],
      );
      const row = world.rows[0];
      return row === undefined ? this.#tickFromNow() : asInt(row.tick, 'tick');
    } catch {
      return this.#tickFromNow();
    }
  }

  async #ensureBudgetPeriod(client: PoolClient, worldId: string, period: string): Promise<void> {
    for (const line of BUDGET_TEMPLATE) {
      await client.query(
        `INSERT INTO economy_budget_line
           (world_id, period, line_code, display_name, limit_minor, status)
         VALUES ($1,$2,$3,$4,$5,'TEST_ONLY')
         ON CONFLICT (world_id, period, line_code) DO NOTHING`,
        [worldId, period, line.lineCode, line.displayName, line.limitMinor],
      );
    }
  }

  async #ensureWallet(
    client: PoolClient,
    worldId: string,
    ownerKind: 'firm' | 'household' | 'npc' | 'character',
    ownerId: string,
  ): Promise<AccountRow> {
    await client.query(
      `INSERT INTO economy_account
         (world_id, id, book_code, code, kind, owner_kind, owner_id, currency, allow_negative)
       VALUES ($1,$2,'BANK_CUP',$3,'wallet',$4,$5,'CUP',false)
       ON CONFLICT (world_id, book_code, owner_kind, owner_id, currency)
         WHERE kind = 'wallet' DO NOTHING`,
      [worldId, randomUUID(), walletCode(ownerKind, ownerId), ownerKind, ownerId],
    );
    const row = await client.query<AccountRow>(
      `SELECT * FROM economy_account
        WHERE world_id = $1 AND owner_kind = $2 AND owner_id = $3
          AND kind = 'wallet' AND currency = 'CUP'
        FOR UPDATE`,
      [worldId, ownerKind, ownerId],
    );
    const account = row.rows[0];
    if (account === undefined) throw new EconomyError('account_not_found', 'cartera no creada');
    return account;
  }

  async #systemAccount(client: PoolClient, worldId: string, code: string): Promise<AccountRow> {
    const row = await client.query<AccountRow>(
      `SELECT * FROM economy_account
        WHERE world_id = $1 AND code = $2 AND kind <> 'wallet'
        FOR UPDATE`,
      [worldId, code],
    );
    const account = row.rows[0];
    if (account === undefined) {
      throw new EconomyError('account_not_found', `cuenta de sistema ausente: ${code}`, 500);
    }
    return account;
  }

  async #postJournal(client: PoolClient, worldId: string, draft: JournalDraft): Promise<string> {
    const existing = await client.query<{ id: string; matches: boolean }>(
      `SELECT j.id,(j.operation=$4 AND j.rule_set=$5 AND j.memo=$6 AND
        (SELECT jsonb_agg(jsonb_build_array(p.account_id::text,p.amount_minor::text,p.memo) ORDER BY p.line_no)
          FROM economy_posting p WHERE p.world_id=j.world_id AND p.journal_id=j.id)=$7::jsonb) AS matches
       FROM economy_journal j WHERE j.world_id=$1 AND j.idempotency_key=$2 AND j.actor_id=$3`,
      [
        worldId,
        draft.idempotencyKey,
        draft.actorId,
        draft.operation,
        draft.ruleSet,
        draft.memo ?? '',
        JSON.stringify(draft.lines.map((l) => [l.accountId, String(l.amountMinor), l.memo ?? ''])),
      ],
    );
    const found = existing.rows[0];
    if (found) {
      if (!found.matches)
        throw new EconomyError('idempotency_conflict', 'asiento con contenido diferente', 409);
      return found.id;
    }

    const ids = [...new Set(draft.lines.map((line) => line.accountId))].sort();
    const rows = await client.query<AccountRow>(
      `SELECT * FROM economy_account
        WHERE world_id = $1 AND id = ANY($2::uuid[])
        ORDER BY id
        FOR UPDATE`,
      [worldId, ids],
    );
    const accounts = new Map<
      string,
      AccountView & { code: string; ownerKind: string; ownerId: string }
    >();
    for (const row of rows.rows) {
      accounts.set(row.id, accountView(row));
    }
    const validated = validateJournal(draft, accounts);
    const journalId = randomUUID();
    await client.query(
      `INSERT INTO economy_journal
         (world_id, id, idempotency_key, operation, rule_set, actor_id, memo)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        worldId,
        journalId,
        draft.idempotencyKey,
        draft.operation,
        draft.ruleSet,
        draft.actorId,
        draft.memo ?? '',
      ],
    );
    for (const line of validated.lines) {
      await client.query(
        `INSERT INTO economy_posting
           (world_id, journal_id, line_no, account_id, currency, amount_minor, memo)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          worldId,
          journalId,
          line.lineNo,
          line.accountId,
          validated.currency,
          line.amountMinor,
          line.memo ?? '',
        ],
      );
    }
    for (const [accountId, resulting] of [...validated.resultingBalances.entries()].sort(
      ([a], [b]) => (a < b ? -1 : 1),
    )) {
      const account = accounts.get(accountId);
      if (account === undefined) throw new EconomyError('account_not_found', 'cuenta ausente', 500);
      const delta = resulting - account.balanceMinor;
      if (delta === 0) continue;
      const updated = await client.query(
        `UPDATE economy_account
            SET balance_minor = balance_minor + $3, version = version + 1, updated_at = now()
          WHERE world_id = $1 AND id = $2 AND (allow_negative OR balance_minor + $3 >= 0)
          RETURNING id`,
        [worldId, accountId, delta],
      );
      if (updated.rowCount !== 1) {
        throw new EconomyError('insufficient_funds', `cuenta ${accountId} sin fondos`);
      }
    }
    return journalId;
  }

  async #createLot(
    client: PoolClient,
    options: {
      readonly worldId: string;
      readonly warehouseId: string;
      readonly companyId: string | null;
      readonly goodId: string;
      readonly units: number;
      readonly unitCostMinor: number;
      readonly qualityBp: number;
      readonly status: 'available' | 'in_transit';
      readonly source: 'initial' | 'production' | 'purchase' | 'import' | 'transfer' | 'return';
      readonly reason:
        'initial' | 'production_output' | 'purchase' | 'import' | 'transfer_in' | 'return';
      readonly sourceRef: string;
      readonly producedAtMs: number;
      readonly expiresAtMs: number | null;
      readonly idempotencyKey: string;
    },
  ): Promise<string> {
    const movementKey = `${options.idempotencyKey}:in`;
    const existing = await client.query<{ lot_id: string }>(
      `SELECT lot_id FROM economy_inventory_movement
        WHERE world_id = $1 AND idempotency_key = $2`,
      [options.worldId, movementKey],
    );
    const found = existing.rows[0];
    if (found !== undefined) return found.lot_id;

    const lotId = stableUuid(`lot:${options.idempotencyKey}`);
    await client.query(
      `INSERT INTO economy_inventory_lot
         (world_id, lot_id, warehouse_id, company_id, good_id, quantity_units, unit_cost_minor,
          quality_bp, produced_at_ms, expires_at_ms, status, source, source_ref)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (world_id, lot_id) DO NOTHING`,
      [
        options.worldId,
        lotId,
        options.warehouseId,
        options.companyId,
        options.goodId,
        options.units,
        options.unitCostMinor,
        options.qualityBp,
        options.producedAtMs,
        options.expiresAtMs,
        options.status,
        options.source,
        options.sourceRef,
      ],
    );
    await client.query(
      `INSERT INTO economy_inventory_movement
         (world_id, movement_id, lot_id, warehouse_id, good_id, delta_units, reason,
          source_ref, idempotency_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (world_id, idempotency_key) DO NOTHING`,
      [
        options.worldId,
        stableUuid(`movement:${movementKey}`),
        lotId,
        options.warehouseId,
        options.goodId,
        options.units,
        options.reason,
        options.sourceRef,
        movementKey,
      ],
    );
    if (options.status === 'available') {
      await this.#adjustAggregate(
        client,
        options.worldId,
        options.companyId === null ? 'state' : 'firm',
        options.companyId ?? 'state',
        options.goodId,
        options.units,
      );
    }
    return lotId;
  }

  async #consumeLots(
    client: PoolClient,
    options: {
      readonly worldId: string;
      readonly warehouseId: string;
      readonly goodId: string;
      readonly units: number;
      readonly reason:
        | 'production_input'
        | 'purchase'
        | 'sale'
        | 'transfer_out'
        | 'export'
        | 'loss'
        | 'adjustment';
      readonly sourceRef: string;
      readonly idempotencyKey: string;
      readonly nowMs: number;
    },
  ): Promise<
    readonly {
      readonly lotId: string;
      readonly units: number;
      readonly unitCostMinor: number;
      readonly expiry: number | null;
    }[]
  > {
    if (options.units <= 0) return [];
    const lots = await client.query<LotRow>(
      `SELECT * FROM economy_inventory_lot
        WHERE world_id = $1 AND warehouse_id = $2 AND good_id = $3
          AND status = 'available' AND quantity_units - reserved_units > 0
          AND (expires_at_ms IS NULL OR expires_at_ms > $4)
        ORDER BY produced_at_ms, lot_id
        FOR UPDATE`,
      [options.worldId, options.warehouseId, options.goodId, options.nowMs],
    );
    let remaining = options.units;
    const consumed: {
      lotId: string;
      units: number;
      unitCostMinor: number;
      expiry: number | null;
    }[] = [];
    for (const lot of lots.rows) {
      if (remaining <= 0) break;
      const movementKey = `${options.idempotencyKey}:${lot.lot_id}`;
      const already = await client.query(
        `SELECT 1 FROM economy_inventory_movement WHERE world_id = $1 AND idempotency_key = $2`,
        [options.worldId, movementKey],
      );
      if (already.rowCount === 1) continue;
      const available =
        asInt(lot.quantity_units, 'quantity_units') - asInt(lot.reserved_units, 'reserved_units');
      const take = Math.min(available, remaining);
      if (take <= 0) continue;
      const updated = await client.query(
        `UPDATE economy_inventory_lot
            SET quantity_units = quantity_units - $3, updated_at = now()
          WHERE world_id = $1 AND lot_id = $2 AND quantity_units - reserved_units >= $3
          RETURNING quantity_units`,
        [options.worldId, lot.lot_id, take],
      );
      if (updated.rowCount !== 1) {
        throw new EconomyError('inventory_insufficient', `lote ${lot.lot_id} sin existencias`);
      }
      await client.query(
        `INSERT INTO economy_inventory_movement
           (world_id, movement_id, lot_id, warehouse_id, good_id, delta_units, reason,
            source_ref, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          options.worldId,
          stableUuid(`movement:${movementKey}`),
          lot.lot_id,
          options.warehouseId,
          options.goodId,
          -take,
          options.reason,
          options.sourceRef,
          movementKey,
        ],
      );
      await this.#adjustAggregate(
        client,
        options.worldId,
        lot.company_id === null ? 'state' : 'firm',
        lot.company_id ?? 'state',
        options.goodId,
        -take,
      );
      consumed.push({
        lotId: lot.lot_id,
        expiry: lot.expires_at_ms === null ? null : asInt(lot.expires_at_ms, 'expires_at_ms'),
        units: take,
        unitCostMinor: asInt(lot.unit_cost_minor, 'unit_cost_minor'),
      });
      remaining -= take;
    }
    if (remaining > 0) {
      throw new EconomyError(
        'inventory_insufficient',
        `faltan ${remaining} unidades de ${options.goodId} en ${options.warehouseId}`,
      );
    }
    return consumed;
  }

  async #adjustAggregate(
    client: PoolClient,
    worldId: string,
    ownerKind: 'firm' | 'state' | 'character',
    ownerId: string,
    goodId: string,
    delta: number,
  ): Promise<void> {
    if (delta === 0) return;
    if (delta > 0) {
      await client.query(
        `INSERT INTO economy_inventory (world_id, owner_kind, owner_id, product_id, units)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (world_id, owner_kind, owner_id, product_id)
         DO UPDATE SET units = economy_inventory.units + EXCLUDED.units, updated_at = now()`,
        [worldId, ownerKind, ownerId, goodId, delta],
      );
      return;
    }
    const updated = await client.query(
      `UPDATE economy_inventory SET units = units + $5, updated_at = now()
        WHERE world_id = $1 AND owner_kind = $2 AND owner_id = $3 AND product_id = $4
          AND units + $5 >= 0`,
      [worldId, ownerKind, ownerId, goodId, delta],
    );
    if (updated.rowCount !== 1) {
      throw new EconomyError('inventory_insufficient', 'inventario agregado insuficiente');
    }
  }

  async #warehouseUsed(client: PoolClient, worldId: string, warehouseId: string): Promise<number> {
    const row = await client.query<{ used: string | number }>(
      `SELECT COALESCE(sum(quantity_units), 0) AS used FROM economy_inventory_lot
        WHERE world_id = $1 AND warehouse_id = $2
          AND status IN ('available', 'reserved', 'in_transit')`,
      [worldId, warehouseId],
    );
    return asInt(row.rows[0]?.used ?? 0, 'warehouse used');
  }

  async #assertWarehouseCapacity(
    client: PoolClient,
    worldId: string,
    warehouseId: string,
    incomingUnits: number,
  ): Promise<void> {
    const row = await client.query<{ capacity_units: string | number }>(
      `SELECT capacity_units FROM economy_warehouse WHERE world_id = $1 AND warehouse_id = $2 FOR UPDATE`,
      [worldId, warehouseId],
    );
    const capacity = asInt(row.rows[0]?.capacity_units ?? 0, 'capacity');
    const used = await this.#warehouseUsed(client, worldId, warehouseId);
    if (used + incomingUnits > capacity) {
      throw new EconomyError('stock_exceeded', `almacén ${warehouseId} sin capacidad`);
    }
  }

  async #checkOperation<T>(
    client: PoolClient,
    worldId: string,
    actorId: string,
    idempotencyKey: string,
    operation: string,
    payload: unknown,
  ): Promise<{ readonly replay: T | null; readonly hash: string }> {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      JSON.stringify(['operation', worldId, actorId, idempotencyKey]),
    ]);
    const hash = operationHash(operation, payload);
    const row = await client.query<{ request_hash: string; result: unknown }>(
      `SELECT request_hash, result FROM economy_operation
        WHERE world_id = $1 AND actor_id = $2 AND idempotency_key = $3`,
      [worldId, actorId, idempotencyKey],
    );
    const found = row.rows[0];
    if (found === undefined) return { replay: null, hash };
    if (found.request_hash !== hash) {
      throw new EconomyError(
        'idempotency_conflict',
        'clave de idempotencia con otro contenido',
        409,
      );
    }
    return { replay: found.result as T, hash };
  }

  async #storeOperation(
    client: PoolClient,
    worldId: string,
    actorId: string,
    idempotencyKey: string,
    hash: string,
    result: unknown,
  ): Promise<void> {
    await client.query(
      `INSERT INTO economy_operation (world_id, actor_id, idempotency_key, request_hash, result)
       VALUES ($1,$2,$3,$4,$5::jsonb)`,
      [worldId, actorId, idempotencyKey, hash, JSON.stringify(result)],
    );
  }

  async #assertCompanyAdmin(
    client: PoolClient,
    worldId: string,
    companyId: string,
    characterId: string,
  ): Promise<void> {
    const row = await client.query(
      `SELECT 1 FROM economy_company_admin
        WHERE world_id = $1 AND company_id = $2 AND character_id = $3`,
      [worldId, companyId, characterId],
    );
    if (row.rowCount !== 1) {
      throw new EconomyError('policy_denied', 'el personaje no administra esa empresa', 403);
    }
  }

  async #withTransaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #withRead<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.#pool.connect();
    try {
      return await run(client);
    } finally {
      client.release();
    }
  }

  async listGoods(worldId: string): Promise<readonly GoodView[]> {
    return this.#withRead(async (client) => {
      const rows = await client.query<{
        good_id: string;
        display_name: string;
        category: string;
        unit: string;
        reference_price_minor: string | number;
        economic_class: string;
        status: string;
      }>(
        `SELECT good_id, display_name, category, unit, reference_price_minor, economic_class, status
           FROM economy_good WHERE world_id = $1 AND active ORDER BY category, good_id`,
        [worldId],
      );
      return rows.rows.map((row) => ({
        goodId: row.good_id,
        displayName: row.display_name,
        category: row.category,
        unit: row.unit,
        referencePriceMinor: asInt(row.reference_price_minor, 'reference_price_minor'),
        economicClass: row.economic_class,
        status: row.status,
      }));
    });
  }

  async listRecipes(worldId: string): Promise<readonly RecipeView[]> {
    return this.#withRead(async (client) => {
      const rows = await client.query<{
        recipe_id: string;
        display_name: string;
        output_good_id: string;
        output_units: string | number;
        waste_bp: number;
        min_capacity_units: string | number;
        duration_ticks: number;
        status: string;
        inputs: unknown;
      }>(
        `SELECT r.recipe_id, r.display_name, r.output_good_id, r.output_units, r.waste_bp,
                r.min_capacity_units, r.duration_ticks, r.status,
                COALESCE(json_agg(json_build_object('goodId', i.good_id, 'units', i.units)
                                  ORDER BY i.good_id) FILTER (WHERE i.good_id IS NOT NULL), '[]'::json) AS inputs
           FROM economy_recipe r
           LEFT JOIN economy_recipe_input i
             ON i.world_id = r.world_id AND i.recipe_id = r.recipe_id
          WHERE r.world_id = $1 AND r.active
          GROUP BY r.world_id, r.recipe_id
          ORDER BY r.recipe_id`,
        [worldId],
      );
      return rows.rows.map((row) => ({
        recipeId: row.recipe_id,
        displayName: row.display_name,
        outputGoodId: row.output_good_id,
        outputUnits: asInt(row.output_units, 'output_units'),
        inputs: (row.inputs as { goodId: string; units: string | number }[]).map((input) => ({
          goodId: input.goodId,
          units: asInt(input.units, 'input units'),
        })),
        wasteBp: row.waste_bp,
        minCapacityUnits: asInt(row.min_capacity_units, 'min_capacity_units'),
        durationTicks: row.duration_ticks,
        status: row.status,
      }));
    });
  }

  async listPrices(worldId: string): Promise<readonly PriceView[]> {
    return this.#withRead((client) => this.#prices(client, worldId));
  }
  async #prices(client: PoolClient, worldId: string): Promise<readonly PriceView[]> {
    const rows = await client.query<{
      good_id: string;
      display_name: string;
      price_minor: string | number;
      cost_basis_minor: string | number;
      demand_units: string | number;
      supply_units: string | number;
      updated_cycle: string | number;
      last_price: string | number | null;
      previous_price: string | number | null;
    }>(
      `SELECT ps.good_id, g.display_name, ps.price_minor, ps.cost_basis_minor,
                ps.demand_units, ps.supply_units, ps.updated_cycle,
                (SELECT h.price_minor FROM economy_price_history h
                  WHERE h.world_id = ps.world_id AND h.good_id = ps.good_id
                  ORDER BY h.cycle_no DESC LIMIT 1) AS last_price,
                (SELECT h.price_minor FROM economy_price_history h
                  WHERE h.world_id = ps.world_id AND h.good_id = ps.good_id
                  ORDER BY h.cycle_no DESC OFFSET 1 LIMIT 1) AS previous_price
           FROM economy_price_state ps
           JOIN economy_good g ON g.world_id = ps.world_id AND g.good_id = ps.good_id
          WHERE ps.world_id = $1
          ORDER BY g.category, ps.good_id`,
      [worldId],
    );
    return rows.rows.map((row) => {
      const priceMinor = asInt(row.price_minor, 'price_minor');
      const last = row.last_price === null ? null : asInt(row.last_price, 'last_price');
      const previous =
        row.previous_price === null ? null : asInt(row.previous_price, 'previous_price');
      const changeBp =
        last === null || previous === null || previous === 0
          ? 0
          : Math.trunc(((last - previous) * 10_000) / previous);
      return {
        goodId: row.good_id,
        displayName: row.display_name,
        priceMinor,
        retailPriceMinor: retailPrice(priceMinor, this.#rules.prices.retailMarkupBp),
        costBasisMinor: asInt(row.cost_basis_minor, 'cost_basis_minor'),
        demandUnits: asInt(row.demand_units, 'demand_units'),
        supplyUnits: asInt(row.supply_units, 'supply_units'),
        changeBp,
        updatedCycle: asInt(row.updated_cycle, 'updated_cycle'),
      };
    });
  }

  async listVacancies(worldId: string): Promise<readonly VacancyView[]> {
    return this.#withRead(async (client) => {
      const rows = await client.query<{
        job_id: string;
        company_id: string;
        company_display_name: string;
        facility_id: string | null;
        facility_display_name: string | null;
        profession: string;
        positions: number;
        filled: number;
        wage_minor: string | number;
        shift: string;
        status: string;
      }>(
        `SELECT j.job_id, j.company_id, c.display_name AS company_display_name,
                j.facility_id, f.display_name AS facility_display_name, j.profession,
                j.positions, j.filled, j.wage_minor, j.shift, j.status
           FROM economy_job j
           JOIN economy_company c
             ON c.world_id = j.world_id AND c.company_id = j.company_id
           LEFT JOIN economy_facility f
             ON f.world_id = j.world_id AND f.facility_id = j.facility_id
          WHERE j.world_id = $1 AND c.status = 'active'
            AND j.status = 'open' AND j.filled < j.positions
          ORDER BY c.display_name, j.profession, j.job_id
          LIMIT 200`,
        [worldId],
      );
      return rows.rows.map((row) => ({
        jobId: row.job_id,
        companyId: row.company_id,
        companyDisplayName: row.company_display_name,
        facilityId: row.facility_id,
        facilityDisplayName: row.facility_display_name,
        profession: row.profession,
        positions: row.positions,
        filled: row.filled,
        wageMinor: asInt(row.wage_minor, 'wage_minor'),
        shift: row.shift,
        status: row.status,
      }));
    });
  }

  async listCompanies(worldId: string, characterId: string): Promise<readonly CompanyView[]> {
    return this.#withRead(async (client) => {
      const rows = await client.query<{
        company_id: string;
        display_name: string;
        ownership: string;
        status: string;
        sector: string;
        distress_days: number;
        cash_minor: string | number;
        is_admin: boolean;
      }>(
        `SELECT c.company_id, c.display_name, c.ownership, c.status, c.sector, c.distress_days,
                COALESCE(a.balance_minor, 0) AS cash_minor,
                EXISTS (SELECT 1 FROM economy_company_admin ca
                         WHERE ca.world_id = c.world_id AND ca.company_id = c.company_id
                           AND ca.character_id = $2) AS is_admin
           FROM economy_company c
           LEFT JOIN economy_account a ON a.world_id = c.world_id AND a.id = c.wallet_account_id
          WHERE c.world_id = $1
          ORDER BY c.company_id`,
        [worldId, characterId],
      );
      return rows.rows.map((row) => ({
        companyId: row.company_id,
        displayName: row.display_name,
        ownership: row.ownership,
        status: row.status as CompanyView['status'],
        sector: row.sector,
        cashMinor: row.is_admin ? asInt(row.cash_minor, 'cash_minor') : 0,
        distressDays: row.distress_days,
        isAdmin: row.is_admin,
      }));
    });
  }

  async companyDashboard(
    worldId: string,
    companyId: string,
    characterId: string,
  ): Promise<CompanyDashboard> {
    return this.#withRead(async (client) => {
      await this.#assertCompanyAdmin(client, worldId, companyId, characterId);
      const company = await this.#companyView(client, worldId, companyId, characterId);
      const facilities = await this.#facilities(client, worldId, companyId);
      const warehouses = await this.#warehouses(client, worldId, companyId);
      const inventory = await this.#inventory(client, worldId, companyId);
      const reservations = await this.#reservations(client, worldId, companyId);
      const productionOrders = await this.#productionOrders(client, worldId, companyId);
      const jobs = await this.#jobs(client, worldId, companyId);
      const payroll = await this.#payroll(client, worldId, companyId);
      const shipments = await this.#shipments(client, worldId, companyId);
      const prices = await this.#prices(client, worldId);
      return {
        company,
        facilities,
        warehouses,
        inventory,
        reservations,
        productionOrders,
        jobs,
        payroll,
        shipments,
        prices,
      };
    });
  }

  async #companyView(
    client: PoolClient,
    worldId: string,
    companyId: string,
    characterId: string,
  ): Promise<CompanyView> {
    const row = await client.query<{
      company_id: string;
      display_name: string;
      ownership: string;
      status: string;
      sector: string;
      distress_days: number;
      cash_minor: string | number;
      is_admin: boolean;
    }>(
      `SELECT c.company_id, c.display_name, c.ownership, c.status, c.sector, c.distress_days,
              COALESCE(a.balance_minor, 0) AS cash_minor,
              EXISTS (SELECT 1 FROM economy_company_admin ca
                       WHERE ca.world_id = c.world_id AND ca.company_id = c.company_id
                         AND ca.character_id = $3) AS is_admin
         FROM economy_company c
         LEFT JOIN economy_account a ON a.world_id = c.world_id AND a.id = c.wallet_account_id
        WHERE c.world_id = $1 AND c.company_id = $2`,
      [worldId, companyId, characterId],
    );
    const found = row.rows[0];
    if (found === undefined) throw new EconomyError('product_not_found', 'empresa no existe', 404);
    return {
      companyId: found.company_id,
      displayName: found.display_name,
      ownership: found.ownership,
      status: found.status as CompanyView['status'],
      sector: found.sector,
      cashMinor: asInt(found.cash_minor, 'cash_minor'),
      distressDays: found.distress_days,
      isAdmin: found.is_admin,
    };
  }

  async #facilities(
    client: PoolClient,
    worldId: string,
    companyId: string,
  ): Promise<readonly FacilityView[]> {
    const rows = await client.query<{
      facility_id: string;
      company_id: string;
      display_name: string;
      facility_kind: string;
      capacity_units: string | number;
      status: string;
      maintenance_bp: number;
      raw_warehouse_id: string;
      output_warehouse_id: string;
      recipe_ids: unknown;
    }>(
      `SELECT f.facility_id, f.company_id, f.display_name, f.facility_kind, f.capacity_units,
              f.status, f.maintenance_bp, f.raw_warehouse_id, f.output_warehouse_id,
              COALESCE(json_agg(fr.recipe_id ORDER BY fr.recipe_id)
                       FILTER (WHERE fr.recipe_id IS NOT NULL), '[]'::json) AS recipe_ids
         FROM economy_facility f
         LEFT JOIN economy_facility_recipe fr
           ON fr.world_id = f.world_id AND fr.facility_id = f.facility_id
        WHERE f.world_id = $1 AND f.company_id = $2
        GROUP BY f.world_id, f.facility_id
        ORDER BY f.facility_id`,
      [worldId, companyId],
    );
    return rows.rows.map((row) => ({
      facilityId: row.facility_id,
      companyId: row.company_id,
      displayName: row.display_name,
      facilityKind: row.facility_kind,
      capacityUnits: asInt(row.capacity_units, 'capacity_units'),
      status: row.status,
      maintenanceBp: row.maintenance_bp,
      rawWarehouseId: row.raw_warehouse_id,
      outputWarehouseId: row.output_warehouse_id,
      recipeIds: row.recipe_ids as string[],
    }));
  }

  async #warehouses(
    client: PoolClient,
    worldId: string,
    companyId: string,
  ): Promise<readonly WarehouseView[]> {
    const rows = await client.query<{
      warehouse_id: string;
      company_id: string | null;
      display_name: string;
      warehouse_kind: string;
      capacity_units: string | number;
      used_units: string | number;
    }>(
      `SELECT w.warehouse_id, w.company_id, w.display_name, w.warehouse_kind, w.capacity_units,
              COALESCE((SELECT sum(l.quantity_units) FROM economy_inventory_lot l
                         WHERE l.world_id = w.world_id AND l.warehouse_id = w.warehouse_id
                           AND l.status IN ('available', 'reserved', 'in_transit')), 0) AS used_units
         FROM economy_warehouse w
        WHERE w.world_id = $1 AND w.company_id = $2
        ORDER BY w.warehouse_id`,
      [worldId, companyId],
    );
    return rows.rows.map((row) => ({
      warehouseId: row.warehouse_id,
      companyId: row.company_id,
      displayName: row.display_name,
      warehouseKind: row.warehouse_kind,
      capacityUnits: asInt(row.capacity_units, 'capacity_units'),
      usedUnits: asInt(row.used_units, 'used_units'),
    }));
  }

  async #inventory(
    client: PoolClient,
    worldId: string,
    companyId: string,
  ): Promise<readonly InventoryLotView[]> {
    const rows = await client.query<{
      lot_id: string;
      warehouse_id: string;
      good_id: string;
      display_name: string;
      quantity_units: string | number;
      reserved_units: string | number;
      unit_cost_minor: string | number;
      quality_bp: number;
      status: string;
      source: string;
      expires_at_ms: string | number | null;
    }>(
      `SELECT l.lot_id, l.warehouse_id, l.good_id, g.display_name, l.quantity_units,
              l.reserved_units, l.unit_cost_minor, l.quality_bp, l.status, l.source, l.expires_at_ms
         FROM economy_inventory_lot l
         JOIN economy_good g ON g.world_id = l.world_id AND g.good_id = l.good_id
        WHERE l.world_id = $1 AND l.company_id = $2 AND l.quantity_units > 0
        ORDER BY l.warehouse_id, l.good_id, l.produced_at_ms, l.lot_id`,
      [worldId, companyId],
    );
    return rows.rows.map((row) => ({
      lotId: row.lot_id,
      warehouseId: row.warehouse_id,
      goodId: row.good_id,
      displayName: row.display_name,
      units: asInt(row.quantity_units, 'quantity_units'),
      reservedUnits: asInt(row.reserved_units, 'reserved_units'),
      unitCostMinor: asInt(row.unit_cost_minor, 'unit_cost_minor'),
      qualityBp: row.quality_bp,
      status: row.status,
      source: row.source,
      expiresAtMs: row.expires_at_ms === null ? null : asInt(row.expires_at_ms, 'expires_at_ms'),
    }));
  }

  async #reservations(
    client: PoolClient,
    worldId: string,
    companyId: string,
  ): Promise<readonly InventoryReservationView[]> {
    const rows = await client.query<{
      reservation_id: string;
      lot_id: string;
      warehouse_id: string;
      good_id: string;
      owner_kind: string;
      owner_id: string;
      units: string | number;
      status: string;
      source_ref: string;
      created_at: Date;
    }>(
      `SELECT r.reservation_id, r.lot_id, r.warehouse_id, r.good_id, r.owner_kind,
              r.owner_id, r.units, r.status, r.source_ref, r.created_at
         FROM economy_inventory_reservation r
         JOIN economy_inventory_lot l ON l.world_id = r.world_id AND l.lot_id = r.lot_id
        WHERE r.world_id = $1 AND l.company_id = $2 AND r.status = 'active'
        ORDER BY r.created_at, r.reservation_id`,
      [worldId, companyId],
    );
    return rows.rows.map((row) => this.#reservationView(row));
  }

  #reservationView(row: {
    reservation_id: string;
    lot_id: string;
    warehouse_id: string;
    good_id: string;
    owner_kind: string;
    owner_id: string;
    units: string | number;
    status: string;
    source_ref: string;
    created_at: Date;
  }): InventoryReservationView {
    return {
      reservationId: row.reservation_id,
      lotId: row.lot_id,
      warehouseId: row.warehouse_id,
      goodId: row.good_id,
      ownerKind: row.owner_kind,
      ownerId: row.owner_id,
      units: asInt(row.units, 'reservation units'),
      status: row.status,
      sourceRef: row.source_ref,
      createdAt: row.created_at.toISOString(),
    };
  }

  async #productionOrders(
    client: PoolClient,
    worldId: string,
    companyId: string,
  ): Promise<readonly ProductionOrderView[]> {
    const rows = await client.query<{
      order_id: string;
      company_id: string;
      facility_id: string;
      recipe_id: string;
      planned_units: string | number;
      produced_units: string | number;
      status: string;
      cost_minor: string | number;
      last_error: string;
      created_at: Date;
    }>(
      `SELECT order_id, company_id, facility_id, recipe_id, planned_units, produced_units,
              status, cost_minor, last_error, created_at
         FROM economy_production_order
        WHERE world_id = $1 AND company_id = $2
        ORDER BY created_at DESC, order_id
        LIMIT 100`,
      [worldId, companyId],
    );
    return rows.rows.map((row) => ({
      orderId: row.order_id,
      companyId: row.company_id,
      facilityId: row.facility_id,
      recipeId: row.recipe_id,
      plannedUnits: asInt(row.planned_units, 'planned_units'),
      producedUnits: asInt(row.produced_units, 'produced_units'),
      status: row.status,
      costMinor: asInt(row.cost_minor, 'cost_minor'),
      lastError: row.last_error,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async #jobs(
    client: PoolClient,
    worldId: string,
    companyId: string | null,
  ): Promise<readonly JobView[]> {
    const rows = await client.query<{
      job_id: string;
      company_id: string;
      facility_id: string | null;
      profession: string;
      positions: number;
      filled: number;
      wage_minor: string | number;
      shift: string;
      status: string;
    }>(
      `SELECT job_id, company_id, facility_id, profession, positions, filled, wage_minor, shift, status
         FROM economy_job j WHERE world_id = $1 AND (company_id = $2 OR ($2 IS NULL AND status='open' AND filled<positions AND EXISTS(SELECT 1 FROM economy_company c WHERE c.world_id=j.world_id AND c.company_id=j.company_id AND c.status='active'))) ORDER BY job_id`,
      [worldId, companyId],
    );
    return rows.rows.map((row) => ({
      jobId: row.job_id,
      companyId: row.company_id,
      facilityId: row.facility_id,
      profession: row.profession,
      positions: row.positions,
      filled: row.filled,
      wageMinor: asInt(row.wage_minor, 'wage_minor'),
      shift: row.shift,
      status: row.status,
    }));
  }

  async #payroll(
    client: PoolClient,
    worldId: string,
    companyId: string,
  ): Promise<readonly PayrollRunView[]> {
    const runs = await client.query<{
      run_id: string;
      company_id: string;
      day: Date;
      gross_minor: string | number;
      tax_minor: string | number;
      net_minor: string | number;
      paid_minor: string | number;
      status: string;
    }>(
      `SELECT run_id, company_id, day, gross_minor, tax_minor, net_minor, paid_minor, status
         FROM economy_payroll_run WHERE world_id = $1 AND company_id = $2
        ORDER BY day DESC LIMIT 30`,
      [worldId, companyId],
    );
    const result: PayrollRunView[] = [];
    for (const run of runs.rows) {
      const lines = await client.query<{
        employment_id: string;
        worker_kind: string;
        worker_id: string;
        gross_minor: string | number;
        tax_minor: string | number;
        net_minor: string | number;
        status: string;
      }>(
        `SELECT employment_id, worker_kind, worker_id, gross_minor, tax_minor, net_minor, status
           FROM economy_payroll_line WHERE world_id = $1 AND run_id = $2 ORDER BY employment_id`,
        [worldId, run.run_id],
      );
      result.push({
        runId: run.run_id,
        companyId: run.company_id,
        day: run.day.toISOString().slice(0, 10),
        grossMinor: asInt(run.gross_minor, 'gross_minor'),
        taxMinor: asInt(run.tax_minor, 'tax_minor'),
        netMinor: asInt(run.net_minor, 'net_minor'),
        paidMinor: asInt(run.paid_minor, 'paid_minor'),
        status: run.status,
        lines: lines.rows.map((line) => ({
          employmentId: line.employment_id,
          workerKind: line.worker_kind,
          workerId: line.worker_id,
          grossMinor: asInt(line.gross_minor, 'gross_minor'),
          taxMinor: asInt(line.tax_minor, 'tax_minor'),
          netMinor: asInt(line.net_minor, 'net_minor'),
          status: line.status,
        })),
      });
    }
    return result;
  }

  async #shipments(
    client: PoolClient,
    worldId: string,
    companyId: string,
  ): Promise<readonly ShipmentView[]> {
    const rows = await client.query<{
      shipment_id: string;
      order_id: string;
      good_id: string;
      units: string | number;
      origin_warehouse_id: string;
      dest_warehouse_id: string;
      distance_km: number;
      depart_tick: string | number;
      arrive_tick: string | number;
      status: string;
      loss_bp: number;
      freight_minor: string | number;
    }>(
      `SELECT s.shipment_id, s.order_id, s.good_id, s.units, s.origin_warehouse_id,
              s.dest_warehouse_id, s.distance_km, s.depart_tick, s.arrive_tick, s.status,
              s.loss_bp, s.freight_minor
         FROM economy_shipment s
         JOIN economy_supplier_order o ON o.world_id = s.world_id AND o.order_id = s.order_id
        WHERE s.world_id = $1 AND (o.buyer_company_id = $2 OR o.supplier_company_id = $2)
        ORDER BY s.created_at DESC LIMIT 100`,
      [worldId, companyId],
    );
    return rows.rows.map((row) => ({
      shipmentId: row.shipment_id,
      orderId: row.order_id,
      goodId: row.good_id,
      units: asInt(row.units, 'units'),
      originWarehouseId: row.origin_warehouse_id,
      destWarehouseId: row.dest_warehouse_id,
      distanceKm: row.distance_km,
      departTick: asInt(row.depart_tick, 'depart_tick'),
      arriveTick: asInt(row.arrive_tick, 'arrive_tick'),
      status: row.status,
      lossBp: row.loss_bp,
      freightMinor: asInt(row.freight_minor, 'freight_minor'),
    }));
  }

  async listShipments(
    worldId: string,
    companyId: string,
    characterId: string,
  ): Promise<readonly ShipmentView[]> {
    return this.#withRead(async (client) => {
      await this.#assertCompanyAdmin(client, worldId, companyId, characterId);
      return this.#shipments(client, worldId, companyId);
    });
  }

  async listSuppliers(
    worldId: string,
    companyId: string,
    characterId: string,
    goodId?: string,
  ): Promise<readonly SupplierOfferView[]> {
    return this.#withRead(async (client) => {
      await this.#assertCompanyAdmin(client, worldId, companyId, characterId);
      const nowMs = await this.#worldNowMs(client, worldId);
      const rows = await client.query<{
        supplier_company_id: string;
        supplier_display_name: string;
        good_id: string;
        good_display_name: string;
        available_units: string | number;
        unit_price_minor: string | number;
        updated_cycle: string | number;
      }>(
        `SELECT l.company_id AS supplier_company_id, c.display_name AS supplier_display_name,
                l.good_id, g.display_name AS good_display_name,
                sum(l.quantity_units - l.reserved_units) AS available_units,
                ps.price_minor AS unit_price_minor, ps.updated_cycle
           FROM economy_inventory_lot l
           JOIN economy_warehouse w
             ON w.world_id = l.world_id AND w.warehouse_id = l.warehouse_id
           JOIN economy_company c
             ON c.world_id = l.world_id AND c.company_id = l.company_id
           JOIN economy_good g
             ON g.world_id = l.world_id AND g.good_id = l.good_id
           JOIN economy_price_state ps
             ON ps.world_id = l.world_id AND ps.good_id = l.good_id
          WHERE l.world_id = $1 AND l.company_id IS NOT NULL AND l.company_id <> $2
            AND c.status = 'active' AND l.status = 'available'
            AND l.quantity_units - l.reserved_units > 0
            AND (l.expires_at_ms IS NULL OR l.expires_at_ms > $3)
            AND w.warehouse_kind IN ('finished', 'retail')
            AND ($4::text IS NULL OR l.good_id = $4)
          GROUP BY l.company_id, c.display_name, l.good_id, g.display_name,
                   ps.price_minor, ps.updated_cycle
          HAVING sum(l.quantity_units - l.reserved_units) > 0
          ORDER BY l.good_id, available_units DESC, l.company_id
          LIMIT 200`,
        [worldId, companyId, nowMs, goodId ?? null],
      );
      return rows.rows.map((row) => ({
        supplierCompanyId: row.supplier_company_id,
        supplierDisplayName: row.supplier_display_name,
        goodId: row.good_id,
        goodDisplayName: row.good_display_name,
        availableUnits: asInt(row.available_units, 'available_units'),
        unitPriceMinor: asInt(row.unit_price_minor, 'unit_price_minor'),
        updatedCycle: asInt(row.updated_cycle, 'updated_cycle'),
      }));
    });
  }

  async listSupplierOrders(
    worldId: string,
    companyId: string,
    characterId: string,
  ): Promise<readonly SupplierOrderView[]> {
    return this.#withRead(async (client) => {
      await this.#assertCompanyAdmin(client, worldId, companyId, characterId);
      const rows = await client.query<{
        order_id: string;
        buyer_company_id: string;
        supplier_company_id: string;
        supplier_display_name: string;
        good_id: string;
        units: string | number;
        unit_price_minor: string | number;
        freight_minor: string | number;
        total_minor: string | number;
        escrow_minor: string | number;
        status: string;
        created_at: Date;
        shipment_status: string | null;
        arrive_tick: string | number | null;
      }>(
        `SELECT o.order_id, o.buyer_company_id, o.supplier_company_id,
                c.display_name AS supplier_display_name, o.good_id, o.units,
                o.unit_price_minor, o.freight_minor, o.total_minor, o.escrow_minor,
                o.status, o.created_at, s.status AS shipment_status, s.arrive_tick
           FROM economy_supplier_order o
           JOIN economy_company c
             ON c.world_id = o.world_id AND c.company_id = o.supplier_company_id
           LEFT JOIN economy_shipment s
             ON s.world_id = o.world_id AND s.order_id = o.order_id
          WHERE o.world_id = $1 AND o.buyer_company_id = $2
          ORDER BY o.created_at DESC
          LIMIT 100`,
        [worldId, companyId],
      );
      return rows.rows.map((row) => ({
        orderId: row.order_id,
        buyerCompanyId: row.buyer_company_id,
        supplierCompanyId: row.supplier_company_id,
        supplierDisplayName: row.supplier_display_name,
        goodId: row.good_id,
        units: asInt(row.units, 'units'),
        unitPriceMinor: asInt(row.unit_price_minor, 'unit_price_minor'),
        freightMinor: asInt(row.freight_minor, 'freight_minor'),
        totalMinor: asInt(row.total_minor, 'total_minor'),
        escrowMinor: asInt(row.escrow_minor, 'escrow_minor'),
        status: row.status,
        createdAt: row.created_at.toISOString(),
        ...(row.shipment_status === null ? {} : { shipmentStatus: row.shipment_status }),
        ...(row.arrive_tick === null ? {} : { arriveTick: asInt(row.arrive_tick, 'arrive_tick') }),
      }));
    });
  }

  async listHouseholds(worldId: string): Promise<readonly HouseholdView[]> {
    return this.#withRead(async (client) => {
      const rows = await client.query<{
        cohort_id: string;
        display_name: string;
        territory_code: string;
        population: number;
        employed_bp: number;
        balance_minor: string | number;
        need_profile: unknown;
      }>(
        `SELECT h.cohort_id, h.display_name, h.territory_code, h.population, h.employed_bp,
                COALESCE(a.balance_minor, 0) AS balance_minor, h.need_profile
           FROM economy_household_cohort h
           LEFT JOIN economy_account a ON a.world_id = h.world_id AND a.id = h.wallet_account_id
          WHERE h.world_id = $1 AND h.active ORDER BY h.cohort_id`,
        [worldId],
      );
      return rows.rows.map((row) => ({
        cohortId: row.cohort_id,
        displayName: row.display_name,
        territoryCode: row.territory_code,
        population: row.population,
        employedBp: row.employed_bp,
        balanceMinor: asInt(row.balance_minor, 'balance_minor'),
        needs: (row.need_profile as { goodId: string; perCapitaMilliUnits: number }[]).map(
          (need) => ({
            goodId: need.goodId,
            perCapitaMilliUnits: need.perCapitaMilliUnits,
          }),
        ),
      }));
    });
  }

  async listIndicators(worldId: string, limit: number): Promise<readonly IndicatorView[]> {
    return this.#withRead(async (client) => {
      const rows = await client.query<{
        cycle_no: string | number;
        money_supply_minor: string | number;
        inflation_bp: number;
        production_units: string | number;
        consumption_units: string | number;
        unemployment_bp: number;
        avg_wage_minor: string | number;
        unsatisfied_units: string | number;
        imports_minor: string | number;
        exports_minor: string | number;
        treasury_cash_minor: string | number;
        created_at: Date;
      }>(
        `SELECT * FROM economy_indicator_snapshot WHERE world_id = $1
          ORDER BY cycle_no DESC LIMIT $2`,
        [worldId, Math.max(1, Math.min(365, limit))],
      );
      return rows.rows.map((row) => ({
        cycleNo: asInt(row.cycle_no, 'cycle_no'),
        moneySupplyMinor: asInt(row.money_supply_minor, 'money_supply_minor'),
        inflationBp: row.inflation_bp,
        productionUnits: asInt(row.production_units, 'production_units'),
        consumptionUnits: asInt(row.consumption_units, 'consumption_units'),
        unemploymentBp: row.unemployment_bp,
        avgWageMinor: asInt(row.avg_wage_minor, 'avg_wage_minor'),
        unsatisfiedUnits: asInt(row.unsatisfied_units, 'unsatisfied_units'),
        importsMinor: asInt(row.imports_minor, 'imports_minor'),
        exportsMinor: asInt(row.exports_minor, 'exports_minor'),
        treasuryCashMinor: asInt(row.treasury_cash_minor, 'treasury_cash_minor'),
        createdAt: row.created_at.toISOString(),
      }));
    });
  }

  async reserveInventory(request: ReserveInventoryRequest): Promise<InventoryReservationView> {
    return this.#withTransaction(async (client) => {
      const check = await this.#checkOperation<InventoryReservationView>(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        'economy.inventory.reserve',
        request,
      );
      if (check.replay !== null) return check.replay;
      if (!Number.isSafeInteger(request.units) || request.units < 1) {
        throw new EconomyError('invalid_units', 'unidades inválidas');
      }
      await this.#assertCompanyAdmin(
        client,
        request.worldId,
        request.companyId,
        request.characterId,
      );
      const company = await client.query<{ status: string }>(
        `SELECT status FROM economy_company WHERE world_id = $1 AND company_id = $2`,
        [request.worldId, request.companyId],
      );
      if (company.rows[0]?.status !== 'active') {
        throw new EconomyError('policy_denied', 'la empresa no está activa', 409);
      }
      const nowMs = await this.#worldNowMs(client, request.worldId);
      const lot = await client.query<LotRow>(
        `SELECT l.* FROM economy_inventory_lot l
           JOIN economy_warehouse w ON w.world_id = l.world_id AND w.warehouse_id = l.warehouse_id
          WHERE l.world_id = $1 AND l.company_id = $2 AND l.good_id = $3
            AND l.status = 'available'
            AND l.quantity_units - l.reserved_units >= $4
            AND (l.expires_at_ms IS NULL OR l.expires_at_ms > $5)
            AND ($6::text IS NULL OR l.warehouse_id = $6)
          ORDER BY l.produced_at_ms, l.lot_id
          LIMIT 1
          FOR UPDATE`,
        [
          request.worldId,
          request.companyId,
          request.goodId,
          request.units,
          nowMs,
          request.warehouseId ?? null,
        ],
      );
      const lotRow = lot.rows[0];
      if (lotRow === undefined) {
        throw new EconomyError('inventory_insufficient', 'no hay existencias disponibles');
      }
      const updated = await client.query(
        `UPDATE economy_inventory_lot
            SET reserved_units = reserved_units + $3, updated_at = now()
          WHERE world_id = $1 AND lot_id = $2
            AND quantity_units - reserved_units >= $3
          RETURNING lot_id`,
        [request.worldId, lotRow.lot_id, request.units],
      );
      if (updated.rowCount !== 1) {
        throw new EconomyError('inventory_insufficient', 'reserva concurrente insuficiente');
      }
      const reservationId = stableUuid(
        `reservation:${request.worldId}:${request.characterId}:${request.idempotencyKey}`,
      );
      const reservationKey = stableUuid(
        `reservation-key:${request.worldId}:${request.characterId}:${request.idempotencyKey}`,
      );
      const inserted = await client.query<{ reservation_id: string }>(
        `INSERT INTO economy_inventory_reservation
           (world_id, reservation_id, lot_id, warehouse_id, good_id, owner_kind, owner_id,
            units, status, source_ref, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,'firm',$6,$7,'active',$8,$9)
         ON CONFLICT (world_id, idempotency_key) DO NOTHING
         RETURNING reservation_id`,
        [
          request.worldId,
          reservationId,
          lotRow.lot_id,
          lotRow.warehouse_id,
          lotRow.good_id,
          request.companyId,
          request.units,
          request.sourceRef ?? '',
          reservationKey,
        ],
      );
      if (inserted.rowCount !== 1) {
        const reverted = await client.query(
          `UPDATE economy_inventory_lot
              SET reserved_units = reserved_units - $3, updated_at = now()
            WHERE world_id = $1 AND lot_id = $2 AND reserved_units >= $3`,
          [request.worldId, lotRow.lot_id, request.units],
        );
        if (reverted.rowCount !== 1) {
          throw new EconomyError('policy_denied', 'reserva concurrente inconsistente', 409);
        }
        const existing = await client.query<{
          reservation_id: string;
          lot_id: string;
          warehouse_id: string;
          good_id: string;
          owner_kind: string;
          owner_id: string;
          units: string | number;
          status: string;
          source_ref: string;
          created_at: Date;
        }>(
          `SELECT reservation_id, lot_id, warehouse_id, good_id, owner_kind, owner_id,
                  units, status, source_ref, created_at
             FROM economy_inventory_reservation
            WHERE world_id = $1 AND idempotency_key = $2`,
          [request.worldId, reservationKey],
        );
        const existingRow = existing.rows[0];
        if (existingRow === undefined) {
          throw new EconomyError('policy_denied', 'reserva concurrente inconsistente', 409);
        }
        return this.#reservationView(existingRow);
      }
      const row = await client.query<{
        reservation_id: string;
        lot_id: string;
        warehouse_id: string;
        good_id: string;
        owner_kind: string;
        owner_id: string;
        units: string | number;
        status: string;
        source_ref: string;
        created_at: Date;
      }>(
        `SELECT reservation_id, lot_id, warehouse_id, good_id, owner_kind, owner_id,
                units, status, source_ref, created_at
           FROM economy_inventory_reservation
          WHERE world_id = $1 AND reservation_id = $2`,
        [request.worldId, reservationId],
      );
      const view = this.#reservationView(row.rows[0]!);
      await this.#storeOperation(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        check.hash,
        view,
      );
      return view;
    });
  }

  async releaseInventory(request: ReleaseInventoryRequest): Promise<InventoryReservationView> {
    return this.#withTransaction(async (client) => {
      const check = await this.#checkOperation<InventoryReservationView>(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        'economy.inventory.release',
        request,
      );
      if (check.replay !== null) return check.replay;
      const row = await client.query<{
        reservation_id: string;
        lot_id: string;
        warehouse_id: string;
        good_id: string;
        owner_kind: string;
        owner_id: string;
        units: string | number;
        status: string;
        source_ref: string;
        created_at: Date;
        company_id: string | null;
      }>(
        `SELECT r.reservation_id, r.lot_id, r.warehouse_id, r.good_id, r.owner_kind,
                r.owner_id, r.units, r.status, r.source_ref, r.created_at, l.company_id
           FROM economy_inventory_reservation r
           JOIN economy_inventory_lot l ON l.world_id = r.world_id AND l.lot_id = r.lot_id
          WHERE r.world_id = $1 AND r.reservation_id = $2
          FOR UPDATE`,
        [request.worldId, request.reservationId],
      );
      const found = row.rows[0];
      if (found === undefined) {
        throw new EconomyError('product_not_found', 'reserva no existe', 404);
      }
      if (found.company_id !== null) {
        await this.#assertCompanyAdmin(
          client,
          request.worldId,
          found.company_id,
          request.characterId,
        );
      }
      if (found.status === 'active') {
        const units = asInt(found.units, 'reservation units');
        const updated = await client.query(
          `UPDATE economy_inventory_lot
              SET reserved_units = reserved_units - $3, updated_at = now()
            WHERE world_id = $1 AND lot_id = $2 AND reserved_units >= $3`,
          [request.worldId, found.lot_id, units],
        );
        if (updated.rowCount !== 1) {
          throw new EconomyError('inventory_insufficient', 'reserva inconsistente');
        }
        await client.query(
          `UPDATE economy_inventory_reservation
              SET status = 'released', updated_at = now()
            WHERE world_id = $1 AND reservation_id = $2`,
          [request.worldId, found.reservation_id],
        );
        found.status = 'released';
      }
      const view = this.#reservationView(found);
      await this.#storeOperation(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        check.hash,
        view,
      );
      return view;
    });
  }

  async createProductionOrder(request: CreateProductionOrderRequest): Promise<ProductionOrderView> {
    return this.#withTransaction(async (client) => {
      const check = await this.#checkOperation<ProductionOrderView>(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        'economy.production.create',
        request,
      );
      if (check.replay !== null) return check.replay;
      await this.#assertCompanyAdmin(
        client,
        request.worldId,
        request.companyId,
        request.characterId,
      );
      const company = await client.query<{ status: string }>(
        `SELECT status FROM economy_company WHERE world_id = $1 AND company_id = $2`,
        [request.worldId, request.companyId],
      );
      if (company.rows[0]?.status !== 'active') {
        throw new EconomyError('policy_denied', 'la empresa no está activa', 409);
      }
      const facility = await client.query<{
        capacity_units: string | number;
        recipe_id: string | null;
      }>(
        `SELECT f.capacity_units, fr.recipe_id
           FROM economy_facility f
           LEFT JOIN economy_facility_recipe fr
             ON fr.world_id = f.world_id AND fr.facility_id = f.facility_id
            AND fr.recipe_id = $3
          WHERE f.world_id = $1 AND f.facility_id = $2 AND f.company_id = $4`,
        [request.worldId, request.facilityId, request.recipeId, request.companyId],
      );
      const facilityRow = facility.rows[0];
      if (facilityRow === undefined || facilityRow.recipe_id === null) {
        throw new EconomyError('policy_denied', 'la instalación no admite esa receta', 422);
      }
      if (
        request.plannedUnits < 1 ||
        request.plannedUnits > asInt(facilityRow.capacity_units, 'capacity')
      ) {
        throw new EconomyError('invalid_units', 'cantidad planificada fuera de capacidad', 422);
      }
      const orderId = randomUUID();
      const clock = await this.#worldClock(client, request.worldId);
      const createdCycle = utcCycle(clock.epochMs, clock.nowMs);
      await client.query(
        `INSERT INTO economy_production_order
           (world_id, order_id, company_id, facility_id, recipe_id, planned_units, status,
            created_cycle, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,'scheduled',$7,$8)`,
        [
          request.worldId,
          orderId,
          request.companyId,
          request.facilityId,
          request.recipeId,
          request.plannedUnits,
          createdCycle,
          internalKey(request),
        ],
      );
      const view = await this.#productionOrderView(client, request.worldId, orderId);
      await this.#storeOperation(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        check.hash,
        view,
      );
      return view;
    });
  }

  async scheduleProductionOrder(request: ScheduleProductionRequest): Promise<ProductionOrderView> {
    return this.#withTransaction(async (client) => {
      const check = await this.#checkOperation<ProductionOrderView>(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        'economy.production.schedule',
        request,
      );
      if (check.replay !== null) return check.replay;
      const row = await client.query<{ company_id: string; status: string }>(
        `SELECT company_id, status FROM economy_production_order
          WHERE world_id = $1 AND order_id = $2 FOR UPDATE`,
        [request.worldId, request.orderId],
      );
      const order = row.rows[0];
      if (order === undefined) throw new EconomyError('product_not_found', 'orden no existe', 404);
      await this.#assertCompanyAdmin(
        client,
        request.worldId,
        order.company_id,
        request.characterId,
      );
      if (!['draft', 'waiting_materials', 'paused'].includes(order.status)) {
        throw new EconomyError('policy_denied', 'la orden no se puede programar', 409);
      }
      await client.query(
        `UPDATE economy_production_order SET status = 'scheduled', updated_at = now()
          WHERE world_id = $1 AND order_id = $2`,
        [request.worldId, request.orderId],
      );
      const view = await this.#productionOrderView(client, request.worldId, request.orderId);
      await this.#storeOperation(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        check.hash,
        view,
      );
      return view;
    });
  }

  async #productionOrderView(
    client: PoolClient,
    worldId: string,
    orderId: string,
  ): Promise<ProductionOrderView> {
    const row = await client.query<{
      order_id: string;
      company_id: string;
      facility_id: string;
      recipe_id: string;
      planned_units: string | number;
      produced_units: string | number;
      status: string;
      cost_minor: string | number;
      last_error: string;
      created_at: Date;
    }>(
      `SELECT order_id, company_id, facility_id, recipe_id, planned_units, produced_units,
              status, cost_minor, last_error, created_at
         FROM economy_production_order WHERE world_id = $1 AND order_id = $2`,
      [worldId, orderId],
    );
    const found = row.rows[0];
    if (found === undefined) throw new EconomyError('product_not_found', 'orden no existe', 404);
    return {
      orderId: found.order_id,
      companyId: found.company_id,
      facilityId: found.facility_id,
      recipeId: found.recipe_id,
      plannedUnits: asInt(found.planned_units, 'planned_units'),
      producedUnits: asInt(found.produced_units, 'produced_units'),
      status: found.status,
      costMinor: asInt(found.cost_minor, 'cost_minor'),
      lastError: found.last_error,
      createdAt: found.created_at.toISOString(),
    };
  }

  async acquireCompany(request: AcquireCompanyRequest): Promise<CompanyView> {
    return this.#withTransaction(async (client) => {
      const check = await this.#checkOperation<CompanyView>(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        'economy.company.acquire',
        request,
      );
      if (check.replay !== null) return check.replay;
      const row = await client.query<{
        company_id: string;
        ownership: string;
        status: string;
      }>(
        `SELECT company_id, ownership, status FROM economy_company
          WHERE world_id = $1 AND company_id = $2 FOR UPDATE`,
        [request.worldId, request.companyId],
      );
      const company = row.rows[0];
      if (company === undefined)
        throw new EconomyError('product_not_found', 'empresa no existe', 404);
      if (!['private', 'cooperative', 'individual'].includes(company.ownership)) {
        throw new EconomyError(
          'policy_denied',
          'solo se adquieren empresas privadas o cooperativas',
          403,
        );
      }
      if (company.status !== 'active') {
        throw new EconomyError('policy_denied', 'la empresa no está activa', 409);
      }
      const admins = await client.query(
        `SELECT 1 FROM economy_company_admin WHERE world_id = $1 AND company_id = $2`,
        [request.worldId, request.companyId],
      );
      if (admins.rowCount !== 0) {
        throw new EconomyError('policy_denied', 'la empresa ya tiene titular', 409);
      }
      const price = this.#rules.companyAcquisitionMinor;
      const wallet = await this.#ensureWallet(
        client,
        request.worldId,
        'character',
        request.characterId,
      );
      const treasury = await this.#systemAccount(client, request.worldId, 'TREASURY_MAIN');
      await this.#postJournal(client, request.worldId, {
        operation: 'economy.company.acquire',
        ruleSet: WORLD_RULE_SET_ID,
        actorId: request.characterId,
        idempotencyKey: `${internalKey(request)}:journal`,
        memo: `adquisición de ${request.companyId} (TEST_ONLY)`,
        lines: [
          { accountId: wallet.id, amountMinor: -price },
          { accountId: treasury.id, amountMinor: price },
        ],
      });
      await client.query(
        `INSERT INTO economy_company_admin (world_id, company_id, character_id, role)
         VALUES ($1,$2,$3,'owner') ON CONFLICT DO NOTHING`,
        [request.worldId, request.companyId, request.characterId],
      );
      const view = await this.#companyView(
        client,
        request.worldId,
        request.companyId,
        request.characterId,
      );
      await this.#storeOperation(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        check.hash,
        view,
      );
      return view;
    });
  }

  async grantCompanyAdmin(
    request: GrantCompanyAdminRequest,
  ): Promise<{ readonly granted: boolean }> {
    return this.#withTransaction(async (client) => {
      const check = await this.#checkOperation<{ granted: boolean }>(
        client,
        request.worldId,
        `admin:${request.adminActor}`,
        request.idempotencyKey,
        'economy.company.grant_admin',
        request,
      );
      if (check.replay !== null) return check.replay;
      const company = await client.query(
        `SELECT 1 FROM economy_company WHERE world_id = $1 AND company_id = $2`,
        [request.worldId, request.companyId],
      );
      if (company.rowCount !== 1)
        throw new EconomyError('product_not_found', 'empresa no existe', 404);
      await client.query(
        `INSERT INTO economy_company_admin (world_id, company_id, character_id, role)
         VALUES ($1,$2,$3,$4) ON CONFLICT (world_id, company_id, character_id)
         DO UPDATE SET role = EXCLUDED.role`,
        [request.worldId, request.companyId, request.characterId, request.role],
      );
      const result = { granted: true };
      await this.#storeOperation(
        client,
        request.worldId,
        `admin:${request.adminActor}`,
        request.idempotencyKey,
        check.hash,
        result,
      );
      return result;
    });
  }

  async applyForJob(request: ApplyForJobRequest): Promise<EmploymentView> {
    return this.#withTransaction(async (client) => {
      const check = await this.#checkOperation<EmploymentView>(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        'economy.job.apply',
        request,
      );
      if (check.replay !== null) return check.replay;
      const jobRow = await client.query<{
        job_id: string;
        company_id: string;
        positions: number;
        filled: number;
        wage_minor: string | number;
        status: string;
        company_status: string;
      }>(
        `SELECT j.job_id, j.company_id, j.positions, j.filled, j.wage_minor, j.status,
                c.status AS company_status
           FROM economy_job j
           JOIN economy_company c ON c.world_id = j.world_id AND c.company_id = j.company_id
          WHERE j.world_id = $1 AND j.job_id = $2 FOR UPDATE OF j`,
        [request.worldId, request.jobId],
      );
      const job = jobRow.rows[0];
      if (job === undefined) throw new EconomyError('product_not_found', 'puesto no existe', 404);
      if (job.company_status !== 'active') {
        throw new EconomyError('policy_denied', 'la empresa no está activa', 409);
      }
      if (job.status === 'closed' || job.filled >= job.positions) {
        throw new EconomyError('policy_denied', 'el puesto no tiene vacantes', 409);
      }
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `job-application:${request.worldId}:${request.characterId}`,
      ]);
      const active = await client.query(
        `SELECT 1 FROM economy_employment
          WHERE world_id = $1 AND worker_kind = 'character' AND worker_id = $2 AND status = 'active'`,
        [request.worldId, request.characterId],
      );
      if (active.rowCount !== 0) {
        throw new EconomyError('policy_denied', 'el personaje ya tiene empleo activo', 409);
      }
      const { nowMs } = await this.#worldClock(client, request.worldId);
      const employmentId = randomUUID();
      const wage = asInt(job.wage_minor, 'wage_minor');
      await client.query(
        `INSERT INTO economy_employment
           (world_id, employment_id, job_id, worker_kind, worker_id, positions, wage_minor, status, started_at)
         VALUES ($1,$2,$3,'character',$4,1,$5,'active',$6)`,
        [request.worldId, employmentId, request.jobId, request.characterId, wage, new Date(nowMs)],
      );
      const filled = job.filled + 1;
      await client.query(
        `UPDATE economy_job SET filled = $3,
                status = CASE WHEN $3 >= positions THEN 'filled' ELSE 'open' END, updated_at = now()
          WHERE world_id = $1 AND job_id = $2`,
        [request.worldId, request.jobId, filled],
      );
      const view: EmploymentView = {
        employmentId,
        jobId: request.jobId,
        workerKind: 'character',
        workerId: request.characterId,
        wageMinor: wage,
        status: 'active',
      };
      await this.#storeOperation(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        check.hash,
        view,
      );
      return view;
    });
  }

  async buyRetail(request: BuyRetailRequest): Promise<{
    readonly purchaseId: string;
    readonly units: number;
    readonly unitPriceMinor: number;
    readonly totalMinor: number;
    readonly taxMinor: number;
    readonly cupBalanceMinor: number;
    readonly replayed: boolean;
  }> {
    type Result = {
      purchaseId: string;
      units: number;
      unitPriceMinor: number;
      totalMinor: number;
      taxMinor: number;
      cupBalanceMinor: number;
      replayed: boolean;
    };
    return this.#withTransaction(async (client) => {
      const check = await this.#checkOperation<Result>(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        'economy.retail.buy',
        request,
      );
      if (check.replay !== null) return { ...check.replay, replayed: true };
      if (!Number.isSafeInteger(request.units) || request.units < 1) {
        throw new EconomyError('invalid_units', 'unidades inválidas');
      }
      const nowMs = await this.#worldNowMs(client, request.worldId);
      const stock = await client.query<{ warehouse_id: string; units: string | number }>(
        `SELECT l.warehouse_id, sum(l.quantity_units - l.reserved_units) AS units
           FROM economy_inventory_lot l
           JOIN economy_warehouse w ON w.world_id = l.world_id AND w.warehouse_id = l.warehouse_id
          WHERE l.world_id = $1 AND w.company_id = $2 AND w.warehouse_kind = 'retail'
            AND l.good_id = $3 AND l.status = 'available'
            AND l.quantity_units - l.reserved_units > 0
            AND (l.expires_at_ms IS NULL OR l.expires_at_ms > $4)
          GROUP BY l.warehouse_id
          HAVING sum(l.quantity_units - l.reserved_units) >= $5
          ORDER BY l.warehouse_id LIMIT 1`,
        [request.worldId, request.companyId, request.goodId, nowMs, request.units],
      );
      const stockRow = stock.rows[0];
      if (stockRow === undefined || asInt(stockRow.units, 'units') < request.units) {
        throw new EconomyError(
          'inventory_insufficient',
          'la tienda no tiene existencias suficientes',
        );
      }
      const priceRow = await client.query<{ price_minor: string | number }>(
        `SELECT price_minor FROM economy_price_state WHERE world_id = $1 AND good_id = $2`,
        [request.worldId, request.goodId],
      );
      const wholesale = asInt(priceRow.rows[0]?.price_minor ?? 0, 'price_minor');
      if (wholesale <= 0) throw new EconomyError('product_not_found', 'bien sin precio', 404);
      const unitPriceMinor = retailPrice(wholesale, this.#rules.prices.retailMarkupBp);
      const gross = unitPriceMinor * request.units;
      const tax = Math.floor((gross * this.#rules.taxes.salesBp) / 10_000);
      const total = gross + tax;
      const buyer = await this.#ensureWallet(
        client,
        request.worldId,
        'character',
        request.characterId,
      );
      const seller = await this.#ensureWallet(client, request.worldId, 'firm', request.companyId);
      const treasury = await this.#systemAccount(client, request.worldId, 'TREASURY_MAIN');
      const purchaseId = randomUUID();
      await this.#consumeLots(client, {
        worldId: request.worldId,
        warehouseId: stockRow.warehouse_id,
        goodId: request.goodId,
        units: request.units,
        reason: 'sale',
        sourceRef: `retail:${purchaseId}`,
        idempotencyKey: `${internalKey(request)}:sale`,
        nowMs,
      });
      await this.#postJournal(client, request.worldId, {
        operation: 'economy.retail.sale',
        ruleSet: WORLD_RULE_SET_ID,
        actorId: request.characterId,
        idempotencyKey: `${internalKey(request)}:journal`,
        memo: `venta minorista de ${request.goodId}`,
        lines: [
          { accountId: buyer.id, amountMinor: -total },
          { accountId: seller.id, amountMinor: gross },
          { accountId: treasury.id, amountMinor: tax },
        ],
      });
      await this.#adjustAggregate(
        client,
        request.worldId,
        'character',
        request.characterId,
        request.goodId,
        request.units,
      );
      const refreshed = await client.query<{ balance_minor: string | number }>(
        `SELECT balance_minor FROM economy_account WHERE world_id = $1 AND id = $2`,
        [request.worldId, buyer.id],
      );
      const result: Result = {
        purchaseId,
        units: request.units,
        unitPriceMinor,
        totalMinor: total,
        taxMinor: tax,
        cupBalanceMinor: asInt(refreshed.rows[0]?.balance_minor ?? 0, 'balance'),
        replayed: false,
      };
      await this.#storeOperation(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        check.hash,
        result,
      );
      return result;
    });
  }

  // A cycle keeps all its row locks across orders. Serialize the entire batch
  // with manual supply orders before any warehouse or wallet is acquired.
  async #lockSupply(client: PoolClient, worldId: string): Promise<void> {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `supply:${worldId}`,
    ]);
  }

  async createSupplierOrder(request: CreateSupplierOrderRequest): Promise<SupplierOrderView> {
    return this.#withTransaction(async (client) => {
      await this.#lockSupply(client, request.worldId);
      const check = await this.#checkOperation<SupplierOrderView>(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        'economy.supplier.order',
        request,
      );
      if (check.replay !== null) return check.replay;
      await this.#assertCompanyAdmin(
        client,
        request.worldId,
        request.buyerCompanyId,
        request.characterId,
      );
      const view = await this.#createSupplierOrderTx(client, {
        worldId: request.worldId,
        buyerCompanyId: request.buyerCompanyId,
        supplierCompanyId: request.supplierCompanyId,
        goodId: request.goodId,
        units: request.units,
        idempotencyKey: internalKey(request),
        ...(await this.#worldClock(client, request.worldId)),
        actorId: request.characterId,
      });
      await this.#storeOperation(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        check.hash,
        view,
      );
      return view;
    });
  }

  #tickFromNow(): number {
    return Math.max(0, Math.floor((this.#now() - WORLD_EPOCH_MS) / 60_000));
  }

  async #createSupplierOrderTx(
    client: PoolClient,
    options: {
      readonly worldId: string;
      readonly buyerCompanyId: string;
      readonly supplierCompanyId: string;
      readonly goodId: string;
      readonly units: number;
      readonly idempotencyKey: string;
      readonly actorId: string;
      readonly tick: number;
      readonly nowMs?: number;
      readonly originWarehouseId?: string;
      readonly destWarehouseId?: string;
    },
  ): Promise<SupplierOrderView> {
    if (!Number.isSafeInteger(options.units) || options.units < 1) {
      throw new EconomyError('invalid_units', 'unidades inválidas');
    }
    const existing = await client.query<{ order_id: string }>(
      `SELECT order_id FROM economy_supplier_order
        WHERE world_id = $1 AND idempotency_key = $2 AND buyer_company_id=$3`,
      [options.worldId, options.idempotencyKey, options.buyerCompanyId],
    );
    const found = existing.rows[0];
    if (found !== undefined)
      return this.#supplierOrderView(client, options.worldId, found.order_id);
    if (options.buyerCompanyId === options.supplierCompanyId) {
      throw new EconomyError('policy_denied', 'una empresa no se compra a sí misma', 422);
    }
    const buyer = await client.query<{ status: string }>(
      `SELECT status FROM economy_company WHERE world_id = $1 AND company_id = $2`,
      [options.worldId, options.buyerCompanyId],
    );
    const supplier = await client.query<{ status: string }>(
      `SELECT status FROM economy_company WHERE world_id = $1 AND company_id = $2`,
      [options.worldId, options.supplierCompanyId],
    );
    if (buyer.rows[0]?.status !== 'active' || supplier.rows[0]?.status !== 'active') {
      throw new EconomyError('policy_denied', 'empresa compradora o proveedora inactiva', 409);
    }
    const origin = await client.query<{ warehouse_id: string; units: string | number }>(
      `SELECT l.warehouse_id, sum(l.quantity_units - l.reserved_units) AS units
         FROM economy_inventory_lot l
         JOIN economy_warehouse w ON w.world_id = l.world_id AND w.warehouse_id = l.warehouse_id
        WHERE l.world_id = $1 AND l.company_id = $2 AND l.good_id = $3
          AND l.status = 'available' AND w.warehouse_kind IN ('finished', 'retail')
          AND l.quantity_units - l.reserved_units > 0
          AND (l.expires_at_ms IS NULL OR l.expires_at_ms > $6)
          AND ($4::text IS NULL OR l.warehouse_id = $4)
        GROUP BY l.warehouse_id
        HAVING sum(l.quantity_units - l.reserved_units) >= $5
        ORDER BY l.warehouse_id LIMIT 1`,
      [
        options.worldId,
        options.supplierCompanyId,
        options.goodId,
        options.originWarehouseId ?? null,
        options.units,
        options.nowMs ?? this.#now(),
      ],
    );
    const originRow = origin.rows[0];
    if (originRow === undefined) {
      throw new EconomyError(
        'inventory_insufficient',
        'el proveedor no tiene existencias suficientes',
      );
    }
    const dest = await client.query<{ warehouse_id: string }>(
      `SELECT w.warehouse_id FROM economy_warehouse w
        WHERE w.world_id = $1 AND w.company_id = $2 AND w.active
          AND ($3::text IS NULL OR w.warehouse_id = $3)
          AND ($3::text IS NOT NULL OR w.capacity_units - COALESCE((
                SELECT sum(l.quantity_units) FROM economy_inventory_lot l
                 WHERE l.world_id = w.world_id AND l.warehouse_id = w.warehouse_id
              ), 0) >= $4)
        ORDER BY CASE w.warehouse_kind WHEN 'raw' THEN 0 WHEN 'retail' THEN 1 ELSE 2 END,
                 w.warehouse_id
        LIMIT 1`,
      [options.worldId, options.buyerCompanyId, options.destWarehouseId ?? null, options.units],
    );
    const destRow = dest.rows[0];
    if (destRow === undefined) {
      throw new EconomyError(
        'product_not_found',
        'el comprador no tiene almacén con capacidad',
        404,
      );
    }
    await this.#assertWarehouseCapacity(
      client,
      options.worldId,
      destRow.warehouse_id,
      options.units,
    );
    const priceRow = await client.query<{ price_minor: string | number }>(
      `SELECT price_minor FROM economy_price_state WHERE world_id = $1 AND good_id = $2`,
      [options.worldId, options.goodId],
    );
    const unitPriceMinor = asInt(priceRow.rows[0]?.price_minor ?? 0, 'price_minor');
    if (unitPriceMinor <= 0) throw new EconomyError('product_not_found', 'bien sin precio', 404);
    const good = await client.query<{ transport_class: string }>(
      `SELECT transport_class FROM economy_good WHERE world_id = $1 AND good_id = $2`,
      [options.worldId, options.goodId],
    );
    const transportClass = (good.rows[0]?.transport_class ?? 'general') as
      'general' | 'refrigerated' | 'bulk' | 'fragile' | 'hazardous';
    const plan = planShipment({
      distanceKm: routeKm(originRow.warehouse_id, destRow.warehouse_id),
      units: options.units,
      transportClass,
      departTick: options.tick,
      policy: this.#rules.logistics,
    });
    const goodsMinor = options.units * unitPriceMinor;
    const totalMinor = goodsMinor + plan.freightMinor;
    const buyerWallet = await this.#ensureWallet(
      client,
      options.worldId,
      'firm',
      options.buyerCompanyId,
    );
    const escrow = await this.#systemAccount(client, options.worldId, 'TRADE_ESCROW');
    const orderId = randomUUID();
    await this.#postJournal(client, options.worldId, {
      operation: 'economy.supplier.escrow',
      ruleSet: WORLD_RULE_SET_ID,
      actorId: options.actorId,
      idempotencyKey: `${options.idempotencyKey}:escrow`,
      memo: `escrow de pedido a ${options.supplierCompanyId}`,
      lines: [
        { accountId: buyerWallet.id, amountMinor: -totalMinor },
        { accountId: escrow.id, amountMinor: totalMinor },
      ],
    });
    const consumed = await this.#consumeLots(client, {
      worldId: options.worldId,
      warehouseId: originRow.warehouse_id,
      goodId: options.goodId,
      units: options.units,
      reason: 'transfer_out',
      sourceRef: `supplier-order:${orderId}`,
      idempotencyKey: `${options.idempotencyKey}:ship`,
      nowMs: options.nowMs ?? this.#now(),
    });
    const weightedCost =
      consumed.length === 0
        ? 0
        : Math.round(
            consumed.reduce((sum, line) => sum + line.units * line.unitCostMinor, 0) /
              consumed.reduce((sum, line) => sum + line.units, 0),
          );
    await this.#createLot(client, {
      worldId: options.worldId,
      warehouseId: originRow.warehouse_id,
      companyId: options.supplierCompanyId,
      goodId: options.goodId,
      units: options.units,
      unitCostMinor: weightedCost,
      qualityBp: 10_000,
      status: 'in_transit',
      source: 'transfer',
      reason: 'transfer_in',
      sourceRef: `shipment:${orderId}`,
      producedAtMs: options.nowMs ?? this.#now(),
      // A consolidated transit lot can only be sold until its earliest expiry.
      expiresAtMs: consumed.reduce<number | null>(
        (at, line) => (line.expiry === null ? at : Math.min(at ?? line.expiry, line.expiry)),
        null,
      ),
      idempotencyKey: `${options.idempotencyKey}:transit`,
    });
    const shipmentId = stableUuid(`shipment:${options.worldId}:${options.idempotencyKey}`);
    await client.query(
      `INSERT INTO economy_supplier_order
         (world_id, order_id, buyer_company_id, supplier_company_id, good_id, units,
          unit_price_minor, freight_minor, total_minor, escrow_minor, status,
          origin_warehouse_id, dest_warehouse_id, idempotency_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,'shipped',$10,$11,$12)`,
      [
        options.worldId,
        orderId,
        options.buyerCompanyId,
        options.supplierCompanyId,
        options.goodId,
        options.units,
        unitPriceMinor,
        plan.freightMinor,
        totalMinor,
        originRow.warehouse_id,
        destRow.warehouse_id,
        options.idempotencyKey,
      ],
    );
    await client.query(
      `INSERT INTO economy_shipment
         (world_id, shipment_id, order_id, good_id, units, origin_warehouse_id,
          dest_warehouse_id, distance_km, depart_tick, arrive_tick, status, loss_bp,
          freight_minor, idempotency_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'in_transit',$11,$12,$13)`,
      [
        options.worldId,
        shipmentId,
        orderId,
        options.goodId,
        options.units,
        originRow.warehouse_id,
        destRow.warehouse_id,
        plan.distanceKm,
        options.tick,
        plan.arriveTick,
        plan.lossBp,
        plan.freightMinor,
        `${options.idempotencyKey}:shipment`,
      ],
    );
    await client.query(
      `UPDATE economy_inventory_lot SET source_ref = $3, updated_at = now()
        WHERE world_id = $1 AND lot_id = $2`,
      [options.worldId, stableUuid(`lot:${options.idempotencyKey}:transit`), shipmentId],
    );
    return this.#supplierOrderView(client, options.worldId, orderId);
  }

  async #supplierOrderView(
    client: PoolClient,
    worldId: string,
    orderId: string,
  ): Promise<SupplierOrderView> {
    const row = await client.query<{
      order_id: string;
      buyer_company_id: string;
      supplier_company_id: string;
      good_id: string;
      units: string | number;
      unit_price_minor: string | number;
      freight_minor: string | number;
      total_minor: string | number;
      escrow_minor: string | number;
      status: string;
      created_at: Date;
    }>(
      `SELECT order_id, buyer_company_id, supplier_company_id, good_id, units,
              unit_price_minor, freight_minor, total_minor, escrow_minor, status, created_at
         FROM economy_supplier_order WHERE world_id = $1 AND order_id = $2`,
      [worldId, orderId],
    );
    const found = row.rows[0];
    if (found === undefined) throw new EconomyError('product_not_found', 'pedido no existe', 404);
    return {
      orderId: found.order_id,
      buyerCompanyId: found.buyer_company_id,
      supplierCompanyId: found.supplier_company_id,
      goodId: found.good_id,
      units: asInt(found.units, 'units'),
      unitPriceMinor: asInt(found.unit_price_minor, 'unit_price_minor'),
      freightMinor: asInt(found.freight_minor, 'freight_minor'),
      totalMinor: asInt(found.total_minor, 'total_minor'),
      escrowMinor: asInt(found.escrow_minor, 'escrow_minor'),
      status: found.status,
      createdAt: found.created_at.toISOString(),
    };
  }

  async receiveShipment(request: ReceiveShipmentRequest): Promise<ShipmentView> {
    return this.#withTransaction(async (client) => {
      const check = await this.#checkOperation<ShipmentView>(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        'economy.shipment.receive',
        request,
      );
      if (check.replay !== null) return check.replay;
      const shipment = await this.#shipmentRow(client, request.worldId, request.shipmentId);
      if (shipment === undefined) {
        throw new EconomyError('product_not_found', 'envío no existe', 404);
      }
      const order = await client.query<{
        buyer_company_id: string;
        arrive_tick: string | number;
        loss_bp: number;
      }>(
        `SELECT o.buyer_company_id, s.arrive_tick,s.loss_bp
           FROM economy_supplier_order o
           JOIN economy_shipment s ON s.world_id = o.world_id AND s.order_id = o.order_id
          WHERE o.world_id = $1 AND s.shipment_id = $2`,
        [request.worldId, request.shipmentId],
      );
      const orderRow = order.rows[0];
      if (orderRow === undefined)
        throw new EconomyError('product_not_found', 'pedido no existe', 404);
      await this.#assertCompanyAdmin(
        client,
        request.worldId,
        orderRow.buyer_company_id,
        request.characterId,
      );
      if (shipment.status !== 'in_transit') {
        throw new EconomyError('policy_denied', 'el envío ya está cerrado', 409);
      }
      const tick = await this.#worldTick(client, request.worldId);
      if (request.accept && tick < asInt(orderRow.arrive_tick, 'arrive_tick')) {
        throw new EconomyError('policy_denied', 'el envío aún no ha llegado', 409);
      }
      await this.#settleShipment(
        client,
        request.worldId,
        request.shipmentId,
        request.accept
          ? shipmentLost(request.shipmentId, orderRow.loss_bp)
            ? 'lost'
            : 'delivered'
          : 'rejected',
      );
      const view = await this.#shipmentRow(client, request.worldId, request.shipmentId);
      if (view === undefined) throw new EconomyError('product_not_found', 'envío no existe', 404);
      await this.#storeOperation(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        check.hash,
        view,
      );
      return view;
    });
  }

  async #shipmentRow(
    client: PoolClient,
    worldId: string,
    shipmentId: string,
  ): Promise<ShipmentView | undefined> {
    const row = await client.query<{
      shipment_id: string;
      order_id: string;
      good_id: string;
      units: string | number;
      origin_warehouse_id: string;
      dest_warehouse_id: string;
      distance_km: number;
      depart_tick: string | number;
      arrive_tick: string | number;
      status: string;
      loss_bp: number;
      freight_minor: string | number;
    }>(
      `SELECT shipment_id, order_id, good_id, units, origin_warehouse_id, dest_warehouse_id,
              distance_km, depart_tick, arrive_tick, status, loss_bp, freight_minor
         FROM economy_shipment WHERE world_id = $1 AND shipment_id = $2`,
      [worldId, shipmentId],
    );
    const found = row.rows[0];
    if (found === undefined) return undefined;
    return {
      shipmentId: found.shipment_id,
      orderId: found.order_id,
      goodId: found.good_id,
      units: asInt(found.units, 'units'),
      originWarehouseId: found.origin_warehouse_id,
      destWarehouseId: found.dest_warehouse_id,
      distanceKm: found.distance_km,
      departTick: asInt(found.depart_tick, 'depart_tick'),
      arriveTick: asInt(found.arrive_tick, 'arrive_tick'),
      status: found.status,
      lossBp: found.loss_bp,
      freightMinor: asInt(found.freight_minor, 'freight_minor'),
    };
  }

  async #settleShipment(
    client: PoolClient,
    worldId: string,
    shipmentId: string,
    outcome: 'delivered' | 'lost' | 'rejected',
  ): Promise<void> {
    const shipment = await client.query<{
      shipment_id: string;
      order_id: string;
      good_id: string;
      units: string | number;
      origin_warehouse_id: string;
      dest_warehouse_id: string;
      status: string;
      freight_minor: string | number;
    }>(
      `SELECT shipment_id, order_id, good_id, units, origin_warehouse_id, dest_warehouse_id,
              status, freight_minor
         FROM economy_shipment WHERE world_id = $1 AND shipment_id = $2 FOR UPDATE`,
      [worldId, shipmentId],
    );
    const row = shipment.rows[0];
    if (row === undefined || row.status !== 'in_transit') return;
    const order = await client.query<{
      buyer_company_id: string;
      supplier_company_id: string;
      unit_price_minor: string | number;
      total_minor: string | number;
      freight_minor: string | number;
    }>(
      `SELECT buyer_company_id, supplier_company_id, unit_price_minor, total_minor, freight_minor
         FROM economy_supplier_order WHERE world_id = $1 AND order_id = $2 FOR UPDATE`,
      [worldId, row.order_id],
    );
    const orderRow = order.rows[0];
    if (orderRow === undefined)
      throw new EconomyError('product_not_found', 'pedido no existe', 404);
    const units = asInt(row.units, 'units');
    const goodsMinor = units * asInt(orderRow.unit_price_minor, 'unit_price_minor');
    const totalMinor = asInt(orderRow.total_minor, 'total_minor');
    const freightMinor = asInt(orderRow.freight_minor, 'freight_minor');
    const transit = await client.query<{ lot_id: string }>(
      `SELECT lot_id FROM economy_inventory_lot
        WHERE world_id = $1 AND source_ref = $2 AND status = 'in_transit' FOR UPDATE`,
      [worldId, shipmentId],
    );
    const transitLot = transit.rows[0];
    if (transitLot === undefined) {
      throw new EconomyError('inventory_insufficient', 'lote en tránsito ausente', 500);
    }
    let effectiveOutcome: 'delivered' | 'lost' | 'rejected' = outcome;
    if (effectiveOutcome === 'delivered') {
      try {
        await this.#assertWarehouseCapacity(client, worldId, row.dest_warehouse_id, units);
      } catch (error) {
        if (error instanceof EconomyError && error.code === 'stock_exceeded') {
          effectiveOutcome = 'rejected';
        } else {
          throw error;
        }
      }
    }
    // Dispatch also locks destination capacity before escrow and buyer accounts.
    const escrow = await this.#systemAccount(client, worldId, 'TRADE_ESCROW');
    const buyerWallet = await this.#ensureWallet(
      client,
      worldId,
      'firm',
      orderRow.buyer_company_id,
    );
    if (effectiveOutcome === 'delivered') {
      await client.query(
        `UPDATE economy_inventory_lot
            SET warehouse_id = $3, company_id = $4, status = 'available', updated_at = now()
          WHERE world_id = $1 AND lot_id = $2`,
        [worldId, transitLot.lot_id, row.dest_warehouse_id, orderRow.buyer_company_id],
      );
      await this.#adjustAggregate(
        client,
        worldId,
        'firm',
        orderRow.buyer_company_id,
        row.good_id,
        units,
      );
      const supplierWallet = await this.#ensureWallet(
        client,
        worldId,
        'firm',
        orderRow.supplier_company_id,
      );
      const carrierWallet = await this.#ensureWallet(
        client,
        worldId,
        'firm',
        'transportes_nacional',
      );
      await this.#postJournal(client, worldId, {
        operation: 'economy.shipment.delivered',
        ruleSet: WORLD_RULE_SET_ID,
        actorId: 'system-logistics',
        idempotencyKey: `shipment:${worldId}:${shipmentId}:settle`,
        memo: 'liquidación de envío entregado',
        lines: [
          { accountId: escrow.id, amountMinor: -totalMinor },
          { accountId: supplierWallet.id, amountMinor: goodsMinor },
          { accountId: carrierWallet.id, amountMinor: freightMinor },
        ],
      });
      await client.query(
        `UPDATE economy_shipment SET status = 'delivered', updated_at = now()
          WHERE world_id = $1 AND shipment_id = $2`,
        [worldId, shipmentId],
      );
      await client.query(
        `UPDATE economy_supplier_order SET status = 'received', updated_at = now()
          WHERE world_id = $1 AND order_id = $2`,
        [worldId, row.order_id],
      );
      return;
    }
    if (effectiveOutcome === 'lost') {
      await client.query(
        `UPDATE economy_inventory_lot
            SET quantity_units = 0, status = 'lost', updated_at = now()
          WHERE world_id = $1 AND lot_id = $2`,
        [worldId, transitLot.lot_id],
      );
      await client.query(
        `INSERT INTO economy_inventory_movement
           (world_id, movement_id, lot_id, warehouse_id, good_id, delta_units, reason,
            source_ref, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,'loss',$7,$8)
         ON CONFLICT (world_id, idempotency_key) DO NOTHING`,
        [
          worldId,
          stableUuid(`movement:loss:${shipmentId}`),
          transitLot.lot_id,
          row.origin_warehouse_id,
          row.good_id,
          -units,
          shipmentId,
          `shipment:${worldId}:${shipmentId}:loss`,
        ],
      );
    } else {
      await client.query(
        `UPDATE economy_inventory_lot
            SET warehouse_id = $3, company_id = $4, status = 'available', updated_at = now()
          WHERE world_id = $1 AND lot_id = $2`,
        [worldId, transitLot.lot_id, row.origin_warehouse_id, orderRow.supplier_company_id],
      );
      await this.#adjustAggregate(
        client,
        worldId,
        'firm',
        orderRow.supplier_company_id,
        row.good_id,
        units,
      );
    }
    await this.#postJournal(client, worldId, {
      operation: 'economy.shipment.refund',
      ruleSet: WORLD_RULE_SET_ID,
      actorId: 'system-logistics',
      idempotencyKey: `shipment:${worldId}:${shipmentId}:refund`,
      memo:
        effectiveOutcome === 'lost'
          ? 'reembolso por pérdida de envío'
          : 'reembolso por rechazo de envío',
      lines: [
        { accountId: escrow.id, amountMinor: -totalMinor },
        { accountId: buyerWallet.id, amountMinor: totalMinor },
      ],
    });
    await client.query(
      `UPDATE economy_shipment SET status = $3, updated_at = now()
        WHERE world_id = $1 AND shipment_id = $2`,
      [worldId, shipmentId, effectiveOutcome === 'lost' ? 'lost' : 'rejected'],
    );
    await client.query(
      `UPDATE economy_supplier_order SET status = $3, updated_at = now()
        WHERE world_id = $1 AND order_id = $2`,
      [worldId, row.order_id, effectiveOutcome === 'lost' ? 'failed' : 'cancelled'],
    );
  }

  async advanceLogistics(
    worldId: string,
    tick: number,
    _context?: WorldContext,
  ): Promise<{ readonly delivered: number; readonly lost: number }> {
    return this.#withTransaction(async (client) => {
      const due = await client.query<{ shipment_id: string; loss_bp: number }>(
        `SELECT shipment_id, loss_bp FROM economy_shipment
          WHERE world_id = $1 AND status = 'in_transit' AND arrive_tick <= $2
          ORDER BY shipment_id FOR UPDATE`,
        [worldId, tick],
      );
      let delivered = 0;
      let lost = 0;
      for (const shipment of due.rows) {
        const isLost = shipmentLost(shipment.shipment_id, shipment.loss_bp);
        await this.#settleShipment(
          client,
          worldId,
          shipment.shipment_id,
          isLost ? 'lost' : 'delivered',
        );
        if (isLost) lost += 1;
        else delivered += 1;
      }
      return { delivered, lost };
    });
  }

  async createForeignTradeOrder(
    request: ForeignTradeRequest,
    context?: WorldContext,
  ): Promise<ForeignTradeOrderView> {
    return this.#withTransaction(async (client) => {
      const check = await this.#checkOperation<ForeignTradeOrderView>(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        'economy.foreign.order',
        request,
      );
      if (check.replay !== null) return check.replay;
      await this.#assertCompanyAdmin(
        client,
        request.worldId,
        request.companyId,
        request.characterId,
      );
      if (!Number.isSafeInteger(request.units) || request.units < 1) {
        throw new EconomyError('invalid_units', 'unidades inválidas');
      }
      const quota =
        request.direction === 'import'
          ? this.#rules.foreignTrade.importQuotaUnits
          : this.#rules.foreignTrade.exportQuotaUnits;
      if (request.units > quota) {
        throw new EconomyError('policy_denied', 'cuota de comercio exterior superada', 422);
      }
      const good = await client.query<{ reference_price_minor: string | number }>(
        `SELECT reference_price_minor FROM economy_good WHERE world_id = $1 AND good_id = $2`,
        [request.worldId, request.goodId],
      );
      const referencePrice = asInt(
        good.rows[0]?.reference_price_minor ?? 0,
        'reference_price_minor',
      );
      if (referencePrice <= 0) throw new EconomyError('product_not_found', 'bien no existe', 404);
      const clock = await this.#worldClock(client, request.worldId);
      const tick = context?.tick ?? clock.tick;
      const nowMs = context?.nowMs ?? clock.nowMs;
      const cycleNo = utcCycle(clock.epochMs, nowMs);
      const orderId = randomUUID();
      const wallet = await this.#ensureWallet(client, request.worldId, 'firm', request.companyId);
      const external = await this.#systemAccount(client, request.worldId, 'EXTERNAL_SECTOR');
      if (request.direction === 'import') {
        const destination = await client.query(
          `SELECT warehouse_id FROM economy_warehouse WHERE world_id=$1 AND company_id=$2 AND warehouse_kind IN ('raw','finished') AND capacity_units >= $3 LIMIT 1`,
          [request.worldId, request.companyId, request.units],
        );
        if (!destination.rowCount)
          throw new EconomyError(
            'stock_exceeded',
            'sin almacén de destino para la importación',
            409,
          );
        const unitPriceMinor = Math.ceil(
          (referencePrice * this.#rules.foreignTrade.importMarkupBp) / 10_000,
        );
        const totalMinor = unitPriceMinor * request.units;
        await this.#postJournal(client, request.worldId, {
          operation: 'economy.foreign.import',
          ruleSet: WORLD_RULE_SET_ID,
          actorId: request.characterId,
          idempotencyKey: `${internalKey(request)}:journal`,
          memo: `importación de ${request.goodId}`,
          lines: [
            { accountId: wallet.id, amountMinor: -totalMinor },
            { accountId: external.id, amountMinor: totalMinor },
          ],
        });
        await client.query(
          `INSERT INTO economy_foreign_trade_order
             (world_id, order_id, company_id, direction, good_id, units, unit_price_minor,
              total_minor, quota_units, cycle_no, status, arrive_tick, journal_id, idempotency_key)
           SELECT $1,$2,$3,'import',$4,$5,$6,$7,$8,$9,'in_transit',$10,j.id,$11
             FROM economy_journal j
            WHERE j.world_id = $1 AND j.idempotency_key = $12 AND j.actor_id=$13`,
          [
            request.worldId,
            orderId,
            request.companyId,
            request.goodId,
            request.units,
            unitPriceMinor,
            totalMinor,
            quota,
            cycleNo,
            tick + this.#rules.foreignTrade.transitTicks,
            internalKey(request),
            `${internalKey(request)}:journal`,
            request.characterId,
          ],
        );
      } else {
        const unitPriceMinor = referencePrice;
        const totalMinor = unitPriceMinor * request.units;
        const origin = await client.query<{ warehouse_id: string }>(
          `SELECT l.warehouse_id FROM economy_inventory_lot l
            JOIN economy_warehouse w ON w.world_id = l.world_id AND w.warehouse_id = l.warehouse_id
           WHERE l.world_id = $1 AND l.company_id = $2 AND l.good_id = $3
             AND l.status = 'available' AND w.warehouse_kind IN ('finished', 'retail')
             AND l.quantity_units - l.reserved_units > 0
             AND (l.expires_at_ms IS NULL OR l.expires_at_ms > $5)
           GROUP BY l.warehouse_id
           HAVING sum(l.quantity_units - l.reserved_units) >= $4
           ORDER BY l.warehouse_id LIMIT 1`,
          [request.worldId, request.companyId, request.goodId, request.units, nowMs],
        );
        const originRow = origin.rows[0];
        if (originRow === undefined) {
          throw new EconomyError('inventory_insufficient', 'no hay existencias para exportar');
        }
        await this.#consumeLots(client, {
          worldId: request.worldId,
          warehouseId: originRow.warehouse_id,
          goodId: request.goodId,
          units: request.units,
          reason: 'export',
          sourceRef: `export:${orderId}`,
          idempotencyKey: `${internalKey(request)}:export`,
          nowMs,
        });
        await this.#postJournal(client, request.worldId, {
          operation: 'economy.foreign.export',
          ruleSet: WORLD_RULE_SET_ID,
          actorId: request.characterId,
          idempotencyKey: `${internalKey(request)}:journal`,
          memo: `exportación de ${request.goodId}`,
          lines: [
            { accountId: external.id, amountMinor: -totalMinor },
            { accountId: wallet.id, amountMinor: totalMinor },
          ],
        });
        await client.query(
          `INSERT INTO economy_foreign_trade_order
             (world_id, order_id, company_id, direction, good_id, units, unit_price_minor,
              total_minor, quota_units, cycle_no, status, arrive_tick, journal_id, idempotency_key)
           SELECT $1,$2,$3,'export',$4,$5,$6,$7,$8,$9,'completed',$10,j.id,$11
             FROM economy_journal j
            WHERE j.world_id = $1 AND j.idempotency_key = $12 AND j.actor_id=$13`,
          [
            request.worldId,
            orderId,
            request.companyId,
            request.goodId,
            request.units,
            unitPriceMinor,
            totalMinor,
            quota,
            cycleNo,
            tick,
            internalKey(request),
            `${internalKey(request)}:journal`,
            request.characterId,
          ],
        );
      }
      const view = await this.#foreignTradeView(client, request.worldId, orderId);
      await this.#storeOperation(
        client,
        request.worldId,
        request.characterId,
        request.idempotencyKey,
        check.hash,
        view,
      );
      return view;
    });
  }

  async #foreignTradeView(
    client: PoolClient,
    worldId: string,
    orderId: string,
  ): Promise<ForeignTradeOrderView> {
    const row = await client.query<{
      order_id: string;
      company_id: string;
      direction: 'import' | 'export';
      good_id: string;
      units: string | number;
      unit_price_minor: string | number;
      total_minor: string | number;
      status: string;
      arrive_tick: string | number;
    }>(
      `SELECT order_id, company_id, direction, good_id, units, unit_price_minor, total_minor,
              status, arrive_tick
         FROM economy_foreign_trade_order WHERE world_id = $1 AND order_id = $2`,
      [worldId, orderId],
    );
    const found = row.rows[0];
    if (found === undefined)
      throw new EconomyError('product_not_found', 'orden exterior no existe', 404);
    return {
      orderId: found.order_id,
      companyId: found.company_id,
      direction: found.direction,
      goodId: found.good_id,
      units: asInt(found.units, 'units'),
      unitPriceMinor: asInt(found.unit_price_minor, 'unit_price_minor'),
      totalMinor: asInt(found.total_minor, 'total_minor'),
      status: found.status,
      arriveTick: asInt(found.arrive_tick, 'arrive_tick'),
    };
  }

  async advanceForeignTrade(
    worldId: string,
    tick: number,
    context?: WorldContext,
  ): Promise<{ readonly arrived: number; readonly units: number }> {
    return this.#withTransaction(async (client) => {
      const due = await client.query<{
        order_id: string;
        company_id: string;
        good_id: string;
        units: string | number;
        unit_price_minor: string | number;
      }>(
        `SELECT order_id, company_id, good_id, units, unit_price_minor
           FROM economy_foreign_trade_order
          WHERE world_id = $1 AND status = 'in_transit' AND arrive_tick <= $2
          ORDER BY order_id FOR UPDATE`,
        [worldId, tick],
      );
      let arrived = 0;
      let totalUnits = 0;
      for (const order of due.rows) {
        const units = asInt(order.units, 'units');
        const warehouse = await client.query<{ warehouse_id: string }>(
          `SELECT w.warehouse_id FROM economy_warehouse w
            WHERE w.world_id = $1 AND w.company_id = $2
              AND w.warehouse_kind IN ('raw', 'finished')
              AND w.capacity_units - COALESCE((
                    SELECT sum(l.quantity_units) FROM economy_inventory_lot l
                     WHERE l.world_id = w.world_id AND l.warehouse_id = w.warehouse_id
                  ), 0) >= $3
            ORDER BY CASE w.warehouse_kind WHEN 'raw' THEN 0 ELSE 1 END, w.warehouse_id
            LIMIT 1`,
          [worldId, order.company_id, units],
        );
        const warehouseRow = warehouse.rows[0];
        if (warehouseRow === undefined) continue;
        try {
          await this.#assertWarehouseCapacity(client, worldId, warehouseRow.warehouse_id, units);
        } catch (error) {
          if (error instanceof EconomyError && error.code === 'stock_exceeded') continue;
          throw error;
        }
        await this.#createLot(client, {
          worldId,
          warehouseId: warehouseRow.warehouse_id,
          companyId: order.company_id,
          goodId: order.good_id,
          units,
          unitCostMinor: asInt(order.unit_price_minor, 'unit_price_minor'),
          qualityBp: 10_000,
          status: 'available',
          source: 'import',
          reason: 'import',
          sourceRef: `foreign:${order.order_id}`,
          producedAtMs: context?.nowMs ?? this.#now(),
          expiresAtMs: null,
          idempotencyKey: `foreign:${worldId}:${order.order_id}:arrival`,
        });
        await client.query(
          `UPDATE economy_foreign_trade_order SET status = 'completed'
            WHERE world_id = $1 AND order_id = $2`,
          [worldId, order.order_id],
        );
        arrived += 1;
        totalUnits += units;
      }
      return { arrived, units: totalUnits };
    });
  }

  async publicProcurement(request: PublicProcurementRequest): Promise<{
    readonly orderId: string;
    readonly totalMinor: number;
    readonly budgetSpentMinor: number;
  }> {
    type Result = { orderId: string; totalMinor: number; budgetSpentMinor: number };
    return this.#withTransaction(async (client) => {
      const actor = `admin:${request.adminActor}`;
      const check = await this.#checkOperation<Result>(
        client,
        request.worldId,
        actor,
        request.idempotencyKey,
        'economy.procurement.buy',
        request,
      );
      if (check.replay !== null) return check.replay;
      if (!Number.isSafeInteger(request.units) || request.units < 1) {
        throw new EconomyError('invalid_units', 'unidades inválidas');
      }
      const nowMs = request.nowMs ?? (await this.#worldNowMs(client, request.worldId));
      const period = periodOfMs(nowMs);
      await this.#ensureBudgetPeriod(client, request.worldId, period);
      const budget = await client.query<{
        limit_minor: string | number;
        spent_minor: string | number;
      }>(
        `SELECT limit_minor, spent_minor FROM economy_budget_line
          WHERE world_id = $1 AND period = $2 AND line_code = $3 FOR UPDATE`,
        [request.worldId, period, request.budgetLine],
      );
      const budgetRow = budget.rows[0];
      if (budgetRow === undefined) {
        throw new EconomyError('product_not_found', 'partida presupuestaria no existe', 404);
      }
      const origin = await client.query<{ warehouse_id: string }>(
        `SELECT l.warehouse_id FROM economy_inventory_lot l
          JOIN economy_warehouse w ON w.world_id = l.world_id AND w.warehouse_id = l.warehouse_id
         WHERE l.world_id = $1 AND l.company_id = $2 AND l.good_id = $3
           AND l.status = 'available' AND w.warehouse_kind IN ('finished', 'retail')
           AND l.quantity_units - l.reserved_units > 0
           AND (l.expires_at_ms IS NULL OR l.expires_at_ms > $5)
         GROUP BY l.warehouse_id
         HAVING sum(l.quantity_units - l.reserved_units) >= $4
         ORDER BY l.warehouse_id LIMIT 1`,
        [request.worldId, request.companyId, request.goodId, request.units, nowMs],
      );
      const originRow = origin.rows[0];
      if (originRow === undefined) {
        throw new EconomyError('inventory_insufficient', 'la empresa no tiene existencias');
      }
      const priceRow = await client.query<{ price_minor: string | number }>(
        `SELECT price_minor FROM economy_price_state WHERE world_id = $1 AND good_id = $2`,
        [request.worldId, request.goodId],
      );
      const unitPrice = asInt(priceRow.rows[0]?.price_minor ?? 0, 'price_minor');
      if (unitPrice <= 0) throw new EconomyError('product_not_found', 'bien sin precio', 404);
      const total = unitPrice * request.units;
      const limit = asInt(budgetRow.limit_minor, 'limit_minor');
      const spent = asInt(budgetRow.spent_minor, 'spent_minor');
      if (spent + total > limit) {
        throw new EconomyError('policy_denied', 'partida presupuestaria agotada', 409);
      }
      const treasury = await this.#systemAccount(client, request.worldId, 'TREASURY_MAIN');
      if (asInt(treasury.balance_minor, 'treasury') < total) {
        throw new EconomyError('insufficient_funds', 'Tesorería sin liquidez');
      }
      const seller = await this.#ensureWallet(client, request.worldId, 'firm', request.companyId);
      const orderId = randomUUID();
      await this.#consumeLots(client, {
        worldId: request.worldId,
        warehouseId: originRow.warehouse_id,
        goodId: request.goodId,
        units: request.units,
        reason: 'purchase',
        sourceRef: `procurement:${orderId}`,
        idempotencyKey: `${internalKey({ characterId: actor, idempotencyKey: request.idempotencyKey })}:buy`,
        nowMs,
      });
      await this.#createLot(client, {
        worldId: request.worldId,
        warehouseId: 'estado_central',
        companyId: null,
        goodId: request.goodId,
        units: request.units,
        unitCostMinor: unitPrice,
        qualityBp: 10_000,
        status: 'available',
        source: 'purchase',
        reason: 'purchase',
        sourceRef: `procurement:${orderId}`,
        producedAtMs: nowMs,
        expiresAtMs: null,
        idempotencyKey: `${internalKey({ characterId: actor, idempotencyKey: request.idempotencyKey })}:state-lot`,
      });
      await this.#postJournal(client, request.worldId, {
        operation: 'economy.procurement.buy',
        ruleSet: WORLD_RULE_SET_ID,
        actorId: actor,
        idempotencyKey: `${internalKey({ characterId: actor, idempotencyKey: request.idempotencyKey })}:journal`,
        memo: `compra pública de ${request.goodId} (${request.budgetLine})`,
        lines: [
          { accountId: treasury.id, amountMinor: -total },
          { accountId: seller.id, amountMinor: total },
        ],
      });
      await client.query(
        `UPDATE economy_budget_line SET spent_minor = spent_minor + $4, updated_at = now()
          WHERE world_id = $1 AND period = $2 AND line_code = $3`,
        [request.worldId, period, request.budgetLine, total],
      );
      const result: Result = {
        orderId,
        totalMinor: total,
        budgetSpentMinor: spent + total,
      };
      await this.#storeOperation(
        client,
        request.worldId,
        actor,
        request.idempotencyKey,
        check.hash,
        result,
      );
      return result;
    });
  }

  async #cycleResult<T>(
    client: PoolClient,
    worldId: string,
    kind: string,
    cycleNo: number,
  ): Promise<T | null> {
    const row = await client.query<{ status: string; metrics: unknown }>(
      `SELECT status, metrics FROM economy_cycle_run
        WHERE world_id = $1 AND cycle_kind = $2 AND cycle_no = $3`,
      [worldId, kind, cycleNo],
    );
    const found = row.rows[0];
    if (found === undefined || found.status !== 'completed') return null;
    return found.metrics as T;
  }

  async #recordCycle(
    client: PoolClient,
    worldId: string,
    kind: string,
    cycleNo: number,
    metrics: unknown,
    status: 'completed' | 'failed' = 'completed',
    error = '',
  ): Promise<void> {
    await client.query(
      `INSERT INTO economy_cycle_run
         (world_id, cycle_kind, cycle_no, status, metrics, error, finished_at)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,now())
       ON CONFLICT (world_id, cycle_kind, cycle_no)
       DO UPDATE SET status = EXCLUDED.status, metrics = EXCLUDED.metrics,
                     error = EXCLUDED.error, finished_at = now()`,
      [worldId, kind, cycleNo, status, JSON.stringify(metrics), error],
    );
  }

  async runProductionCycle(
    worldId: string,
    cycleNo: number,
    context?: WorldContext,
  ): Promise<{ readonly completed: number; readonly waiting: number; readonly units: number }> {
    return this.#withTransaction(async (client) => {
      await this.#lockSupply(client, worldId);
      const already = await this.#cycleResult<{
        completed: number;
        waiting: number;
        units: number;
      }>(client, worldId, 'production', cycleNo);
      if (already !== null) return already;
      const nowMs = context?.nowMs ?? this.#now();
      // Planificación recurrente: una instalación operativa sin orden activa
      // recibe una orden nueva por su capacidad. Así la economía sigue
      // produciendo sin jugadores y sin depender de un pedido manual.
      await client.query(
        `INSERT INTO economy_production_order
           (world_id, order_id, company_id, facility_id, recipe_id, planned_units,
            status, created_cycle, idempotency_key)
         SELECT $1,
                md5('auto-production:' || $1 || ':' || f.facility_id || ':' || $2::text)::uuid,
                f.company_id, f.facility_id, fr.recipe_id, f.capacity_units,
                'scheduled', $2::bigint,
                'auto-production:' || $1 || ':' || f.facility_id || ':' || $2::text
           FROM economy_facility f
           JOIN economy_company c ON c.world_id = f.world_id AND c.company_id = f.company_id
           JOIN LATERAL (
             SELECT recipe_id FROM economy_facility_recipe
              WHERE world_id = f.world_id AND facility_id = f.facility_id
              ORDER BY recipe_id LIMIT 1
           ) fr ON true
          WHERE f.world_id = $1 AND f.status = 'operational' AND c.status = 'active'
            AND NOT EXISTS (
              SELECT 1 FROM economy_production_order o
               WHERE o.world_id = f.world_id AND o.facility_id = f.facility_id
                 AND o.status IN ('draft', 'scheduled', 'waiting_materials', 'ready', 'running', 'paused')
                 AND o.created_cycle <= $2::bigint
            )
         ON CONFLICT (world_id, idempotency_key) DO NOTHING`,
        [worldId, cycleNo],
      );
      const orders = await client.query<{
        order_id: string;
        company_id: string;
        facility_id: string;
        recipe_id: string;
        planned_units: string | number;
        produced_units: string | number;
      }>(
        `SELECT order_id, company_id, facility_id, recipe_id, planned_units, produced_units
           FROM economy_production_order
          WHERE world_id = $1 AND status IN ('scheduled', 'waiting_materials', 'ready')
            AND created_cycle <= $2
          ORDER BY order_id FOR UPDATE`,
        [worldId, cycleNo],
      );
      // Take the complete set before the first wallet. Savepoints release neither
      // the preceding orders' locks nor the accounts used for their journals.
      await client.query(
        `SELECT warehouse_id FROM economy_warehouse
          WHERE world_id=$1 AND warehouse_id IN (
            SELECT output_warehouse_id FROM economy_facility
             WHERE world_id=$1 AND facility_id=ANY($2::text[])
          ) ORDER BY warehouse_id FOR UPDATE`,
        [worldId, orders.rows.map((order) => order.facility_id)],
      );
      let completed = 0;
      let waiting = 0;
      let units = 0;
      for (const order of orders.rows) {
        await client.query('SAVEPOINT production_order');
        try {
          const existingRun = await client.query(
            `SELECT 1 FROM economy_production_run
              WHERE world_id = $1 AND order_id = $2 AND cycle_no = $3`,
            [worldId, order.order_id, cycleNo],
          );
          if (existingRun.rowCount === 1) {
            await client.query('RELEASE SAVEPOINT production_order');
            continue;
          }
          const recipeRow = await client.query<{
            output_good_id: string;
            output_units: string | number;
            waste_bp: number;
            min_capacity_units: string | number;
            labor_minutes: number;
            energy_milli_kwh: string | number;
            operating_cost_minor: string | number;
            duration_ticks: number;
          }>(
            `SELECT output_good_id, output_units, waste_bp, min_capacity_units, labor_minutes,
                    energy_milli_kwh, operating_cost_minor, duration_ticks
               FROM economy_recipe WHERE world_id = $1 AND recipe_id = $2 AND active`,
            [worldId, order.recipe_id],
          );
          const recipeBase = recipeRow.rows[0];
          if (recipeBase === undefined) {
            throw new EconomyError('product_not_found', 'receta no existe', 404);
          }
          const inputs = await client.query<{
            good_id: string;
            units: string | number;
            loss_bp: number;
          }>(
            `SELECT good_id, units, loss_bp FROM economy_recipe_input
              WHERE world_id = $1 AND recipe_id = $2 ORDER BY good_id`,
            [worldId, order.recipe_id],
          );
          const byproducts = await client.query<{ good_id: string; units_per_batch: number }>(
            `SELECT good_id, units_per_batch FROM economy_recipe_byproduct
              WHERE world_id = $1 AND recipe_id = $2 ORDER BY good_id`,
            [worldId, order.recipe_id],
          );
          const recipe: RecipeDefinition = {
            recipeId: order.recipe_id,
            displayName: order.recipe_id,
            outputGoodId: recipeBase.output_good_id,
            outputUnits: asInt(recipeBase.output_units, 'output_units'),
            inputs: inputs.rows.map((input) => ({
              goodId: input.good_id,
              units: asInt(input.units, 'input units'),
              lossBp: input.loss_bp,
            })),
            byproducts: byproducts.rows.map((byproduct) => ({
              goodId: byproduct.good_id,
              unitsPerBatch: byproduct.units_per_batch,
            })),
            laborMinutes: recipeBase.labor_minutes,
            energyMilliKwh: asInt(recipeBase.energy_milli_kwh, 'energy_milli_kwh'),
            operatingCostMinor: asInt(recipeBase.operating_cost_minor, 'operating_cost_minor'),
            wasteBp: recipeBase.waste_bp,
            minCapacityUnits: asInt(recipeBase.min_capacity_units, 'min_capacity_units'),
            durationTicks: recipeBase.duration_ticks,
          };
          const facility = await client.query<{
            status: string;
            capacity_units: string | number;
            maintenance_bp: number;
            energy_efficiency_bp: number;
            raw_warehouse_id: string;
            output_warehouse_id: string;
          }>(
            `SELECT status, capacity_units, maintenance_bp, energy_efficiency_bp,
                    raw_warehouse_id, output_warehouse_id
               FROM economy_facility WHERE world_id = $1 AND facility_id = $2`,
            [worldId, order.facility_id],
          );
          const facilityRow = facility.rows[0];
          if (facilityRow === undefined) {
            throw new EconomyError('product_not_found', 'instalación no existe', 404);
          }
          const stockRows = await client.query<{
            good_id: string;
            units: string | number;
            unit_cost_minor: string | number;
          }>(
            `SELECT good_id, sum(quantity_units - reserved_units) AS units,
                    CASE WHEN sum(quantity_units - reserved_units) = 0 THEN 0
                         ELSE round(sum((quantity_units - reserved_units) * unit_cost_minor) /
                                    sum(quantity_units - reserved_units))
                    END AS unit_cost_minor
               FROM economy_inventory_lot
              WHERE world_id = $1 AND warehouse_id = $2 AND status = 'available'
                AND quantity_units - reserved_units > 0
                AND (expires_at_ms IS NULL OR expires_at_ms > $3)
              GROUP BY good_id`,
            [worldId, facilityRow.raw_warehouse_id, nowMs],
          );
          const stock = new Map<string, StockLine>();
          for (const line of stockRows.rows) {
            stock.set(line.good_id, {
              goodId: line.good_id,
              units: asInt(line.units, 'units'),
              unitCostMinor: asInt(line.unit_cost_minor, 'unit_cost_minor'),
            });
          }
          const energyPriceRow = await client.query<{ price_minor: string | number }>(
            `SELECT price_minor FROM economy_price_state WHERE world_id = $1 AND good_id = 'electricidad'`,
            [worldId],
          );
          const energyPriceMinor = asInt(energyPriceRow.rows[0]?.price_minor ?? 1, 'energy price');
          const wallet = await this.#ensureWallet(client, worldId, 'firm', order.company_id);
          const plan = planProduction({
            recipe,
            facility: {
              status: facilityRow.status as 'operational' | 'maintenance' | 'broken' | 'closed',
              capacityUnits: asInt(facilityRow.capacity_units, 'capacity_units'),
              maintenanceBp: facilityRow.maintenance_bp,
              energyEfficiencyBp: facilityRow.energy_efficiency_bp,
            },
            plannedUnits: asInt(order.planned_units, 'planned_units'),
            stock,
            cashMinor: asInt(wallet.balance_minor, 'cash'),
            energyPriceMinor,
          });
          if (!plan.feasible) {
            const status = plan.blockers.includes('missing_inputs')
              ? 'waiting_materials'
              : plan.blockers.includes('facility_not_operational') ||
                  plan.blockers.includes('facility_broken')
                ? 'paused'
                : 'failed';
            await client.query(
              `INSERT INTO economy_production_run
                 (world_id, run_id, order_id, cycle_no, units, inputs, outputs, waste_units,
                  cost_minor, status, idempotency_key)
               VALUES ($1,$2,$3,$4,0,'{}'::jsonb,'{}'::jsonb,0,0,'failed',$5)
               ON CONFLICT (world_id, order_id, cycle_no) DO NOTHING`,
              [
                worldId,
                randomUUID(),
                order.order_id,
                cycleNo,
                `production:${worldId}:${order.order_id}:${cycleNo}`,
              ],
            );
            await client.query(
              `UPDATE economy_production_order
                  SET status = $3, last_error = $4, updated_at = now()
                WHERE world_id = $1 AND order_id = $2`,
              [worldId, order.order_id, status, plan.blockers.join(',')],
            );
            waiting += 1;
            await client.query('RELEASE SAVEPOINT production_order');
            continue;
          }
          await this.#assertWarehouseCapacity(
            client,
            worldId,
            facilityRow.output_warehouse_id,
            plan.outputUnits + plan.byproducts.reduce((n, row) => n + row.units, 0),
          );
          const consumed: Record<string, number> = {};
          for (const input of plan.inputs) {
            const quantity = input.units * plan.batches;
            if (quantity <= 0) continue;
            await this.#consumeLots(client, {
              worldId,
              warehouseId: facilityRow.raw_warehouse_id,
              goodId: input.goodId,
              units: quantity,
              reason: 'production_input',
              sourceRef: `production:${order.order_id}`,
              idempotencyKey: `production:${worldId}:${order.order_id}:${cycleNo}:input:${input.goodId}`,
              nowMs,
            });
            consumed[input.goodId] = quantity;
          }
          const outputs: Record<string, number> = {};
          const unitCost =
            plan.outputUnits <= 0 ? 0 : Math.floor(plan.totalCostMinor / plan.outputUnits);
          const goodRow = await client.query<{ perishable_days: number }>(
            `SELECT perishable_days FROM economy_good WHERE world_id = $1 AND good_id = $2`,
            [worldId, recipe.outputGoodId],
          );
          const perishableDays = goodRow.rows[0]?.perishable_days ?? 0;
          if (plan.outputUnits > 0) {
            await this.#createLot(client, {
              worldId,
              warehouseId: facilityRow.output_warehouse_id,
              companyId: order.company_id,
              goodId: recipe.outputGoodId,
              units: plan.outputUnits,
              unitCostMinor: unitCost,
              qualityBp: 10_000,
              status: 'available',
              source: 'production',
              reason: 'production_output',
              sourceRef: `production:${order.order_id}`,
              producedAtMs: nowMs,
              expiresAtMs: perishableDays > 0 ? nowMs + perishableDays * 86_400_000 : null,
              idempotencyKey: `production:${worldId}:${order.order_id}:${cycleNo}:output:${recipe.outputGoodId}`,
            });
            outputs[recipe.outputGoodId] = plan.outputUnits;
          }
          for (const byproduct of plan.byproducts) {
            if (byproduct.units <= 0) continue;
            await this.#createLot(client, {
              worldId,
              warehouseId: facilityRow.output_warehouse_id,
              companyId: order.company_id,
              goodId: byproduct.goodId,
              units: byproduct.units,
              unitCostMinor: 0,
              qualityBp: 10_000,
              status: 'available',
              source: 'production',
              reason: 'production_output',
              sourceRef: `production:${order.order_id}`,
              producedAtMs: nowMs,
              expiresAtMs: null,
              idempotencyKey: `production:${worldId}:${order.order_id}:${cycleNo}:output:${byproduct.goodId}`,
            });
            outputs[byproduct.goodId] = byproduct.units;
          }
          let journalId: string | null = null;
          if (plan.cashCostMinor > 0) {
            const treasury = await this.#systemAccount(client, worldId, 'TREASURY_MAIN');
            journalId = await this.#postJournal(client, worldId, {
              operation: 'economy.production.run',
              ruleSet: WORLD_RULE_SET_ID,
              actorId: 'system-production',
              idempotencyKey: `production:${worldId}:${order.order_id}:${cycleNo}:cost`,
              memo: `energía y operación de ${recipe.outputGoodId}`,
              lines: [
                { accountId: wallet.id, amountMinor: -plan.cashCostMinor },
                { accountId: treasury.id, amountMinor: plan.cashCostMinor },
              ],
            });
          }
          await client.query(
            `INSERT INTO economy_production_run
               (world_id, run_id, order_id, cycle_no, units, inputs, outputs, waste_units,
                cost_minor, journal_id, status, idempotency_key)
             VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,'completed',$11)
             ON CONFLICT (world_id, order_id, cycle_no) DO NOTHING`,
            [
              worldId,
              randomUUID(),
              order.order_id,
              cycleNo,
              plan.outputUnits,
              JSON.stringify(consumed),
              JSON.stringify(outputs),
              plan.wasteUnits,
              plan.totalCostMinor,
              journalId,
              `production:${worldId}:${order.order_id}:${cycleNo}`,
            ],
          );
          await client.query(
            `UPDATE economy_production_order
                SET status = 'completed', produced_units = produced_units + $3,
                    cost_minor = cost_minor + $4, inputs_consumed = $5::jsonb,
                    last_error = '', updated_at = now()
              WHERE world_id = $1 AND order_id = $2`,
            [
              worldId,
              order.order_id,
              plan.outputUnits,
              plan.totalCostMinor,
              JSON.stringify(consumed),
            ],
          );
          completed += 1;
          units += plan.outputUnits;
          await client.query('RELEASE SAVEPOINT production_order');
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT production_order');
          await client.query('RELEASE SAVEPOINT production_order');
          // A victim must be retried as a whole cycle, never as a failed order.
          if (
            error instanceof Error &&
            'code' in error &&
            ['40P01', '40001', '55P03', '57014'].includes(String(error.code))
          )
            throw error;
          waiting += 1;
          await client.query(
            `UPDATE economy_production_order
                SET status = 'failed', last_error = $3, updated_at = now()
              WHERE world_id = $1 AND order_id = $2`,
            [worldId, order.order_id, String(error).slice(0, 500)],
          );
        }
      }
      const metrics = { completed, waiting, units };
      await this.#recordCycle(client, worldId, 'production', cycleNo, metrics);
      return metrics;
    });
  }

  async runPayrollCycle(
    worldId: string,
    day: string,
    _context?: WorldContext,
  ): Promise<{
    readonly companies: number;
    readonly paidMinor: number;
    readonly unpaidLines: number;
  }> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('día inválido');
    return this.#withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `payroll:${worldId}:${day}`,
      ]);
      // Seed households belong to the world from genesis. Player employment
      // may start after an overdue period, even while its job is still pending.
      const eligible = `(e.worker_kind = 'household' OR e.started_at < (($2::date + 1)::timestamp AT TIME ZONE 'UTC'))
        AND (e.ended_at IS NULL OR e.ended_at > ($2::date::timestamp AT TIME ZONE 'UTC'))`;
      const companies = await client.query<{ company_id: string }>(
        `SELECT DISTINCT c.company_id
           FROM economy_company c
           JOIN economy_job j ON j.world_id = c.world_id AND j.company_id = c.company_id
           JOIN economy_employment e ON e.world_id = j.world_id AND e.job_id = j.job_id
          WHERE c.world_id = $1 AND c.status IN ('active','suspended') AND ${eligible}
          ORDER BY c.company_id`,
        [worldId, day],
      );
      let processed = 0;
      let paidTotal = 0;
      let unpaidLines = 0;
      for (const company of companies.rows) {
        const existing = await client.query(
          `SELECT 1 FROM economy_payroll_run
            WHERE world_id = $1 AND company_id = $2 AND day = $3`,
          [worldId, company.company_id, day],
        );
        if (existing.rowCount === 1) continue;
        const wallet = await this.#ensureWallet(client, worldId, 'firm', company.company_id);
        let cash = asInt(wallet.balance_minor, 'cash');
        const employments = await client.query<{
          employment_id: string;
          worker_kind: string;
          worker_id: string;
          positions: number;
          wage_minor: string | number;
        }>(
          `SELECT e.employment_id, e.worker_kind, e.worker_id, e.positions, e.wage_minor
             FROM economy_employment e
             JOIN economy_job j ON j.world_id = e.world_id AND j.job_id = e.job_id
            WHERE e.world_id = $1 AND j.company_id = $3 AND ${eligible}
            ORDER BY e.employment_id`,
          [worldId, day, company.company_id],
        );
        const lines: {
          employmentId: string;
          workerKind: string;
          workerId: string;
          gross: number;
          tax: number;
          net: number;
          paid: boolean;
        }[] = [];
        let paidGross = 0;
        let paidTax = 0;
        let paidNet = 0;
        for (const employment of employments.rows) {
          const gross = asInt(employment.wage_minor, 'wage_minor') * employment.positions;
          const tax = Math.floor((gross * this.#rules.taxes.payrollBp) / 10_000);
          const net = gross - tax;
          const paid = cash >= gross;
          if (paid) {
            cash -= gross;
            paidGross += gross;
            paidTax += tax;
            paidNet += net;
          } else {
            unpaidLines += 1;
          }
          lines.push({
            employmentId: employment.employment_id,
            workerKind: employment.worker_kind,
            workerId: employment.worker_id,
            gross,
            tax,
            net,
            paid,
          });
        }
        let journalId: string | null = null;
        if (paidGross > 0) {
          const treasury = await this.#systemAccount(client, worldId, 'TREASURY_TAXES_INCOME');
          const journalLines: { accountId: string; amountMinor: number }[] = [
            { accountId: wallet.id, amountMinor: -paidGross },
            { accountId: treasury.id, amountMinor: paidTax },
          ];
          for (const line of lines) {
            if (!line.paid) continue;
            const kind =
              line.workerKind === 'npc'
                ? 'npc'
                : line.workerKind === 'household'
                  ? 'household'
                  : 'character';
            const worker = await this.#ensureWallet(client, worldId, kind, line.workerId);
            journalLines.push({ accountId: worker.id, amountMinor: line.net });
          }
          journalId = await this.#postJournal(client, worldId, {
            operation: 'economy.payroll.run',
            ruleSet: WORLD_RULE_SET_ID,
            actorId: 'system-payroll',
            idempotencyKey: `payroll:${worldId}:${company.company_id}:${day}`,
            memo: `nómina ${day}`,
            lines: journalLines,
          });
        }
        const unpaidForCompany = lines.filter((line) => !line.paid).length;
        const status = paidGross === 0 ? 'failed' : unpaidForCompany > 0 ? 'partial' : 'paid';
        await client.query(
          `INSERT INTO economy_payroll_run
             (world_id, run_id, company_id, day, gross_minor, tax_minor, net_minor,
              paid_minor, status, journal_id, idempotency_key)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10)
           ON CONFLICT (world_id, company_id, day) DO NOTHING`,
          [
            worldId,
            randomUUID(),
            company.company_id,
            day,
            paidGross,
            paidTax,
            paidNet,
            status,
            journalId,
            `payroll:${worldId}:${company.company_id}:${day}`,
          ],
        );
        const runRow = await client.query<{ run_id: string }>(
          `SELECT run_id FROM economy_payroll_run
            WHERE world_id = $1 AND company_id = $2 AND day = $3`,
          [worldId, company.company_id, day],
        );
        const runId = runRow.rows[0]?.run_id;
        if (runId === undefined) continue;
        for (const line of lines) {
          await client.query(
            `INSERT INTO economy_payroll_line
               (world_id, run_id, employment_id, worker_kind, worker_id, gross_minor,
                tax_minor, net_minor, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
             ON CONFLICT (world_id, run_id, employment_id) DO NOTHING`,
            [
              worldId,
              runId,
              line.employmentId,
              line.workerKind,
              line.workerId,
              line.gross,
              line.tax,
              line.net,
              line.paid ? 'paid' : 'unpaid',
            ],
          );
        }
        const distress = unpaidForCompany > 0 ? 1 : 0;
        await client.query(
          `UPDATE economy_company
              SET distress_days = CASE WHEN $3 > 0 THEN distress_days + 1 ELSE 0 END,
                  status = CASE
                    WHEN $3 > 0 AND distress_days + 1 >= $4 THEN 'bankrupt'
                    WHEN $3 > 0 AND distress_days + 1 >= $5 THEN 'suspended'
                    ELSE status END,
                  updated_at = now()
            WHERE world_id = $1 AND company_id = $2`,
          [
            worldId,
            company.company_id,
            distress,
            this.#rules.payroll.bankruptAfterUnpaidDays,
            this.#rules.payroll.suspendAfterUnpaidDays,
          ],
        );
        processed += 1;
        paidTotal += paidNet;
      }
      return { companies: processed, paidMinor: paidTotal, unpaidLines };
    });
  }

  async runHouseholdCycle(
    worldId: string,
    cycleNo: number,
    context?: WorldContext,
  ): Promise<{
    readonly purchasedUnits: number;
    readonly unsatisfiedUnits: number;
    readonly spentMinor: number;
  }> {
    return this.#withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `households:${worldId}:${cycleNo}`,
      ]);
      const already = await this.#cycleResult<{
        purchasedUnits: number;
        unsatisfiedUnits: number;
        spentMinor: number;
      }>(client, worldId, 'households', cycleNo);
      if (already !== null) return already;
      const nowMs = context?.nowMs ?? this.#now();
      const cohorts = await client.query<{
        cohort_id: string;
        population: number;
        need_profile: unknown;
      }>(
        `SELECT cohort_id, population, need_profile FROM economy_household_cohort
          WHERE world_id = $1 AND active ORDER BY cohort_id`,
        [worldId],
      );
      let purchasedUnits = 0;
      let unsatisfiedUnits = 0;
      let spentMinor = 0;
      for (const cohort of cohorts.rows) {
        const wallet = await this.#ensureWallet(client, worldId, 'household', cohort.cohort_id);
        const needs = (
          cohort.need_profile as {
            goodId: string;
            perCapitaMilliUnits: number;
            priority?: number;
          }[]
        ).map((need, index) => ({
          goodId: need.goodId,
          perCapitaMilliUnits: need.perCapitaMilliUnits,
          priority: need.priority ?? index + 1,
        }));
        const prices = new Map<
          string,
          HouseholdPrice & { warehouseId: string; companyId: string | null }
        >();
        for (const need of needs) {
          const stock = await client.query<{
            warehouse_id: string;
            company_id: string | null;
            units: string | number;
          }>(
            `SELECT l.warehouse_id, w.company_id, sum(l.quantity_units - l.reserved_units) AS units
               FROM economy_inventory_lot l
               JOIN economy_warehouse w ON w.world_id = l.world_id AND w.warehouse_id = l.warehouse_id
              WHERE l.world_id = $1 AND w.warehouse_kind = 'retail' AND l.good_id = $2
                AND l.status = 'available' AND l.quantity_units - l.reserved_units > 0
                AND (l.expires_at_ms IS NULL OR l.expires_at_ms > $3)
              GROUP BY l.warehouse_id, w.company_id
              ORDER BY l.warehouse_id LIMIT 1`,
            [worldId, need.goodId, nowMs],
          );
          const stockRow = stock.rows[0];
          if (stockRow === undefined) continue;
          const priceRow = await client.query<{ price_minor: string | number }>(
            `SELECT price_minor FROM economy_price_state WHERE world_id = $1 AND good_id = $2`,
            [worldId, need.goodId],
          );
          const wholesale = asInt(priceRow.rows[0]?.price_minor ?? 0, 'price_minor');
          prices.set(need.goodId, {
            goodId: need.goodId,
            priceMinor: retailPrice(wholesale, this.#rules.prices.retailMarkupBp),
            availableUnits: asInt(stockRow.units, 'units'),
            warehouseId: stockRow.warehouse_id,
            companyId: stockRow.company_id,
          });
        }
        const plan = planHouseholdConsumption({
          cohortId: cohort.cohort_id,
          population: cohort.population,
          balanceMinor: asInt(wallet.balance_minor, 'balance'),
          needs,
          prices,
          consumptionShareBp: this.#rules.households.consumptionShareBp,
        });
        for (const purchase of plan.purchases) {
          const key = `household:${worldId}:${cohort.cohort_id}:${purchase.goodId}:${cycleNo}`;
          const existing = await client.query(
            `SELECT 1 FROM economy_household_consumption
              WHERE world_id = $1 AND idempotency_key = $2`,
            [worldId, key],
          );
          if (existing.rowCount === 1) continue;
          const price = prices.get(purchase.goodId);
          if (purchase.purchasedUnits > 0 && price !== undefined) {
            const tax = Math.floor((purchase.totalMinor * this.#rules.taxes.salesBp) / 10_000);
            const seller =
              price.companyId === null
                ? await this.#systemAccount(client, worldId, 'STATE_MARKET_MAIN')
                : await this.#ensureWallet(client, worldId, 'firm', price.companyId);
            const treasury = await this.#systemAccount(client, worldId, 'TREASURY_MAIN');
            await this.#consumeLots(client, {
              worldId,
              warehouseId: price.warehouseId,
              goodId: purchase.goodId,
              units: purchase.purchasedUnits,
              reason: 'sale',
              sourceRef: `household:${cohort.cohort_id}`,
              idempotencyKey: `${key}:sale`,
              nowMs,
            });
            const journalId = await this.#postJournal(client, worldId, {
              operation: 'economy.household.consume',
              ruleSet: WORLD_RULE_SET_ID,
              actorId: `household:${cohort.cohort_id}`,
              idempotencyKey: `${key}:journal`,
              memo: `consumo de ${purchase.goodId}`,
              lines: [
                { accountId: wallet.id, amountMinor: -purchase.totalMinor },
                { accountId: seller.id, amountMinor: purchase.totalMinor - tax },
                { accountId: treasury.id, amountMinor: tax },
              ],
            });
            await client.query(
              `INSERT INTO economy_household_consumption
                 (world_id, consumption_id, cohort_id, good_id, cycle_no, demand_units,
                  purchased_units, unsatisfied_units, unit_price_minor, total_minor, tax_minor,
                  journal_id, idempotency_key)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
              [
                worldId,
                randomUUID(),
                cohort.cohort_id,
                purchase.goodId,
                cycleNo,
                purchase.demandUnits,
                purchase.purchasedUnits,
                purchase.unsatisfiedUnits,
                purchase.unitPriceMinor,
                purchase.totalMinor,
                tax,
                journalId,
                key,
              ],
            );
            purchasedUnits += purchase.purchasedUnits;
            spentMinor += purchase.totalMinor;
            unsatisfiedUnits += purchase.unsatisfiedUnits;
          } else {
            await client.query(
              `INSERT INTO economy_household_consumption
                 (world_id, consumption_id, cohort_id, good_id, cycle_no, demand_units,
                  purchased_units, unsatisfied_units, unit_price_minor, total_minor, tax_minor,
                  journal_id, idempotency_key)
               VALUES ($1,$2,$3,$4,$5,$6,0,$6,$7,0,0,NULL,$8)`,
              [
                worldId,
                randomUUID(),
                cohort.cohort_id,
                purchase.goodId,
                cycleNo,
                purchase.demandUnits,
                Math.max(1, purchase.unitPriceMinor),
                key,
              ],
            );
            unsatisfiedUnits += purchase.unsatisfiedUnits;
          }
        }
      }
      const metrics = { purchasedUnits, unsatisfiedUnits, spentMinor };
      await this.#recordCycle(client, worldId, 'households', cycleNo, metrics);
      return metrics;
    });
  }

  async runReplenishmentCycle(
    worldId: string,
    cycleNo: number,
    tick: number,
    context?: WorldContext,
  ): Promise<{ readonly orders: number; readonly units: number }> {
    return this.#withTransaction(async (client) => {
      await this.#lockSupply(client, worldId);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `replenishment:${worldId}:${cycleNo}`,
      ]);
      const nowMs = context?.nowMs ?? this.#now();
      const already = await this.#cycleResult<{ orders: number; units: number }>(
        client,
        worldId,
        'logistics',
        cycleNo,
      );
      if (already !== null) return already;
      let orders = 0;
      let units = 0;
      const rawNeeds = await client.query<{
        company_id: string;
        raw_warehouse_id: string;
        good_id: string;
        input_units: string | number;
        output_units: string | number;
        capacity_units: string | number;
      }>(
        `SELECT f.company_id, f.raw_warehouse_id, ri.good_id, ri.units AS input_units,
                r.output_units, f.capacity_units
           FROM economy_facility f
           JOIN economy_facility_recipe fr
             ON fr.world_id = f.world_id AND fr.facility_id = f.facility_id
           JOIN economy_recipe r ON r.world_id = fr.world_id AND r.recipe_id = fr.recipe_id
           JOIN economy_recipe_input ri ON ri.world_id = r.world_id AND ri.recipe_id = r.recipe_id
          WHERE f.world_id = $1 AND f.status = 'operational'
          ORDER BY f.company_id, ri.good_id`,
        [worldId],
      );
      const seen = new Set<string>();
      for (const need of rawNeeds.rows) {
        const key = `${need.company_id}:${need.good_id}:${need.raw_warehouse_id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const batches = Math.max(
          1,
          Math.floor(asInt(need.capacity_units, 'capacity') / asInt(need.output_units, 'output')),
        );
        const target = Math.min(
          this.#rules.replenishment.maxOrderUnits,
          asInt(need.input_units, 'input_units') *
            batches *
            this.#rules.replenishment.rawTargetCycles,
        );
        const stock = await client.query<{ units: string | number }>(
          `SELECT COALESCE(sum(quantity_units - reserved_units), 0) AS units
             FROM economy_inventory_lot
            WHERE world_id = $1 AND warehouse_id = $2 AND good_id = $3 AND status = 'available'
              AND (expires_at_ms IS NULL OR expires_at_ms > $4)`,
          [worldId, need.raw_warehouse_id, need.good_id, nowMs],
        );
        const available = asInt(stock.rows[0]?.units ?? 0, 'stock');
        if (available >= target) continue;
        const open = await client.query(
          `SELECT 1 FROM economy_supplier_order
            WHERE world_id = $1 AND buyer_company_id = $2 AND good_id = $3
              AND status IN ('confirmed', 'shipped')`,
          [worldId, need.company_id, need.good_id],
        );
        if (open.rowCount !== 0) continue;
        const supplier = await this.#findSupplier(
          client,
          worldId,
          need.company_id,
          need.good_id,
          target - available,
          nowMs,
        );
        if (supplier === null) continue;
        const quantity = Math.min(target - available, supplier.units);
        if (quantity < 1) continue;
        await client.query('SAVEPOINT replenishment_order');
        try {
          await this.#createSupplierOrderTx(client, {
            worldId,
            buyerCompanyId: need.company_id,
            supplierCompanyId: supplier.companyId,
            goodId: need.good_id,
            units: quantity,
            idempotencyKey: `auto:${worldId}:${need.company_id}:${need.good_id}:${cycleNo}`,
            actorId: 'cycle:replenishment',
            tick,
            originWarehouseId: supplier.warehouseId,
            destWarehouseId: need.raw_warehouse_id,
            nowMs,
          });
          orders += 1;
          units += quantity;
          await client.query('RELEASE SAVEPOINT replenishment_order');
        } catch {
          await client.query('ROLLBACK TO SAVEPOINT replenishment_order');
          await client.query('RELEASE SAVEPOINT replenishment_order');
        }
      }

      const population = await client.query<{ population: string | number }>(
        `SELECT COALESCE(sum(population), 0) AS population FROM economy_household_cohort
          WHERE world_id = $1 AND active`,
        [worldId],
      );
      const totalPopulation = asInt(population.rows[0]?.population ?? 0, 'population');
      for (const need of HOUSEHOLD_NEEDS) {
        const target = Math.max(
          1,
          Math.ceil(
            (totalPopulation *
              need.perCapitaMilliUnits *
              this.#rules.replenishment.retailTargetDays) /
              1_000,
          ),
        );
        const stock = await client.query<{ units: string | number }>(
          `SELECT COALESCE(sum(l.quantity_units - l.reserved_units), 0) AS units
             FROM economy_inventory_lot l
             JOIN economy_warehouse w ON w.world_id = l.world_id AND w.warehouse_id = l.warehouse_id
            WHERE l.world_id = $1 AND w.company_id = 'comercio_nacional'
              AND w.warehouse_kind = 'retail' AND l.good_id = $2 AND l.status = 'available'
              AND (l.expires_at_ms IS NULL OR l.expires_at_ms > $3)`,
          [worldId, need.goodId, nowMs],
        );
        const available = asInt(stock.rows[0]?.units ?? 0, 'retail stock');
        if (available >= target) continue;
        const open = await client.query(
          `SELECT 1 FROM economy_supplier_order
            WHERE world_id = $1 AND buyer_company_id = 'comercio_nacional' AND good_id = $2
              AND status IN ('confirmed', 'shipped')`,
          [worldId, need.goodId],
        );
        if (open.rowCount !== 0) continue;
        const supplier = await this.#findSupplier(
          client,
          worldId,
          'comercio_nacional',
          need.goodId,
          target - available,
          nowMs,
        );
        if (supplier === null) continue;
        const quantity = Math.min(target - available, supplier.units);
        if (quantity < 1) continue;
        await client.query('SAVEPOINT replenishment_order');
        try {
          await this.#createSupplierOrderTx(client, {
            worldId,
            buyerCompanyId: 'comercio_nacional',
            supplierCompanyId: supplier.companyId,
            goodId: need.goodId,
            units: quantity,
            idempotencyKey: `auto:${worldId}:comercio_nacional:${need.goodId}:${cycleNo}`,
            actorId: 'cycle:replenishment',
            tick,
            originWarehouseId: supplier.warehouseId,
            destWarehouseId: 'comercio_retail',
            nowMs,
          });
          orders += 1;
          units += quantity;
          await client.query('RELEASE SAVEPOINT replenishment_order');
        } catch {
          await client.query('ROLLBACK TO SAVEPOINT replenishment_order');
          await client.query('RELEASE SAVEPOINT replenishment_order');
        }
      }
      const metrics = { orders, units };
      await this.#recordCycle(client, worldId, 'logistics', cycleNo, metrics);
      return metrics;
    });
  }

  async #findSupplier(
    client: PoolClient,
    worldId: string,
    buyerCompanyId: string,
    goodId: string,
    wantedUnits: number,
    nowMs: number,
  ): Promise<{ companyId: string; warehouseId: string; units: number } | null> {
    const rows = await client.query<{
      company_id: string;
      warehouse_id: string;
      units: string | number;
    }>(
      `SELECT l.company_id, l.warehouse_id, sum(l.quantity_units - l.reserved_units) AS units
         FROM economy_inventory_lot l
         JOIN economy_warehouse w ON w.world_id = l.world_id AND w.warehouse_id = l.warehouse_id
        WHERE l.world_id = $1 AND l.good_id = $2 AND l.status = 'available'
          AND l.company_id IS NOT NULL AND l.company_id <> $3
          AND l.quantity_units - l.reserved_units > 0
          AND (l.expires_at_ms IS NULL OR l.expires_at_ms > $4)
          AND w.warehouse_kind IN ('finished', 'retail')
        GROUP BY l.company_id, l.warehouse_id
        HAVING sum(l.quantity_units - l.reserved_units) > 0
        ORDER BY sum(l.quantity_units - l.reserved_units) DESC, l.company_id, l.warehouse_id
        LIMIT 1`,
      [worldId, goodId, buyerCompanyId, nowMs],
    );
    const found = rows.rows[0];
    if (found === undefined) return null;
    return {
      companyId: found.company_id,
      warehouseId: found.warehouse_id,
      units: Math.min(wantedUnits, asInt(found.units, 'units')),
    };
  }

  async runForeignTradeCycle(
    worldId: string,
    cycleNo: number,
    tick: number,
    context?: WorldContext,
  ): Promise<{ readonly orders: number; readonly units: number; readonly paidMinor: number }> {
    return this.#withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `foreign-trade:${worldId}:${cycleNo}`,
      ]);
      const already = await this.#cycleResult<{
        orders: number;
        units: number;
        paidMinor: number;
      }>(client, worldId, 'foreign_trade', cycleNo);
      if (already !== null) return already;
      const nowMs = context?.nowMs ?? this.#now();
      const targetUnits = 300;
      const stock = await client.query<{ units: string | number }>(
        `SELECT COALESCE(sum(quantity_units - reserved_units), 0) AS units
           FROM economy_inventory_lot
          WHERE world_id = $1 AND warehouse_id = 'import_raw' AND good_id = 'combustible'
            AND status = 'available' AND (expires_at_ms IS NULL OR expires_at_ms > $2)`,
        [worldId, nowMs],
      );
      const available = asInt(stock.rows[0]?.units ?? 0, 'import stock');
      let orders = 0;
      let units = 0;
      let paidMinor = 0;
      if (available < targetUnits) {
        const open = await client.query(
          `SELECT 1 FROM economy_foreign_trade_order
            WHERE world_id = $1 AND company_id = 'importadora_nacional' AND good_id = 'combustible'
              AND direction = 'import' AND status = 'in_transit'`,
          [worldId],
        );
        if (open.rowCount === 0) {
          const quantity = Math.min(
            this.#rules.foreignTrade.importQuotaUnits,
            targetUnits - available,
          );
          const good = await client.query<{ reference_price_minor: string | number }>(
            `SELECT reference_price_minor FROM economy_good WHERE world_id = $1 AND good_id = 'combustible'`,
            [worldId],
          );
          const referencePrice = asInt(good.rows[0]?.reference_price_minor ?? 0, 'reference');
          const unitPrice = Math.ceil(
            (referencePrice * this.#rules.foreignTrade.importMarkupBp) / 10_000,
          );
          const total = unitPrice * quantity;
          const wallet = await this.#ensureWallet(client, worldId, 'firm', 'importadora_nacional');
          if (asInt(wallet.balance_minor, 'balance_minor') < total) {
            const skipped = { orders, units, paidMinor };
            await this.#recordCycle(client, worldId, 'foreign_trade', cycleNo, skipped);
            return skipped;
          }
          const external = await this.#systemAccount(client, worldId, 'EXTERNAL_SECTOR');
          await this.#postJournal(client, worldId, {
            operation: 'economy.foreign.import',
            ruleSet: WORLD_RULE_SET_ID,
            actorId: 'cycle:foreign-trade',
            idempotencyKey: `auto-import:${worldId}:combustible:${cycleNo}:journal`,
            memo: 'importación automática de combustible (TEST_ONLY)',
            lines: [
              { accountId: wallet.id, amountMinor: -total },
              { accountId: external.id, amountMinor: total },
            ],
          });
          await client.query(
            `INSERT INTO economy_foreign_trade_order
               (world_id, order_id, company_id, direction, good_id, units, unit_price_minor,
                total_minor, quota_units, cycle_no, status, arrive_tick, journal_id, idempotency_key)
             SELECT $1,$2,'importadora_nacional','import','combustible',$3,$4,$5,$6,$7,'in_transit',$8,j.id,$9
               FROM economy_journal j
              WHERE j.world_id = $1 AND j.idempotency_key = $10`,
            [
              worldId,
              randomUUID(),
              quantity,
              unitPrice,
              total,
              this.#rules.foreignTrade.importQuotaUnits,
              cycleNo,
              tick + this.#rules.foreignTrade.transitTicks,
              `auto-import:${worldId}:combustible:${cycleNo}`,
              `auto-import:${worldId}:combustible:${cycleNo}:journal`,
            ],
          );
          orders = 1;
          units = quantity;
          paidMinor = total;
        }
      }
      const metrics = { orders, units, paidMinor };
      await this.#recordCycle(client, worldId, 'foreign_trade', cycleNo, metrics);
      return metrics;
    });
  }

  async updatePrices(
    worldId: string,
    cycleNo: number,
    context?: WorldContext,
  ): Promise<{ readonly updated: number }> {
    return this.#withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `pricing:${worldId}`,
      ]);
      const nowMs = context?.nowMs ?? this.#now();
      const already = await this.#cycleResult<{ updated: number }>(
        client,
        worldId,
        'pricing',
        cycleNo,
      );
      if (already !== null) return already;
      // A late delivery from an earlier deployment may predate the ordered outbox.
      const later = await client.query(
        `SELECT 1 FROM economy_cycle_run WHERE world_id=$1 AND cycle_kind='pricing' AND cycle_no>$2 LIMIT 1`,
        [worldId, cycleNo],
      );
      if (later.rowCount) return { updated: 0 };
      const goods = await client.query<{
        good_id: string;
        price_minor: string | number;
        cost_basis_minor: string | number;
        reference_cost_minor: string | number;
        reference_price_minor: string | number;
      }>(
        `SELECT ps.good_id, ps.price_minor, ps.cost_basis_minor,
                g.reference_cost_minor, g.reference_price_minor
           FROM economy_price_state ps
           JOIN economy_good g ON g.world_id = ps.world_id AND g.good_id = ps.good_id
          WHERE ps.world_id = $1 AND g.active
          ORDER BY ps.good_id`,
        [worldId],
      );
      let updated = 0;
      for (const good of goods.rows) {
        const supply = await client.query<{ units: string | number; cost: string | number }>(
          `SELECT COALESCE(sum(l.quantity_units - l.reserved_units), 0) AS units,
                  CASE WHEN COALESCE(sum(l.quantity_units - l.reserved_units), 0) = 0
                       THEN COALESCE($3::bigint, 0)
                       ELSE round(sum((l.quantity_units - l.reserved_units) * l.unit_cost_minor) /
                                  sum(l.quantity_units - l.reserved_units))
                  END AS cost
             FROM economy_inventory_lot l
             JOIN economy_warehouse w ON w.world_id = l.world_id AND w.warehouse_id = l.warehouse_id
            WHERE l.world_id = $1 AND l.good_id = $2 AND l.status = 'available'
              AND (l.expires_at_ms IS NULL OR l.expires_at_ms > $4)
              AND w.warehouse_kind IN ('finished', 'retail')`,
          [worldId, good.good_id, asInt(good.reference_cost_minor, 'reference_cost_minor'), nowMs],
        );
        const supplyUnits = asInt(supply.rows[0]?.units ?? 0, 'supply');
        const costBasis = Math.max(
          1,
          asInt(supply.rows[0]?.cost ?? 0, 'cost') ||
            asInt(good.reference_cost_minor, 'reference_cost_minor'),
        );
        const demand = await client.query<{ units: string | number }>(
          `SELECT COALESCE(sum(demand_units), 0) AS units FROM economy_household_consumption
            WHERE world_id = $1 AND good_id = $2 AND cycle_no = $3`,
          [worldId, good.good_id, cycleNo],
        );
        const demandUnits = asInt(demand.rows[0]?.units ?? 0, 'demand');
        const decision = nextPrice({
          currentPriceMinor: asInt(good.price_minor, 'price_minor'),
          costBasisMinor: costBasis,
          demandUnits,
          supplyUnits,
          referencePriceMinor: asInt(good.reference_price_minor, 'reference_price_minor'),
          policy: this.#rules.prices,
        });
        const applied = await client.query(
          `UPDATE economy_price_state
              SET price_minor = $3, cost_basis_minor = $4, demand_units = $5,
                  supply_units = $6, version = version + 1, updated_cycle = $7, updated_at = now()
            WHERE world_id = $1 AND good_id = $2 AND updated_cycle <= $7`,
          [
            worldId,
            good.good_id,
            decision.priceMinor,
            costBasis,
            demandUnits,
            supplyUnits,
            cycleNo,
          ],
        );
        if ((applied.rowCount ?? 0) > 0) {
          await client.query(
            `INSERT INTO economy_price_history
               (world_id, good_id, cycle_no, price_minor, cost_basis_minor, demand_units,
                supply_units, rule_version)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             ON CONFLICT (world_id, good_id, cycle_no) DO NOTHING`,
            [
              worldId,
              good.good_id,
              cycleNo,
              decision.priceMinor,
              costBasis,
              demandUnits,
              supplyUnits,
              this.#rules.version,
            ],
          );
          updated += 1;
        }
      }
      const metrics = { updated };
      await this.#recordCycle(client, worldId, 'pricing', cycleNo, metrics);
      return metrics;
    });
  }

  /** Una confirmación perdida solo permite volver a publicar el mismo cierre. */
  async dailyClosed(
    worldId: string,
    receipt: NonNullable<WorldContext['dailyReceipt']>,
  ): Promise<boolean> {
    const result = await this.#pool.query(
      `SELECT r.status='completed' AND r.metrics->'dailyReceipt'=$3::jsonb
              AND i.cycle_no IS NOT NULL AS matches
         FROM (SELECT * FROM economy_cycle_run WHERE world_id=$1 AND cycle_no=$2 AND cycle_kind='indicators') r
         FULL JOIN (SELECT cycle_no FROM economy_indicator_snapshot WHERE world_id=$1 AND cycle_no=$2) i
           ON i.cycle_no=r.cycle_no`,
      [worldId, receipt.cycle, receipt],
    );
    if (!result.rowCount) return false;
    if (result.rows[0].matches !== true) throw new Error('Conciliar recibo de cierre diario');
    return true;
  }

  async snapshotIndicators(
    worldId: string,
    cycleNo: number,
    _context?: WorldContext,
  ): Promise<IndicatorView> {
    return this.#withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `indicators:${worldId}:${cycleNo}`,
      ]);
      const existing = await client.query<{ cycle_no: string | number }>(
        `SELECT cycle_no FROM economy_indicator_snapshot WHERE world_id = $1 AND cycle_no = $2`,
        [worldId, cycleNo],
      );
      if (existing.rows[0] !== undefined) {
        if (_context?.dailyReceipt) {
          const receipt = await client.query(
            `SELECT 1 FROM economy_cycle_run WHERE world_id=$1 AND cycle_no=$2
             AND cycle_kind='indicators' AND status='completed' AND metrics->'dailyReceipt'=$3::jsonb`,
            [worldId, cycleNo, _context.dailyReceipt],
          );
          if (!receipt.rowCount) throw new Error('Conciliar recibo de cierre diario');
        }
        const row = await client.query<{
          cycle_no: string | number;
          money_supply_minor: string | number;
          inflation_bp: number;
          production_units: string | number;
          consumption_units: string | number;
          unemployment_bp: number;
          avg_wage_minor: string | number;
          unsatisfied_units: string | number;
          imports_minor: string | number;
          exports_minor: string | number;
          treasury_cash_minor: string | number;
          created_at: Date;
        }>(`SELECT * FROM economy_indicator_snapshot WHERE world_id = $1 AND cycle_no = $2`, [
          worldId,
          cycleNo,
        ]);
        const found = row.rows[0];
        if (found !== undefined) {
          return {
            cycleNo: asInt(found.cycle_no, 'cycle_no'),
            moneySupplyMinor: asInt(found.money_supply_minor, 'money_supply_minor'),
            inflationBp: found.inflation_bp,
            productionUnits: asInt(found.production_units, 'production_units'),
            consumptionUnits: asInt(found.consumption_units, 'consumption_units'),
            unemploymentBp: found.unemployment_bp,
            avgWageMinor: asInt(found.avg_wage_minor, 'avg_wage_minor'),
            unsatisfiedUnits: asInt(found.unsatisfied_units, 'unsatisfied_units'),
            importsMinor: asInt(found.imports_minor, 'imports_minor'),
            exportsMinor: asInt(found.exports_minor, 'exports_minor'),
            treasuryCashMinor: asInt(found.treasury_cash_minor, 'treasury_cash_minor'),
            createdAt: found.created_at.toISOString(),
          };
        }
      }
      const supply = await client.query<{ supply: string | number }>(
        `SELECT COALESCE(-sum(balance_minor), 0) AS supply FROM economy_account
          WHERE world_id = $1 AND kind = 'issuance' AND currency = 'CUP'`,
        [worldId],
      );
      const production = await client.query<{ units: string | number }>(
        `SELECT COALESCE(sum(units), 0) AS units FROM economy_production_run
          WHERE world_id = $1 AND cycle_no = $2 AND status = 'completed'`,
        [worldId, cycleNo],
      );
      const consumption = await client.query<{
        units: string | number;
        unsatisfied: string | number;
      }>(
        `SELECT COALESCE(sum(purchased_units), 0) AS units,
                COALESCE(sum(unsatisfied_units), 0) AS unsatisfied
           FROM economy_household_consumption WHERE world_id = $1 AND cycle_no = $2`,
        [worldId, cycleNo],
      );
      // El censo no se multiplica por los contratos. Los jugadores cobran nómina
      // pero no forman parte de los indicadores laborales de la población NPC.
      const labor = await client.query<{ employed: string | number; population: string | number }>(
        `SELECT (SELECT COALESCE(sum(population), 0) FROM economy_household_cohort
                  WHERE world_id = $1 AND active) AS population,
                COALESCE(sum(positions), 0) AS employed
           FROM economy_employment
          WHERE world_id = $1 AND status = 'active' AND worker_kind IN ('npc', 'household')`,
        [worldId],
      );
      const foreign = await client.query<{
        imports: string | number;
        exports: string | number;
      }>(
        `SELECT COALESCE(sum(total_minor) FILTER (WHERE direction = 'import'), 0) AS imports,
                COALESCE(sum(total_minor) FILTER (WHERE direction = 'export'), 0) AS exports
           FROM economy_foreign_trade_order WHERE world_id = $1 AND cycle_no = $2`,
        [worldId, cycleNo],
      );
      const treasury = await this.#systemAccount(client, worldId, 'TREASURY_MAIN');
      const priceRows = await client.query<{
        good_id: string;
        price_minor: string | number | null;
        reference_price_minor: string | number;
        previous_price: string | number | null;
      }>(
        `SELECT ps.good_id,
                COALESCE(h.price_minor,
                         CASE WHEN ps.updated_cycle <= $2 THEN ps.price_minor END) AS price_minor,
                g.reference_price_minor,
                (SELECT h2.price_minor FROM economy_price_history h2
                  WHERE h2.world_id = ps.world_id AND h2.good_id = ps.good_id
                    AND h2.cycle_no < $2
                  ORDER BY h2.cycle_no DESC LIMIT 1) AS previous_price
           FROM economy_price_state ps
           JOIN economy_good g ON g.world_id = ps.world_id AND g.good_id = ps.good_id
           LEFT JOIN economy_price_history h
             ON h.world_id = ps.world_id AND h.good_id = ps.good_id AND h.cycle_no = $2
          WHERE ps.world_id = $1 AND g.active
            AND (h.price_minor IS NOT NULL OR ps.updated_cycle <= $2)`,
        [worldId, cycleNo],
      );
      const observations: PriceObservation[] = priceRows.rows.map((row) => {
        const current = asInt(row.price_minor ?? 0, 'price_minor');
        return {
          goodId: row.good_id,
          priceMinor: current,
          previousPriceMinor:
            row.previous_price === null ? current : asInt(row.previous_price, 'previous_price'),
          weight: asInt(row.reference_price_minor, 'reference_price_minor'),
        };
      });
      const wages: number[] = [];
      const employmentRows = await client.query<{ positions: number; wage_minor: string | number }>(
        `SELECT positions, wage_minor FROM economy_employment
          WHERE world_id = $1 AND status = 'active'
            AND worker_kind IN ('npc', 'household')`,
        [worldId],
      );
      for (const row of employmentRows.rows) {
        for (let index = 0; index < row.positions; index += 1) {
          wages.push(asInt(row.wage_minor, 'wage_minor'));
        }
      }
      const indicators = computeIndicators({
        moneySupplyMinor: asInt(supply.rows[0]?.supply ?? 0, 'supply'),
        prices: observations,
        productionUnits: asInt(production.rows[0]?.units ?? 0, 'production'),
        consumptionUnits: asInt(consumption.rows[0]?.units ?? 0, 'consumption'),
        employedWorkers: asInt(labor.rows[0]?.employed ?? 0, 'employed'),
        laborForce: asInt(labor.rows[0]?.population ?? 0, 'population'),
        wages,
        unsatisfiedUnits: asInt(consumption.rows[0]?.unsatisfied ?? 0, 'unsatisfied'),
        importsMinor: asInt(foreign.rows[0]?.imports ?? 0, 'imports'),
        exportsMinor: asInt(foreign.rows[0]?.exports ?? 0, 'exports'),
        treasuryCashMinor: asInt(treasury.balance_minor, 'treasury'),
      });
      await client.query(
        `INSERT INTO economy_indicator_snapshot
           (world_id, cycle_no, money_supply_minor, inflation_bp, production_units,
            consumption_units, unemployment_bp, avg_wage_minor, unsatisfied_units,
            imports_minor, exports_minor, treasury_cash_minor)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (world_id, cycle_no) DO UPDATE
           SET money_supply_minor = EXCLUDED.money_supply_minor,
               inflation_bp = EXCLUDED.inflation_bp,
               production_units = EXCLUDED.production_units,
               consumption_units = EXCLUDED.consumption_units,
               unemployment_bp = EXCLUDED.unemployment_bp,
               avg_wage_minor = EXCLUDED.avg_wage_minor,

               unsatisfied_units = EXCLUDED.unsatisfied_units,
               imports_minor = EXCLUDED.imports_minor,
               exports_minor = EXCLUDED.exports_minor,
               treasury_cash_minor = EXCLUDED.treasury_cash_minor`,
        [
          worldId,
          cycleNo,
          indicators.moneySupplyMinor,
          indicators.inflationBp,
          indicators.productionUnits,
          indicators.consumptionUnits,
          indicators.unemploymentBp,
          indicators.avgWageMinor,
          indicators.unsatisfiedUnits,
          indicators.importsMinor,
          indicators.exportsMinor,
          indicators.treasuryCashMinor,
        ],
      );
      await this.#recordCycle(
        client,
        worldId,
        'indicators',
        cycleNo,
        _context?.dailyReceipt
          ? { ...indicators, dailyReceipt: _context.dailyReceipt }
          : indicators,
      );
      return {
        cycleNo,
        ...indicators,
        createdAt: new Date().toISOString(),
      };
    });
  }

  async adminOverview(worldId: string): Promise<AdminEconomyOverview> {
    return this.#withRead(async (client) => {
      const supplyRows = await client.query<{ currency: string; supply: string | number }>(
        `SELECT currency, COALESCE(-sum(balance_minor) FILTER (WHERE kind = 'issuance'), 0) AS supply
           FROM economy_account WHERE world_id = $1 GROUP BY currency`,
        [worldId],
      );
      const moneySupply = { CUP: 0, NEM: 0, 'CUP-R': 0 };
      for (const row of supplyRows.rows) {
        if (row.currency === 'CUP' || row.currency === 'NEM' || row.currency === 'CUP-R') {
          moneySupply[row.currency] = asInt(row.supply, 'supply');
        }
      }
      const treasury = await client.query<{ cash: string | number; taxes: string | number }>(
        `SELECT
           COALESCE((SELECT balance_minor FROM economy_account WHERE world_id = $1 AND code = 'TREASURY_MAIN'), 0) AS cash,
           COALESCE((SELECT balance_minor FROM economy_account WHERE world_id = $1 AND code = 'TREASURY_TAXES_INCOME'), 0) AS taxes`,
        [worldId],
      );
      const budget = await client.query<{ spent: string | number }>(
        `SELECT COALESCE(sum(spent_minor), 0) AS spent FROM economy_budget_line
          WHERE world_id = $1 AND period = $2`,
        [worldId, periodOfMs(await this.#worldNowMs(client, worldId))],
      );
      const companies = await client.query<{
        total: string | number;
        active: string | number;
        suspended: string | number;
        bankrupt: string | number;
        liquidated: string | number;
      }>(
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE status = 'active')::int AS active,
                count(*) FILTER (WHERE status = 'suspended')::int AS suspended,
                count(*) FILTER (WHERE status = 'bankrupt')::int AS bankrupt,
                count(*) FILTER (WHERE status = 'liquidated')::int AS liquidated
           FROM economy_company WHERE world_id = $1`,
        [worldId],
      );
      const production = await client.query<{
        orders: string | number;
        completed: string | number;
        units: string | number;
        runs: string | number;
      }>(
        `SELECT
           (SELECT count(*)::int FROM economy_production_order WHERE world_id = $1) AS orders,
           (SELECT count(*)::int FROM economy_production_order WHERE world_id = $1 AND status = 'completed') AS completed,
           (SELECT COALESCE(sum(units), 0) FROM economy_production_run WHERE world_id = $1 AND status = 'completed') AS units,
           (SELECT count(*)::int FROM economy_production_run WHERE world_id = $1) AS runs`,
        [worldId],
      );
      const consumption = await client.query<{
        units: string | number;
        unsatisfied: string | number;
      }>(
        `SELECT COALESCE(sum(purchased_units), 0) AS units,
                COALESCE(sum(unsatisfied_units), 0) AS unsatisfied
           FROM economy_household_consumption WHERE world_id = $1`,
        [worldId],
      );
      const employment = await client.query<{
        jobs: string | number;
        positions: string | number;
        filled: string | number;
        paid: string | number;
      }>(
        `SELECT
           (SELECT count(*)::int FROM economy_job WHERE world_id = $1) AS jobs,
           (SELECT COALESCE(sum(positions), 0) FROM economy_job WHERE world_id = $1) AS positions,
           (SELECT COALESCE(sum(filled), 0) FROM economy_job WHERE world_id = $1) AS filled,
           (SELECT COALESCE(sum(paid_minor), 0) FROM economy_payroll_run WHERE world_id = $1) AS paid`,
        [worldId],
      );
      const logistics = await client.query<{
        pending: string | number;
        delivered: string | number;
        lost: string | number;
        freight: string | number;
      }>(
        `SELECT
           count(*) FILTER (WHERE status = 'in_transit')::int AS pending,
           count(*) FILTER (WHERE status = 'delivered')::int AS delivered,
           count(*) FILTER (WHERE status = 'lost')::int AS lost,
           COALESCE(sum(freight_minor), 0) AS freight
         FROM economy_shipment WHERE world_id = $1`,
        [worldId],
      );
      const inventory = await client.query<{
        lots: string | number;
        units: string | number;
        reserved: string | number;
        warehouses: string | number;
      }>(
        `SELECT
           (SELECT count(*)::int FROM economy_inventory_lot
             WHERE world_id = $1 AND status = 'available') AS lots,
           (SELECT COALESCE(sum(quantity_units), 0) FROM economy_inventory_lot
             WHERE world_id = $1 AND status = 'available') AS units,
           (SELECT COALESCE(sum(reserved_units), 0) FROM economy_inventory_lot
             WHERE world_id = $1 AND status = 'available') AS reserved,
           (SELECT count(*)::int FROM economy_warehouse WHERE world_id = $1) AS warehouses`,
        [worldId],
      );
      const reservations = await client.query<{ active: string | number; units: string | number }>(
        `SELECT count(*)::int AS active, COALESCE(sum(units), 0) AS units
           FROM economy_inventory_reservation
          WHERE world_id = $1 AND status = 'active'`,
        [worldId],
      );
      const foreign = await client.query<{ imports: string | number; exports: string | number }>(
        `SELECT COALESCE(sum(total_minor) FILTER (WHERE direction = 'import'), 0) AS imports,
                COALESCE(sum(total_minor) FILTER (WHERE direction = 'export'), 0) AS exports
           FROM economy_foreign_trade_order WHERE world_id = $1`,
        [worldId],
      );
      const prices = await client.query<{ goods: string | number; inflation: string | number }>(
        `SELECT
           (SELECT count(*)::int FROM economy_price_state WHERE world_id = $1) AS goods,
           COALESCE((SELECT inflation_bp FROM economy_indicator_snapshot
                      WHERE world_id = $1 ORDER BY cycle_no DESC LIMIT 1), 0) AS inflation`,
        [worldId],
      );
      const priceChanges = await client.query<{ avg_change: string | number }>(
        `WITH last AS (
           SELECT good_id, price_minor,
                  row_number() OVER (PARTITION BY good_id ORDER BY cycle_no DESC) AS rn
             FROM economy_price_history WHERE world_id = $1
         ), pairs AS (
           SELECT a.good_id, a.price_minor AS current, b.price_minor AS previous
             FROM last a JOIN last b ON a.good_id = b.good_id AND b.rn = 2
            WHERE a.rn = 1 AND b.price_minor > 0
         )
         SELECT COALESCE(round(avg((current - previous) * 10000.0 / previous)), 0) AS avg_change FROM pairs`,
        [worldId],
      );
      const cycles = await client.query<{
        cycle_kind: string;
        cycle_no: string | number;
        status: string;
        metrics: unknown;
      }>(
        `SELECT cycle_kind, cycle_no, status, metrics FROM economy_cycle_run
          WHERE world_id = $1 ORDER BY finished_at DESC NULLS LAST LIMIT 20`,
        [worldId],
      );
      const ledgerDrift = await client.query<{ count: string | number }>(
        `SELECT count(*)::int AS count FROM economy_ledger_reconciliation
          WHERE world_id = $1 AND drift_minor <> 0`,
        [worldId],
      );
      const lotDrift = await client.query<{ count: string | number }>(
        `SELECT count(*)::int AS count FROM economy_inventory_lot_reconciliation
          WHERE world_id = $1 AND drift_units <> 0`,
        [worldId],
      );
      return {
        moneySupply,
        treasury: {
          cashMinor: asInt(treasury.rows[0]?.cash ?? 0, 'treasury cash'),
          taxIncomeMinor: asInt(treasury.rows[0]?.taxes ?? 0, 'taxes'),
          budgetSpentMinor: asInt(budget.rows[0]?.spent ?? 0, 'budget'),
        },
        companies: {
          total: asInt(companies.rows[0]?.total ?? 0, 'companies'),
          active: asInt(companies.rows[0]?.active ?? 0, 'active'),
          suspended: asInt(companies.rows[0]?.suspended ?? 0, 'suspended'),
          bankrupt: asInt(companies.rows[0]?.bankrupt ?? 0, 'bankrupt'),
          liquidated: asInt(companies.rows[0]?.liquidated ?? 0, 'liquidated'),
        },
        production: {
          orders: asInt(production.rows[0]?.orders ?? 0, 'orders'),
          completedOrders: asInt(production.rows[0]?.completed ?? 0, 'completed'),
          units: asInt(production.rows[0]?.units ?? 0, 'units'),
          runs: asInt(production.rows[0]?.runs ?? 0, 'runs'),
        },
        consumption: {
          units: asInt(consumption.rows[0]?.units ?? 0, 'consumption'),
          unsatisfiedUnits: asInt(consumption.rows[0]?.unsatisfied ?? 0, 'unsatisfied'),
        },
        employment: {
          jobs: asInt(employment.rows[0]?.jobs ?? 0, 'jobs'),
          positions: asInt(employment.rows[0]?.positions ?? 0, 'positions'),
          filled: asInt(employment.rows[0]?.filled ?? 0, 'filled'),
          payrollPaidMinor: asInt(employment.rows[0]?.paid ?? 0, 'paid'),
        },
        logistics: {
          pending: asInt(logistics.rows[0]?.pending ?? 0, 'pending'),
          delivered: asInt(logistics.rows[0]?.delivered ?? 0, 'delivered'),
          lost: asInt(logistics.rows[0]?.lost ?? 0, 'lost'),
          freightMinor: asInt(logistics.rows[0]?.freight ?? 0, 'freight'),
        },
        inventory: {
          lots: asInt(inventory.rows[0]?.lots ?? 0, 'inventory lots'),
          units: asInt(inventory.rows[0]?.units ?? 0, 'inventory units'),
          reservedUnits: asInt(inventory.rows[0]?.reserved ?? 0, 'reserved units'),
          warehouses: asInt(inventory.rows[0]?.warehouses ?? 0, 'warehouses'),
        },
        reservations: {
          active: asInt(reservations.rows[0]?.active ?? 0, 'active reservations'),
          units: asInt(reservations.rows[0]?.units ?? 0, 'reserved reservation units'),
        },
        foreignTrade: {
          importsMinor: asInt(foreign.rows[0]?.imports ?? 0, 'imports'),
          exportsMinor: asInt(foreign.rows[0]?.exports ?? 0, 'exports'),
        },
        prices: {
          goods: asInt(prices.rows[0]?.goods ?? 0, 'goods'),
          avgChangeBp: asInt(priceChanges.rows[0]?.avg_change ?? 0, 'avg change'),
          inflationBp: asInt(prices.rows[0]?.inflation ?? 0, 'inflation'),
        },
        cycles: cycles.rows.map((row) => ({
          cycleKind: row.cycle_kind,
          cycleNo: asInt(row.cycle_no, 'cycle_no'),
          status: row.status,
          metrics: row.metrics,
        })),
        integrity: {
          ledgerDriftAccounts: asInt(ledgerDrift.rows[0]?.count ?? 0, 'ledger drift'),
          lotDriftLots: asInt(lotDrift.rows[0]?.count ?? 0, 'lot drift'),
        },
      };
    });
  }
}
