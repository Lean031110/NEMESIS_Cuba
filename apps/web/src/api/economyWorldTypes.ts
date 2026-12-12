export interface EconomyCompanyView {
  readonly companyId: string;
  readonly displayName: string;
  readonly ownership: string;
  readonly status: string;
  readonly sector: string;
  readonly cashMinor: number;
  readonly distressDays: number;
  readonly isAdmin: boolean;
}

export interface EconomyFacilityView {
  readonly facilityId: string;
  readonly companyId: string;
  readonly displayName: string;
  readonly facilityKind: string;
  readonly capacityUnits: number;
  readonly status: string;
  readonly rawWarehouseId: string;
  readonly outputWarehouseId: string;
  readonly recipeIds: readonly string[];
}

export interface EconomyProductionOrderView {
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

export interface EconomyShipmentView {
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

export interface EconomyJobView {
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

export interface EconomyCompanyDashboard {
  readonly company: EconomyCompanyView;
  readonly facilities: readonly EconomyFacilityView[];
  readonly productionOrders: readonly EconomyProductionOrderView[];
  readonly jobs: readonly EconomyJobView[];
  readonly shipments: readonly EconomyShipmentView[];
}

export interface EconomyRetailPurchaseView {
  readonly purchaseId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly totalMinor: number;
  readonly taxMinor: number;
  readonly cupBalanceMinor: number;
  readonly replayed: boolean;
}

export interface EconomyEmploymentView {
  readonly employmentId: string;
  readonly jobId: string;
  readonly workerKind: string;
  readonly workerId: string;
  readonly wageMinor: number;
  readonly status: string;
}
