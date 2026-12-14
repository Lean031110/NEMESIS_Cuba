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

export interface EconomyInventoryLotView {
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

export interface EconomyReservationView {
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

export interface EconomyCompanyDashboard {
  readonly company: EconomyCompanyView;
  readonly facilities: readonly EconomyFacilityView[];
  readonly inventory: readonly EconomyInventoryLotView[];
  readonly reservations: readonly EconomyReservationView[];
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

export interface EconomyVacancyView {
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

export interface EconomyPriceView {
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

export interface EconomySupplierOfferView {
  readonly supplierCompanyId: string;
  readonly supplierDisplayName: string;
  readonly goodId: string;
  readonly goodDisplayName: string;
  readonly availableUnits: number;
  readonly unitPriceMinor: number;
  readonly updatedCycle: number;
}

export interface EconomySupplierOrderView {
  readonly orderId: string;
  readonly buyerCompanyId: string;
  readonly supplierCompanyId: string;
  readonly supplierDisplayName?: string;
  readonly goodId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly freightMinor: number;
  readonly totalMinor: number;
  readonly escrowMinor: number;
  readonly status: string;
  readonly createdAt: string;
  readonly shipmentStatus?: string;
  readonly arriveTick?: number;
}

export interface EconomyEmploymentView {
  readonly employmentId: string;
  readonly jobId: string;
  readonly workerKind: string;
  readonly workerId: string;
  readonly wageMinor: number;
  readonly status: string;
}
