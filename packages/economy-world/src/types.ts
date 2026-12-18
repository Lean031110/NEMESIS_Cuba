/**
 * Contrato del servicio de economía productiva, compartido por API y worker.
 * No depende de Fastify ni de HTTP.
 */
import type { CompanyStatus } from './company.js';

export interface GoodView {
  readonly goodId: string;
  readonly displayName: string;
  readonly category: string;
  readonly unit: string;
  readonly referencePriceMinor: number;
  readonly economicClass: string;
  readonly status: string;
}

export interface RecipeView {
  readonly recipeId: string;
  readonly displayName: string;
  readonly outputGoodId: string;
  readonly outputUnits: number;
  readonly inputs: readonly { readonly goodId: string; readonly units: number }[];
  readonly wasteBp: number;
  readonly minCapacityUnits: number;
  readonly durationTicks: number;
  readonly status: string;
}

export interface CompanyView {
  readonly companyId: string;
  readonly displayName: string;
  readonly ownership: string;
  readonly status: CompanyStatus;
  readonly sector: string;
  readonly cashMinor: number;
  readonly distressDays: number;
  readonly isAdmin: boolean;
}

export interface FacilityView {
  readonly facilityId: string;
  readonly companyId: string;
  readonly displayName: string;
  readonly facilityKind: string;
  readonly capacityUnits: number;
  readonly status: string;
  readonly maintenanceBp: number;
  readonly rawWarehouseId: string;
  readonly outputWarehouseId: string;
  readonly recipeIds: readonly string[];
}

export interface WarehouseView {
  readonly warehouseId: string;
  readonly companyId: string | null;
  readonly displayName: string;
  readonly warehouseKind: string;
  readonly capacityUnits: number;
  readonly usedUnits: number;
}

export interface InventoryLotView {
  readonly lotId: string;
  readonly warehouseId: string;
  readonly goodId: string;
  readonly displayName: string;
  readonly units: number;
  readonly reservedUnits: number;
  readonly unitCostMinor: number;
  readonly qualityBp: number;
  readonly status: string;
  readonly source: string;
  readonly expiresAtMs: number | null;
}

export interface InventoryReservationView {
  readonly reservationId: string;
  readonly lotId: string;
  readonly warehouseId: string;
  readonly goodId: string;
  readonly ownerKind: string;
  readonly ownerId: string;
  readonly units: number;
  readonly status: string;
  readonly sourceRef: string;
  readonly createdAt: string;
}

export interface ProductionOrderView {
  readonly orderId: string;
  readonly companyId: string;
  readonly facilityId: string;
  readonly recipeId: string;
  readonly plannedUnits: number;
  readonly producedUnits: number;
  readonly status: string;
  readonly costMinor: number;
  readonly lastError: string;
  readonly createdAt: string;
}

export interface ProductionRunView {
  readonly runId: string;
  readonly orderId: string;
  readonly cycleNo: number;
  readonly units: number;
  readonly wasteUnits: number;
  readonly costMinor: number;
  readonly journalId: string | null;
}

export interface JobView {
  readonly jobId: string;
  readonly companyId: string;
  readonly facilityId: string | null;
  readonly profession: string;
  readonly positions: number;
  readonly filled: number;
  readonly wageMinor: number;
  readonly shift: string;
  readonly status: string;
}

export interface EmploymentView {
  readonly employmentId: string;
  readonly jobId: string;
  readonly workerKind: string;
  readonly workerId: string;
  readonly wageMinor: number;
  readonly status: string;
}

export interface PayrollLineView {
  readonly employmentId: string;
  readonly workerKind: string;
  readonly workerId: string;
  readonly grossMinor: number;
  readonly taxMinor: number;
  readonly netMinor: number;
  readonly status: string;
}

export interface PayrollRunView {
  readonly runId: string;
  readonly companyId: string;
  readonly day: string;
  readonly grossMinor: number;
  readonly taxMinor: number;
  readonly netMinor: number;
  readonly paidMinor: number;
  readonly status: string;
  readonly lines: readonly PayrollLineView[];
}

export interface HouseholdView {
  readonly cohortId: string;
  readonly displayName: string;
  readonly territoryCode: string;
  readonly population: number;
  readonly employedBp: number;
  readonly balanceMinor: number;
  readonly needs: readonly { readonly goodId: string; readonly perCapitaMilliUnits: number }[];
}

export interface HouseholdConsumptionView {
  readonly consumptionId: string;
  readonly cohortId: string;
  readonly goodId: string;
  readonly demandUnits: number;
  readonly purchasedUnits: number;
  readonly unsatisfiedUnits: number;
  readonly unitPriceMinor: number;
  readonly totalMinor: number;
  readonly taxMinor: number;
}

export interface SupplierOrderView {
  readonly orderId: string;
  readonly buyerCompanyId: string;
  readonly supplierCompanyId: string;
  readonly goodId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly freightMinor: number;
  readonly totalMinor: number;
  readonly escrowMinor: number;
  readonly status: string;
  readonly createdAt: string;
  readonly supplierDisplayName?: string;
  readonly shipmentStatus?: string;
  readonly arriveTick?: number;
}

export interface SupplierOfferView {
  readonly supplierCompanyId: string;
  readonly supplierDisplayName: string;
  readonly goodId: string;
  readonly goodDisplayName: string;
  readonly availableUnits: number;
  readonly unitPriceMinor: number;
  readonly updatedCycle: number;
}

export interface VacancyView {
  readonly jobId: string;
  readonly companyId: string;
  readonly companyDisplayName: string;
  readonly facilityId: string | null;
  readonly facilityDisplayName: string | null;
  readonly profession: string;
  readonly positions: number;
  readonly filled: number;
  readonly wageMinor: number;
  readonly shift: string;
  readonly status: string;
}

export interface ShipmentView {
  readonly shipmentId: string;
  readonly orderId: string;
  readonly goodId: string;
  readonly units: number;
  readonly originWarehouseId: string;
  readonly destWarehouseId: string;
  readonly distanceKm: number;
  readonly departTick: number;
  readonly arriveTick: number;
  readonly status: string;
  readonly lossBp: number;
  readonly freightMinor: number;
}

export interface ForeignTradeOrderView {
  readonly orderId: string;
  readonly companyId: string;
  readonly direction: 'import' | 'export';
  readonly goodId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly totalMinor: number;
  readonly status: string;
  readonly arriveTick: number;
}

export interface PriceView {
  readonly goodId: string;
  readonly displayName: string;
  readonly priceMinor: number;
  readonly retailPriceMinor: number;
  readonly costBasisMinor: number;
  readonly demandUnits: number;
  readonly supplyUnits: number;
  readonly changeBp: number;
  readonly updatedCycle: number;
}

export interface IndicatorView {
  readonly cycleNo: number;
  readonly moneySupplyMinor: number;
  readonly inflationBp: number;
  readonly productionUnits: number;
  readonly consumptionUnits: number;
  readonly unemploymentBp: number;
  readonly avgWageMinor: number;
  readonly unsatisfiedUnits: number;
  readonly importsMinor: number;
  readonly exportsMinor: number;
  readonly treasuryCashMinor: number;
  readonly createdAt: string;
}

export interface CompanyDashboard {
  readonly company: CompanyView;
  readonly facilities: readonly FacilityView[];
  readonly warehouses: readonly WarehouseView[];
  readonly inventory: readonly InventoryLotView[];
  readonly reservations: readonly InventoryReservationView[];
  readonly productionOrders: readonly ProductionOrderView[];
  readonly jobs: readonly JobView[];
  readonly payroll: readonly PayrollRunView[];
  readonly shipments: readonly ShipmentView[];
  readonly prices: readonly PriceView[];
}

export interface AdminEconomyOverview {
  readonly moneySupply: { readonly CUP: number; readonly NEM: number; readonly 'CUP-R': number };
  readonly treasury: {
    readonly cashMinor: number;
    readonly taxIncomeMinor: number;
    readonly budgetSpentMinor: number;
  };
  readonly companies: {
    readonly total: number;
    readonly active: number;
    readonly suspended: number;
    readonly bankrupt: number;
    readonly liquidated: number;
  };
  readonly production: {
    readonly orders: number;
    readonly completedOrders: number;
    readonly units: number;
    readonly runs: number;
  };
  readonly consumption: { readonly units: number; readonly unsatisfiedUnits: number };
  readonly employment: {
    readonly jobs: number;
    readonly positions: number;
    readonly filled: number;
    readonly payrollPaidMinor: number;
  };
  readonly logistics: {
    readonly pending: number;
    readonly delivered: number;
    readonly lost: number;
    readonly freightMinor: number;
  };
  readonly inventory: {
    readonly lots: number;
    readonly units: number;
    readonly reservedUnits: number;
    readonly warehouses: number;
  };
  readonly reservations: { readonly active: number; readonly units: number };
  readonly foreignTrade: { readonly importsMinor: number; readonly exportsMinor: number };
  readonly prices: {
    readonly goods: number;
    readonly avgChangeBp: number;
    readonly inflationBp: number;
  };
  readonly cycles: readonly {
    readonly cycleKind: string;
    readonly cycleNo: number;
    readonly status: string;
    readonly metrics: unknown;
  }[];
  readonly integrity: { readonly ledgerDriftAccounts: number; readonly lotDriftLots: number };
}

export interface WorldContext {
  /** Identidad inmutable del evento diario que cerró los indicadores. */
  readonly dailyReceipt?: {
    readonly cycle: number;
    readonly scheduledTick: number;
    readonly tick: number;
    readonly day: string;
  };
  readonly nowMs: number;
  readonly tick: number;
}

export interface AcquireCompanyRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly companyId: string;
  readonly idempotencyKey: string;
}

export interface GrantCompanyAdminRequest {
  readonly worldId: string;
  readonly adminActor: string;
  readonly companyId: string;
  readonly characterId: string;
  readonly role: 'owner' | 'manager' | 'accountant';
  readonly idempotencyKey: string;
}

export interface CreateProductionOrderRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly companyId: string;
  readonly facilityId: string;
  readonly recipeId: string;
  readonly plannedUnits: number;
  readonly idempotencyKey: string;
}

export interface ScheduleProductionRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly orderId: string;
  readonly idempotencyKey: string;
}

export interface ReserveInventoryRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly companyId: string;
  readonly goodId: string;
  readonly units: number;
  readonly warehouseId?: string;
  readonly sourceRef?: string;
  readonly idempotencyKey: string;
}

export interface ReleaseInventoryRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly reservationId: string;
  readonly idempotencyKey: string;
}

export interface CreateSupplierOrderRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly buyerCompanyId: string;
  readonly supplierCompanyId: string;
  readonly goodId: string;
  readonly units: number;
  readonly idempotencyKey: string;
}

export interface ReceiveShipmentRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly shipmentId: string;
  readonly accept: boolean;
  readonly idempotencyKey: string;
}

export interface ApplyForJobRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly jobId: string;
  readonly idempotencyKey: string;
}

export interface BuyRetailRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly companyId: string;
  readonly goodId: string;
  readonly units: number;
  readonly idempotencyKey: string;
}

export interface ForeignTradeRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly companyId: string;
  readonly direction: 'import' | 'export';
  readonly goodId: string;
  readonly units: number;
  readonly idempotencyKey: string;
}

export interface PublicProcurementRequest {
  readonly worldId: string;
  readonly adminActor: string;
  readonly companyId: string;
  readonly goodId: string;
  readonly units: number;
  readonly budgetLine: string;
  readonly nowMs?: number;
  readonly idempotencyKey: string;
}

export interface WorldEconomyService {
  bootstrap(worldId: string): Promise<void>;
  listGoods(worldId: string): Promise<readonly GoodView[]>;
  listRecipes(worldId: string): Promise<readonly RecipeView[]>;
  listPrices(worldId: string): Promise<readonly PriceView[]>;
  listVacancies(worldId: string): Promise<readonly VacancyView[]>;
  listCompanies(worldId: string, characterId: string): Promise<readonly CompanyView[]>;
  companyDashboard(
    worldId: string,
    companyId: string,
    characterId: string,
  ): Promise<CompanyDashboard>;
  listShipments(
    worldId: string,
    companyId: string,
    characterId: string,
  ): Promise<readonly ShipmentView[]>;
  listSuppliers(
    worldId: string,
    companyId: string,
    characterId: string,
    goodId?: string,
  ): Promise<readonly SupplierOfferView[]>;
  listSupplierOrders(
    worldId: string,
    companyId: string,
    characterId: string,
  ): Promise<readonly SupplierOrderView[]>;
  listHouseholds(worldId: string): Promise<readonly HouseholdView[]>;
  listIndicators(worldId: string, limit: number): Promise<readonly IndicatorView[]>;
  reserveInventory(request: ReserveInventoryRequest): Promise<InventoryReservationView>;
  releaseInventory(request: ReleaseInventoryRequest): Promise<InventoryReservationView>;
  createProductionOrder(request: CreateProductionOrderRequest): Promise<ProductionOrderView>;
  scheduleProductionOrder(request: ScheduleProductionRequest): Promise<ProductionOrderView>;
  createSupplierOrder(request: CreateSupplierOrderRequest): Promise<SupplierOrderView>;
  receiveShipment(request: ReceiveShipmentRequest): Promise<ShipmentView>;
  applyForJob(request: ApplyForJobRequest): Promise<EmploymentView>;
  buyRetail(request: BuyRetailRequest): Promise<{
    readonly purchaseId: string;
    readonly units: number;
    readonly unitPriceMinor: number;
    readonly totalMinor: number;
    readonly taxMinor: number;
    readonly cupBalanceMinor: number;
    readonly replayed: boolean;
  }>;
  createForeignTradeOrder(
    request: ForeignTradeRequest,
    context?: WorldContext,
  ): Promise<ForeignTradeOrderView>;
  acquireCompany(request: AcquireCompanyRequest): Promise<CompanyView>;
  grantCompanyAdmin(request: GrantCompanyAdminRequest): Promise<{ readonly granted: boolean }>;
  publicProcurement(request: PublicProcurementRequest): Promise<{
    readonly orderId: string;
    readonly totalMinor: number;
    readonly budgetSpentMinor: number;
  }>;
  runProductionCycle(
    worldId: string,
    cycleNo: number,
    context?: WorldContext,
  ): Promise<{ readonly completed: number; readonly waiting: number; readonly units: number }>;
  runPayrollCycle(
    worldId: string,
    day: string,
    context?: WorldContext,
  ): Promise<{
    readonly companies: number;
    readonly paidMinor: number;
    readonly unpaidLines: number;
  }>;
  runHouseholdCycle(
    worldId: string,
    cycleNo: number,
    context?: WorldContext,
  ): Promise<{
    readonly purchasedUnits: number;
    readonly unsatisfiedUnits: number;
    readonly spentMinor: number;
  }>;
  runReplenishmentCycle(
    worldId: string,
    cycleNo: number,
    tick: number,
    context?: WorldContext,
  ): Promise<{ readonly orders: number; readonly units: number }>;
  advanceLogistics(
    worldId: string,
    tick: number,
    context?: WorldContext,
  ): Promise<{ readonly delivered: number; readonly lost: number }>;
  advanceForeignTrade(
    worldId: string,
    tick: number,
    context?: WorldContext,
  ): Promise<{ readonly arrived: number; readonly units: number }>;
  runForeignTradeCycle(
    worldId: string,
    cycleNo: number,
    tick: number,
    context?: WorldContext,
  ): Promise<{ readonly orders: number; readonly units: number; readonly paidMinor: number }>;
  updatePrices(
    worldId: string,
    cycleNo: number,
    context?: WorldContext,
  ): Promise<{ readonly updated: number }>;
  snapshotIndicators(
    worldId: string,
    cycleNo: number,
    context?: WorldContext,
  ): Promise<IndicatorView>;
  adminOverview(worldId: string): Promise<AdminEconomyOverview>;
}
