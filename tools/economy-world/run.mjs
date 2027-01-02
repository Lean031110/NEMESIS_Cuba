/**
 * Laboratorio de la economía nacional viva.
 *
 * Usa PostgreSQL real y los mismos servicios que la API y el worker. No hay
 * una economía paralela: las pruebas ejercitan `EconomyWorldStore` sobre el
 * ledger existente y comprueban conciliación contable y de inventario.
 */
import path from 'node:path';
import { createSuite, assert } from '../runtime-hardening-pg17/lib/harness.mjs';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createJob,
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
  WORLD_EPOCH_MS,
} from '../../packages/runtime/dist/index.js';
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import {
  EconomyWorldStore,
  planProduction,
  nextPrice,
  planHouseholdConsumption,
  planShipment,
  computeIndicators,
  WORLD_RULE_SET_V0,
} from '../../packages/economy-world/dist/index.js';
import {
  createEconomyCycleHandlers,
  createEconomyOutboxPublisher,
} from '../../services/worker/dist/economy.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = Date.now().toString(36);
const WORLD = 'world-lab';
const TICK_MS = 60_000;
const DAY = 1_440;

const tickMs = (tick) => WORLD_EPOCH_MS + tick * TICK_MS;
const dayOf = (tick) => new Date(tickMs(tick)).toISOString().slice(0, 10);

async function runDaily(world, cycle, tick) {
  const context = { nowMs: tickMs(tick), tick };
  await world.advanceForeignTrade(WORLD, tick, context);
  await world.advanceLogistics(WORLD, tick, context);
  const foreign = await world.runForeignTradeCycle(WORLD, cycle, tick, context);
  const production = await world.runProductionCycle(WORLD, cycle, context);
  const replenishment = await world.runReplenishmentCycle(WORLD, cycle, tick, context);
  const payroll = await world.runPayrollCycle(WORLD, dayOf(tick), context);
  const households = await world.runHouseholdCycle(WORLD, cycle, context);
  const prices = await world.updatePrices(WORLD, cycle, context);
  const indicators = await world.snapshotIndicators(WORLD, cycle, context);
  return { foreign, production, replenishment, payroll, households, prices, indicators };
}

async function drift(pool) {
  const ledger = await pool.query(
    `SELECT count(*)::int AS n FROM economy_ledger_reconciliation
      WHERE world_id = $1 AND drift_minor <> 0`,
    [WORLD],
  );
  const lots = await pool.query(
    `SELECT count(*)::int AS n FROM economy_inventory_lot_reconciliation
      WHERE world_id = $1 AND drift_units <> 0`,
    [WORLD],
  );
  return { ledger: ledger.rows[0].n, lots: lots.rows[0].n };
}

async function main() {
  const suite = createSuite('economía nacional viva');
  const files = loadMigrations(MIGRATIONS_DIR);
  const server = await startPostgres({ database: `ew_admin_${RUN_ID}` });
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  const admin = createPgPool({
    connectionString: `postgres://${auth}@${server.host}:${server.port}/postgres`,
    maxConnections: 1,
  });
  const database = `ew_${RUN_ID}`;
  await admin.query(`CREATE DATABASE ${database}`);
  const pool = createPgPool({
    connectionString: `postgres://${auth}@${server.host}:${server.port}/${database}`,
    maxConnections: 12,
  });

  try {
    const client = await pool.connect();
    await runMigrations(sqlClientFrom(client), files);
    client.release();

    const ledger = new EconomyStore({ pool });
    const world = new EconomyWorldStore({ pool, ledger });

    await suite.test('bootstrap es idempotente y conciliado', async () => {
      await ledger.bootstrap(WORLD);
      await world.bootstrap(WORLD);
      await world.bootstrap(WORLD);
      const goods = await world.listGoods(WORLD);
      const recipes = await world.listRecipes(WORLD);
      const companies = await world.listCompanies(WORLD, 'ana');
      assert.ok(goods.length >= 30, 'catálogo insuficiente');
      assert.ok(recipes.length >= 20, 'recetas insuficientes');
      assert.equal(companies.length, 13);
      assert.ok(companies.some((company) => company.companyId === 'servicios_barrio'));
      assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
    });

    await suite.test('dominio: producción exige insumos, capacidad y caja', async () => {
      const recipe = {
        recipeId: 'r',
        displayName: 'r',
        outputGoodId: 'pan',
        outputUnits: 10,
        inputs: [{ goodId: 'harina_trigo', units: 2, lossBp: 0 }],
        byproducts: [],
        laborMinutes: 10,
        energyMilliKwh: 1_000,
        operatingCostMinor: 10,
        wasteBp: 0,
        minCapacityUnits: 10,
        durationTicks: 1,
      };
      const facility = {
        status: 'operational',
        capacityUnits: 20,
        maintenanceBp: 0,
        energyEfficiencyBp: 10_000,
      };
      const ok = planProduction({
        recipe,
        facility,
        plannedUnits: 20,
        stock: new Map([['harina_trigo', { goodId: 'harina_trigo', units: 4, unitCostMinor: 10 }]]),
        cashMinor: 1_000,
        energyPriceMinor: 1,
      });
      assert.equal(ok.feasible, true);
      assert.equal(ok.batches, 2);
      const missing = planProduction({
        recipe,
        facility,
        plannedUnits: 20,
        stock: new Map(),
        cashMinor: 1_000,
        energyPriceMinor: 1,
      });
      assert.equal(missing.feasible, false);
      assert.ok(missing.blockers.includes('missing_inputs'));
    });

    await suite.test('dominio: precios suavizados y acotados', async () => {
      const decision = nextPrice({
        currentPriceMinor: 1_000,
        costBasisMinor: 800,
        demandUnits: 100,
        supplyUnits: 10,
        referencePriceMinor: 1_000,
        policy: WORLD_RULE_SET_V0.prices,
      });
      assert.ok(decision.priceMinor >= 1_000);
      assert.ok(decision.priceMinor <= 1_400);
      const costShock = nextPrice({
        currentPriceMinor: 1_000,
        costBasisMinor: 2_000,
        demandUnits: 0,
        supplyUnits: 0,
        referencePriceMinor: 1_000,
        policy: WORLD_RULE_SET_V0.prices,
      });
      assert.equal(costShock.priceMinor, 1_080);
      assert.equal(costShock.changeBp, 800);
      assert.ok(Math.abs(costShock.changeBp) <= WORLD_RULE_SET_V0.prices.maxStepBp);
    });

    await suite.test('dominio: hogares priorizan necesidades y respetan presupuesto', async () => {
      const plan = planHouseholdConsumption({
        cohortId: 'c',
        population: 100,
        balanceMinor: 1_000,
        needs: [
          { goodId: 'pan', perCapitaMilliUnits: 500, priority: 1 },
          { goodId: 'cafe', perCapitaMilliUnits: 100, priority: 2 },
        ],
        prices: new Map([
          ['pan', { goodId: 'pan', priceMinor: 10, availableUnits: 100 }],
          ['cafe', { goodId: 'cafe', priceMinor: 100, availableUnits: 100 }],
        ]),
        consumptionShareBp: 10_000,
      });
      assert.equal(plan.purchases[0].goodId, 'pan');
      assert.ok(plan.spentMinor <= 1_000);
    });

    await suite.test('dominio: logística calcula tránsito y coste', async () => {
      const plan = planShipment({
        distanceKm: 120,
        units: 10,
        transportClass: 'general',
        departTick: 10,
        policy: WORLD_RULE_SET_V0.logistics,
      });
      assert.ok(plan.arriveTick > 10);
      assert.ok(plan.freightMinor > 0);
    });

    await suite.test('dominio: indicadores agregados', async () => {
      const indicators = computeIndicators({
        moneySupplyMinor: 1_000_000,
        prices: [{ goodId: 'pan', priceMinor: 110, previousPriceMinor: 100, weight: 1 }],
        productionUnits: 50,
        consumptionUnits: 40,
        employedWorkers: 60,
        laborForce: 100,
        wages: [1_000, 2_000],
        unsatisfiedUnits: 3,
        importsMinor: 10,
        exportsMinor: 5,
        treasuryCashMinor: 500,
      });
      assert.equal(indicators.inflationBp, 1_000);
      assert.equal(indicators.unemploymentBp, 4_000);
      assert.equal(indicators.avgWageMinor, 1_500);
    });

    await suite.test('cinco ciclos producen, consumen y concilian', async () => {
      const results = [];
      for (let cycle = 1; cycle <= 5; cycle += 1) {
        results.push(await runDaily(world, cycle, cycle * DAY));
      }
      assert.ok(results.some((r) => r.production.completed > 0));
      assert.ok(results.some((r) => r.households.purchasedUnits > 0));
      assert.ok(results.every((r) => r.payroll.paidMinor > 0));
      assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
      const indicators = await world.listIndicators(WORLD, 5);
      assert.equal(indicators.length, 5);
      assert.ok(indicators[0].moneySupplyMinor > 0);
      const prices = await world.listPrices(WORLD);
      assert.ok(prices.length > 0);
      for (const price of prices) {
        assert.ok(
          Math.abs(price.changeBp) <= WORLD_RULE_SET_V0.prices.maxStepBp,
          `${price.goodId} superó maxStepBp en un ciclo`,
        );
      }
    });

    await suite.test('un ciclo de precios atrasado no retrocede el estado', async () => {
      const before = await pool.query(
        `SELECT good_id, price_minor, updated_cycle
           FROM economy_price_state WHERE world_id = $1 ORDER BY good_id`,
        [WORLD],
      );
      await pool.query(
        `DELETE FROM economy_cycle_run
          WHERE world_id = $1 AND cycle_kind = 'pricing' AND cycle_no = 4`,
        [WORLD],
      );
      await pool.query(`DELETE FROM economy_price_history WHERE world_id = $1 AND cycle_no = 4`, [
        WORLD,
      ]);
      const retry = await world.updatePrices(WORLD, 4, {
        nowMs: tickMs(4 * DAY),
        tick: 4 * DAY,
      });
      assert.equal(retry.updated, 0, 'un ciclo anterior no debe actualizar el precio vigente');
      const after = await pool.query(
        `SELECT good_id, price_minor, updated_cycle
           FROM economy_price_state WHERE world_id = $1 ORDER BY good_id`,
        [WORLD],
      );
      assert.deepEqual(after.rows, before.rows);
      const history = await pool.query(
        `SELECT count(*)::int AS n FROM economy_price_history
          WHERE world_id = $1 AND cycle_no = 4`,
        [WORLD],
      );
      assert.equal(history.rows[0].n, 0, 'un ciclo rechazado no inventa historia de precios');
      await pool.query(
        `DELETE FROM economy_indicator_snapshot WHERE world_id = $1 AND cycle_no = 4`,
        [WORLD],
      );
      const snapshot = await world.snapshotIndicators(WORLD, 4, {
        nowMs: tickMs(4 * DAY),
        tick: 4 * DAY,
      });
      assert.equal(snapshot.inflationBp, 0, 'los indicadores no atribuyen precios posteriores');
    });

    await suite.test('producción atrasada no procesa órdenes de ciclos futuros', async () => {
      const orderId = '00000000-0000-4000-8000-000000000099';
      await pool.query(
        `INSERT INTO economy_production_order
           (world_id, order_id, company_id, facility_id, recipe_id, planned_units,
            status, created_cycle, idempotency_key)
         VALUES ($1,$2,'muebles_coop','carpinteria_coop','carpinteria',1,
                 'scheduled',10,'lab-future-order')`,
        [WORLD, orderId],
      );
      await pool.query(
        `DELETE FROM economy_cycle_run
          WHERE world_id = $1 AND cycle_kind = 'production' AND cycle_no = 4`,
        [WORLD],
      );
      await world.runProductionCycle(WORLD, 4, { nowMs: tickMs(4 * DAY), tick: 4 * DAY });
      const row = await pool.query(
        `SELECT status, produced_units FROM economy_production_order
          WHERE world_id = $1 AND order_id = $2`,
        [WORLD, orderId],
      );
      assert.equal(row.rows[0].status, 'scheduled');
      assert.equal(Number(row.rows[0].produced_units), 0);
      const auto = await pool.query(
        `SELECT 1 FROM economy_production_order
          WHERE world_id = $1 AND facility_id = 'carpinteria_coop'
            AND idempotency_key = 'auto-production:world-lab:carpinteria_coop:4'`,
        [WORLD],
      );
      assert.equal(auto.rowCount, 1, 'la orden futura no bloquea la producción automática');
      await pool.query(
        `DELETE FROM economy_production_order WHERE world_id = $1 AND order_id = $2`,
        [WORLD, orderId],
      );
    });

    await suite.test('repetir un ciclo no duplica producción', async () => {
      const before = await pool.query(
        `SELECT count(*)::int AS n, COALESCE(sum(units),0)::int AS units
           FROM economy_production_run WHERE world_id = $1`,
        [WORLD],
      );
      await world.runProductionCycle(WORLD, 5, {
        nowMs: tickMs(5 * DAY),
        tick: 5 * DAY,
      });
      const after = await pool.query(
        `SELECT count(*)::int AS n, COALESCE(sum(units),0)::int AS units
           FROM economy_production_run WHERE world_id = $1`,
        [WORLD],
      );
      assert.deepEqual(after.rows[0], before.rows[0]);
    });

    await suite.test('la nómina es única por empresa y día', async () => {
      const day = dayOf(5 * DAY);
      const before = await pool.query(
        `SELECT COALESCE(sum(paid_minor),0)::int AS paid FROM economy_payroll_run
          WHERE world_id = $1 AND day = $2`,
        [WORLD, day],
      );
      await world.runPayrollCycle(WORLD, day, { nowMs: tickMs(5 * DAY), tick: 5 * DAY });
      const after = await pool.query(
        `SELECT COALESCE(sum(paid_minor),0)::int AS paid FROM economy_payroll_run
          WHERE world_id = $1 AND day = $2`,
        [WORLD, day],
      );
      assert.equal(after.rows[0].paid, before.rows[0].paid);
    });

    await suite.test('el jugador adquiere una cooperativa y gestiona producción', async () => {
      await ledger.adminAdjust({
        worldId: WORLD,
        adminActor: 'lab-admin',
        targetCharacterId: 'ana',
        currency: 'CUP',
        deltaMinor: 1_000_000,
        reason: 'fondo de pruebas',
        category: 'test',
        idempotencyKey: 'lab-fund-1',
      });
      const acquired = await world.acquireCompany({
        worldId: WORLD,
        companyId: 'muebles_coop',
        characterId: 'ana',
        idempotencyKey: 'lab-acquire-1',
      });
      assert.equal(acquired.isAdmin, true);
      const dashboard = await world.companyDashboard(WORLD, 'muebles_coop', 'ana');
      assert.ok(dashboard.facilities.length > 0);
      const order = await world.createProductionOrder({
        worldId: WORLD,
        companyId: 'muebles_coop',
        characterId: 'ana',
        facilityId: 'carpinteria_coop',
        recipeId: 'carpinteria',
        plannedUnits: 20,
        idempotencyKey: 'lab-production-1',
      });
      assert.equal(order.status, 'scheduled');
      const created = await pool.query(
        `SELECT created_cycle FROM economy_production_order
          WHERE world_id = $1 AND order_id = $2`,
        [WORLD, order.orderId],
      );
      assert.ok(Number(created.rows[0].created_cycle) >= 1, 'la orden manual lleva su ciclo');
      const replay = await world.createProductionOrder({
        worldId: WORLD,
        companyId: 'muebles_coop',
        characterId: 'ana',
        facilityId: 'carpinteria_coop',
        recipeId: 'carpinteria',
        plannedUnits: 20,
        idempotencyKey: 'lab-production-1',
      });
      assert.equal(replay.orderId, order.orderId);
      await assert.rejects(
        () =>
          world.scheduleProductionOrder({
            worldId: WORLD,
            characterId: 'ana',
            orderId: order.orderId,
            idempotencyKey: 'lab-production-schedule-redundant',
          }),
        /no se puede programar|policy/i,
      );
    });

    await suite.test('vacantes: un jugador sin empresa consulta y solicita empleo', async () => {
      const companies = await world.listCompanies(WORLD, 'beto');
      assert.ok(companies.every((company) => company.isAdmin === false));
      await pool.query(
        `INSERT INTO economy_job
           (world_id, job_id, company_id, facility_id, profession, positions, filled,
            wage_minor, shift, status)
         VALUES ($1,'lab-vacancy','muebles_coop','carpinteria_coop','Ayudante de taller',1,0,
                 1000,'day','open')`,
        [WORLD],
      );
      const vacancies = await world.listVacancies(WORLD);
      const found = vacancies.find((vacancy) => vacancy.jobId === 'lab-vacancy');
      assert.ok(found !== undefined, 'la vacante debe ser visible sin administrar la empresa');
      assert.ok(found.companyDisplayName.length > 0);
      const employment = await world.applyForJob({
        worldId: WORLD,
        characterId: 'beto',
        jobId: 'lab-vacancy',
        idempotencyKey: 'lab-job-beto',
      });
      assert.equal(employment.status, 'active');
      const after = await world.listVacancies(WORLD);
      assert.ok(!after.some((vacancy) => vacancy.jobId === 'lab-vacancy'));
      await pool.query(
        `DELETE FROM economy_employment WHERE world_id = $1 AND employment_id = $2`,
        [WORLD, employment.employmentId],
      );
      await pool.query(`DELETE FROM economy_job WHERE world_id = $1 AND job_id = 'lab-vacancy'`, [
        WORLD,
      ]);
      assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
    });

    await suite.test('solicitudes concurrentes: un personaje no acumula empleos', async () => {
      await pool.query(
        `INSERT INTO economy_job
           (world_id, job_id, company_id, facility_id, profession, positions, filled,
            wage_minor, shift, status)
         VALUES ($1,'lab-race-a','muebles_coop','carpinteria_coop','Ayudante A',1,0,
                 1000,'day','open'),
                ($1,'lab-race-b','muebles_coop','carpinteria_coop','Ayudante B',1,0,
                 1000,'day','open')`,
        [WORLD],
      );
      const results = await Promise.allSettled([
        world.applyForJob({
          worldId: WORLD,
          characterId: 'race-beto',
          jobId: 'lab-race-a',
          idempotencyKey: 'lab-race-a',
        }),
        world.applyForJob({
          worldId: WORLD,
          characterId: 'race-beto',
          jobId: 'lab-race-b',
          idempotencyKey: 'lab-race-b',
        }),
      ]);
      assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
      assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
      const active = await pool.query(
        `SELECT count(*)::int AS n FROM economy_employment
          WHERE world_id = $1 AND worker_kind = 'character'
            AND worker_id = 'race-beto' AND status = 'active'`,
        [WORLD],
      );
      assert.equal(active.rows[0].n, 1);
      await pool.query(
        `DELETE FROM economy_employment
          WHERE world_id = $1 AND worker_kind = 'character' AND worker_id = 'race-beto'`,
        [WORLD],
      );
      await pool.query(
        `DELETE FROM economy_job
          WHERE world_id = $1 AND job_id IN ('lab-race-a', 'lab-race-b')`,
        [WORLD],
      );
      assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
    });

    await suite.test('reservas: bloquean existencias y se liberan sin deriva', async () => {
      const dashboard = await world.companyDashboard(WORLD, 'muebles_coop', 'ana');
      const lot = dashboard.inventory.find((entry) => entry.units - entry.reservedUnits >= 2);
      assert.ok(lot !== undefined, 'debe haber un lote con al menos 2 unidades');
      const reservation = await world.reserveInventory({
        worldId: WORLD,
        companyId: 'muebles_coop',
        characterId: 'ana',
        goodId: lot.goodId,
        units: 2,
        warehouseId: lot.warehouseId,
        idempotencyKey: 'lab-reserve-1',
      });
      assert.equal(reservation.status, 'active');
      assert.equal(reservation.units, 2);
      const reserved = await world.companyDashboard(WORLD, 'muebles_coop', 'ana');
      const sameLot = reserved.inventory.find((entry) => entry.lotId === lot.lotId);
      assert.ok(sameLot !== undefined);
      assert.equal(sameLot.reservedUnits, lot.reservedUnits + 2);
      const reservedOverview = await world.adminOverview(WORLD);
      assert.equal(reservedOverview.reservations.active, 1);
      assert.ok(reservedOverview.inventory.reservedUnits >= 2);
      await assert.rejects(
        () =>
          world.reserveInventory({
            worldId: WORLD,
            companyId: 'muebles_coop',
            characterId: 'ana',
            goodId: lot.goodId,
            units: lot.units - lot.reservedUnits + 1,
            warehouseId: lot.warehouseId,
            idempotencyKey: 'lab-reserve-2',
          }),
        /existencias/i,
      );
      const released = await world.releaseInventory({
        worldId: WORLD,
        characterId: 'ana',
        reservationId: reservation.reservationId,
        idempotencyKey: 'lab-release-1',
      });
      assert.equal(released.status, 'released');
      const after = await world.companyDashboard(WORLD, 'muebles_coop', 'ana');
      const releasedLot = after.inventory.find((entry) => entry.lotId === lot.lotId);
      assert.equal(releasedLot.reservedUnits, lot.reservedUnits);
      const releasedOverview = await world.adminOverview(WORLD);
      assert.equal(releasedOverview.reservations.active, 0);
      assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
    });

    await suite.test(
      'reservas: dos solicitudes concurrentes con la misma clave crean una sola',
      async () => {
        const dashboard = await world.companyDashboard(WORLD, 'muebles_coop', 'ana');
        const lot = dashboard.inventory.find((entry) => entry.units - entry.reservedUnits >= 2);
        assert.ok(lot !== undefined, 'debe haber un lote con al menos 2 unidades');
        const request = {
          worldId: WORLD,
          companyId: 'muebles_coop',
          characterId: 'ana',
          goodId: lot.goodId,
          units: 2,
          warehouseId: lot.warehouseId,
          idempotencyKey: 'lab-reserve-concurrent',
        };
        const [first, second] = await Promise.all([
          world.reserveInventory(request),
          world.reserveInventory(request),
        ]);
        assert.equal(first.reservationId, second.reservationId);
        const after = await world.companyDashboard(WORLD, 'muebles_coop', 'ana');
        const sameLot = after.inventory.find((entry) => entry.lotId === lot.lotId);
        assert.ok(sameLot !== undefined);
        assert.equal(sameLot.reservedUnits, lot.reservedUnits + 2);
        const overview = await world.adminOverview(WORLD);
        assert.equal(overview.reservations.active, 1);
        await world.releaseInventory({
          worldId: WORLD,
          characterId: 'ana',
          reservationId: first.reservationId,
          idempotencyKey: 'lab-release-concurrent',
        });
        assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
      },
    );

    await suite.test('el jugador compra en el comercio y solicita empleo', async () => {
      const beforeHire = await world.snapshotIndicators(WORLD, 100, {
        nowMs: tickMs(100 * DAY),
        tick: 100 * DAY,
      });
      const purchase = await world.buyRetail({
        worldId: WORLD,
        characterId: 'ana',
        companyId: 'comercio_nacional',
        goodId: 'pan',
        units: 1,
        idempotencyKey: 'lab-retail-1',
      });
      assert.ok(purchase.totalMinor > 0);
      assert.ok(purchase.cupBalanceMinor >= 0);
      const employment = await world.applyForJob({
        worldId: WORLD,
        characterId: 'ana',
        jobId: 'job-comercio-dependiente',
        idempotencyKey: 'lab-job-1',
      });
      assert.equal(employment.status, 'active');
      const afterHire = await world.snapshotIndicators(WORLD, 101, {
        nowMs: tickMs(101 * DAY),
        tick: 101 * DAY,
      });
      assert.equal(afterHire.unemploymentBp, beforeHire.unemploymentBp);
      assert.equal(afterHire.avgWageMinor, beforeHire.avgWageMinor);
    });

    await suite.test('idempotencia: misma clave con cuerpo distinto es conflicto', async () => {
      await assert.rejects(
        () =>
          world.buyRetail({
            worldId: WORLD,
            characterId: 'ana',
            companyId: 'comercio_nacional',
            goodId: 'pan',
            units: 2,
            idempotencyKey: 'lab-retail-1',
          }),
        /idempotencia/i,
      );
    });

    await suite.test('compras públicas usan presupuesto y ledger', async () => {
      const result = await world.publicProcurement({
        worldId: WORLD,
        companyId: 'energia_nacional',
        goodId: 'electricidad',
        units: 2,
        budgetLine: 'compras',
        adminActor: 'lab-admin',
        nowMs: tickMs(5 * DAY),
        idempotencyKey: 'lab-procurement-1',
      });
      assert.ok(result.totalMinor > 0);
      assert.ok(result.budgetSpentMinor >= result.totalMinor);
    });

    await suite.test('comercio exterior simulado paga y entrega', async () => {
      await world.grantCompanyAdmin({
        worldId: WORLD,
        companyId: 'importadora_nacional',
        characterId: 'ana',
        role: 'manager',
        adminActor: 'lab-admin',
        idempotencyKey: 'lab-grant-1',
      });
      const order = await world.createForeignTradeOrder(
        {
          worldId: WORLD,
          characterId: 'ana',
          companyId: 'importadora_nacional',
          direction: 'import',
          goodId: 'combustible',
          units: 10,
          idempotencyKey: 'lab-foreign-1',
        },
        { nowMs: tickMs(6 * DAY), tick: 6 * DAY },
      );
      assert.equal(order.status, 'in_transit');
      const arrived = await world.advanceForeignTrade(WORLD, 6 * DAY + 10, {
        nowMs: tickMs(6 * DAY + 10),
        tick: 6 * DAY + 10,
      });
      assert.ok(arrived.arrived >= 1);
    });

    await suite.test('crisis y recuperación: instalación averiada', async () => {
      await pool.query(
        `UPDATE economy_facility SET status = 'broken'
          WHERE world_id = $1 AND facility_id = 'panaderia'`,
        [WORLD],
      );
      const crisis = await runDaily(world, 6, 6 * DAY);
      assert.ok(crisis.production.waiting >= 1);
      await pool.query(
        `UPDATE economy_facility SET status = 'operational'
          WHERE world_id = $1 AND facility_id = 'panaderia'`,
        [WORLD],
      );
      const recovery = await runDaily(world, 7, 7 * DAY);
      assert.ok(recovery.production.completed >= 1);
      assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
    });

    await suite.test('reinicio: una instancia nueva continúa sin duplicar', async () => {
      const restarted = new EconomyWorldStore({ pool, ledger });
      const cycle = await restarted.runProductionCycle(WORLD, 8, {
        nowMs: tickMs(8 * DAY),
        tick: 8 * DAY,
      });
      assert.ok(cycle.completed >= 0);
      assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
    });

    await suite.test('concurrencia: dos nóminas simultáneas no duplican pagos', async () => {
      const day = dayOf(8 * DAY);
      await world.runPayrollCycle(WORLD, day, { nowMs: tickMs(8 * DAY), tick: 8 * DAY });
      const before = await pool.query(
        `SELECT COALESCE(sum(paid_minor),0)::int AS paid FROM economy_payroll_run
          WHERE world_id = $1 AND day = $2`,
        [WORLD, day],
      );
      await Promise.all([
        world.runPayrollCycle(WORLD, day, { nowMs: tickMs(8 * DAY), tick: 8 * DAY }),
        world.runPayrollCycle(WORLD, day, { nowMs: tickMs(8 * DAY), tick: 8 * DAY }),
      ]);
      const after = await pool.query(
        `SELECT COALESCE(sum(paid_minor),0)::int AS paid FROM economy_payroll_run
          WHERE world_id = $1 AND day = $2`,
        [WORLD, day],
      );
      assert.equal(after.rows[0].paid, before.rows[0].paid);
    });

    await suite.test(
      'concurrencia real: dos nóminas parten de un día sin liquidar y solo una paga',
      async () => {
        const day = dayOf(50 * DAY);
        const before = await pool.query(
          `SELECT count(*)::int AS n FROM economy_payroll_run WHERE world_id = $1 AND day = $2`,
          [WORLD, day],
        );
        assert.equal(before.rows[0].n, 0, 'el día debe estar sin liquidar antes de la prueba');
        const [first, second] = await Promise.all([
          world.runPayrollCycle(WORLD, day, { nowMs: tickMs(50 * DAY), tick: 50 * DAY }),
          world.runPayrollCycle(WORLD, day, { nowMs: tickMs(50 * DAY), tick: 50 * DAY }),
        ]);
        assert.ok(
          first.companies + second.companies > 0,
          'una de las ejecuciones debe crear la nómina',
        );
        const runs = await pool.query(
          `SELECT company_id, paid_minor, journal_id
             FROM economy_payroll_run WHERE world_id = $1 AND day = $2`,
          [WORLD, day],
        );
        const duplicates = await pool.query(
          `SELECT company_id FROM economy_payroll_run
            WHERE world_id = $1 AND day = $2
            GROUP BY company_id HAVING count(*) > 1`,
          [WORLD, day],
        );
        assert.equal(duplicates.rowCount, 0, 'no puede haber dos nóminas por empresa y día');
        const paid = await pool.query(
          `SELECT COALESCE(sum(paid_minor),0)::int AS paid
             FROM economy_payroll_run WHERE world_id = $1 AND day = $2`,
          [WORLD, day],
        );
        const lines = await pool.query(
          `SELECT COALESCE(sum(l.net_minor),0)::int AS net
             FROM economy_payroll_line l
             JOIN economy_payroll_run r
               ON r.world_id = l.world_id AND r.run_id = l.run_id
            WHERE r.world_id = $1 AND r.day = $2 AND l.status = 'paid'`,
          [WORLD, day],
        );
        assert.equal(lines.rows[0].net, paid.rows[0].paid);
        const journals = await pool.query(
          `SELECT count(*)::int AS n FROM economy_journal
            WHERE world_id = $1 AND idempotency_key LIKE $2`,
          [WORLD, `payroll:${WORLD}:%:${day}`],
        );
        const runJournals = await pool.query(
          `SELECT count(DISTINCT journal_id)::int AS n FROM economy_payroll_run
            WHERE world_id = $1 AND day = $2 AND journal_id IS NOT NULL`,
          [WORLD, day],
        );
        assert.equal(journals.rows[0].n, runJournals.rows[0].n);
        const retry = await world.runPayrollCycle(WORLD, day, {
          nowMs: tickMs(50 * DAY),
          tick: 50 * DAY,
        });
        assert.equal(retry.companies, 0, 'un reintento posterior no debe volver a liquidar');
        const after = await pool.query(
          `SELECT count(*)::int AS n, COALESCE(sum(paid_minor),0)::int AS paid
             FROM economy_payroll_run WHERE world_id = $1 AND day = $2`,
          [WORLD, day],
        );
        assert.equal(after.rows[0].n, runs.rowCount);
        assert.equal(after.rows[0].paid, paid.rows[0].paid);
        assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
      },
    );

    await suite.test('benchmark: ciclos diarios en PostgreSQL real', async () => {
      const started = Date.now();
      for (let cycle = 9; cycle <= 12; cycle += 1) {
        await runDaily(world, cycle, cycle * DAY);
      }
      const elapsed = Date.now() - started;
      const overview = await world.adminOverview(WORLD);
      const statuses = await pool.query(
        `SELECT company_id, status FROM economy_company WHERE world_id = $1 ORDER BY company_id`,
        [WORLD],
      );
      console.log(
        '      empresas:',
        statuses.rows.map((row) => `${row.company_id}:${row.status}`).join(', '),
      );
      console.log(
        `      benchmark: 4 ciclos en ${elapsed} ms; empresas=${overview.companies.active}; ` +
          `producción=${overview.production.units}; consumo=${overview.consumption.units}; ` +
          `envíos=${overview.logistics.delivered}; deriva=${overview.integrity.ledgerDriftAccounts}/${overview.integrity.lotDriftLots}`,
      );
      assert.ok(elapsed < 60_000, 'los ciclos diarios deben ser rápidos');
      assert.equal(overview.integrity.ledgerDriftAccounts, 0);
      assert.equal(overview.integrity.lotDriftLots, 0);
    });

    await suite.test('reloj persistido: API y worker comparten tick_ms no estándar', async () => {
      await pool.query(
        `INSERT INTO runtime_world
           (id, version, tick, epoch_ms, tick_ms, seed, state_hash, state)
         VALUES ($1, 1, 1000, $2, 120000, 'lab', $3, '{}'::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           tick = EXCLUDED.tick, epoch_ms = EXCLUDED.epoch_ms, tick_ms = EXCLUDED.tick_ms`,
        [WORLD, WORLD_EPOCH_MS, '0'.repeat(64)],
      );
      const order = await world.createForeignTradeOrder({
        worldId: WORLD,
        characterId: 'ana',
        companyId: 'importadora_nacional',
        direction: 'import',
        goodId: 'combustible',
        units: 1,
        idempotencyKey: 'lab-foreign-tick-1',
      });
      assert.equal(order.arriveTick, 1000 + 6);
      await pool.query(`DELETE FROM runtime_world WHERE id = $1`, [WORLD]);
    });

    await suite.test('proveedores: consulta, pedido y recepción con reloj persistido', async () => {
      await pool.query(
        `INSERT INTO runtime_world
           (id, version, tick, epoch_ms, tick_ms, seed, state_hash, state)
         VALUES ($1, 1, 1000, $2, 120000, 'lab', $3, '{}'::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           tick = EXCLUDED.tick, epoch_ms = EXCLUDED.epoch_ms, tick_ms = EXCLUDED.tick_ms`,
        [WORLD, WORLD_EPOCH_MS, '0'.repeat(64)],
      );
      const offers = await world.listSuppliers(WORLD, 'muebles_coop', 'ana');
      const offer = offers.find((entry) => entry.availableUnits >= 1);
      assert.ok(offer !== undefined, 'debe existir un proveedor con existencias');
      const order = await world.createSupplierOrder({
        worldId: WORLD,
        characterId: 'ana',
        buyerCompanyId: 'muebles_coop',
        supplierCompanyId: offer.supplierCompanyId,
        goodId: offer.goodId,
        units: 1,
        idempotencyKey: 'lab-supplier-1',
      });
      assert.equal(order.status, 'shipped');
      const orders = await world.listSupplierOrders(WORLD, 'muebles_coop', 'ana');
      assert.ok(orders.some((entry) => entry.orderId === order.orderId));
      const dashboard = await world.companyDashboard(WORLD, 'muebles_coop', 'ana');
      const shipment = dashboard.shipments.find((entry) => entry.orderId === order.orderId);
      assert.ok(shipment !== undefined);
      await pool.query(`UPDATE runtime_world SET tick = $2 WHERE id = $1`, [
        WORLD,
        shipment.arriveTick,
      ]);
      const received = await world.receiveShipment({
        worldId: WORLD,
        characterId: 'ana',
        shipmentId: shipment.shipmentId,
        accept: true,
        idempotencyKey: 'lab-supplier-receive-1',
      });
      assert.equal(received.status, 'delivered');
      await pool.query(`DELETE FROM runtime_world WHERE id = $1`, [WORLD]);
      assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
    });

    await suite.test('ciclo atrasado: conserva su día y no duplica la nómina', async () => {
      const job = createJob({
        id: 'lab-late-daily-100',
        subsystem: 'economy',
        handler: 'economy.world.daily',
        runAtTick: 100 * DAY,
        payload: { cycle: 100 },
        dedupeKey: 'lab.late.daily:100',
        maxAttempts: 1,
      });
      const published = [];
      const ctx = {
        clock: { epochMs: WORLD_EPOCH_MS, tickMs: TICK_MS, tick: 200 * DAY },
        rng: () => ({ nextUint32: () => 0 }),
        emit: () => undefined,
        publish: (message) => {
          published.push(message);
          return message;
        },
      };
      createEconomyCycleHandlers()['economy.world.daily'](job, ctx);
      assert.equal(published.length, 1);
      assert.equal(published[0].payload.cycle, 100);
      assert.equal(published[0].payload.scheduledTick, 100 * DAY);
      assert.equal(published[0].payload.tick, 200 * DAY);
      assert.equal(published[0].payload.day, dayOf(100 * DAY));
      const lines = [];
      const publish = createEconomyOutboxPublisher({
        store: ledger,
        world,
        worldId: WORLD,
        tickMs: TICK_MS,
        worldEpochMs: WORLD_EPOCH_MS,
        write: (line) => lines.push(line),
      });
      const message = {
        id: 'lab-late-daily-100',
        topic: 'economy.world.daily',
        payload: published[0].payload,
        createdAtMs: 0,
        dedupeKey: job.dedupeKey,
        attempts: 1,
      };
      await publish(message, new AbortController().signal);
      const originalDay = dayOf(100 * DAY);
      const wrongDay = dayOf(200 * DAY);
      const originalRuns = await pool.query(
        `SELECT count(*)::int AS n FROM economy_payroll_run WHERE world_id = $1 AND day = $2`,
        [WORLD, originalDay],
      );
      const wrongRuns = await pool.query(
        `SELECT count(*)::int AS n FROM economy_payroll_run WHERE world_id = $1 AND day = $2`,
        [WORLD, wrongDay],
      );
      assert.ok(originalRuns.rows[0].n > 0, 'el ciclo atrasado debe liquidar su día original');
      assert.equal(wrongRuns.rows[0].n, 0, 'no debe liquidar el día actual del worker');
      const journalsBefore = await pool.query(
        `SELECT count(*)::int AS n FROM economy_journal WHERE world_id = $1`,
        [WORLD],
      );
      await publish(message, new AbortController().signal);
      const originalRunsAfter = await pool.query(
        `SELECT count(*)::int AS n FROM economy_payroll_run WHERE world_id = $1 AND day = $2`,
        [WORLD, originalDay],
      );
      const journalsAfter = await pool.query(
        `SELECT count(*)::int AS n FROM economy_journal WHERE world_id = $1`,
        [WORLD],
      );
      assert.equal(originalRunsAfter.rows[0].n, originalRuns.rows[0].n);
      assert.equal(journalsAfter.rows[0].n, journalsBefore.rows[0].n);
      assert.deepEqual(await drift(pool), { ledger: 0, lots: 0 });
    });

    const failed = suite.results.filter((result) => result.status === 'fail');
    console.log(
      `\n${suite.name}: ${suite.results.length - failed.length}/${suite.results.length} pruebas`,
    );
    if (failed.length > 0) process.exitCode = 1;
  } finally {
    await pool.end().catch(() => undefined);
    await admin.query(`DROP DATABASE IF EXISTS ${database}`).catch(() => undefined);
    await admin.end().catch(() => undefined);
    await server.stop?.();
  }
}

await main();
