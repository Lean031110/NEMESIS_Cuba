/**
 * Contrato del servicio económico, compartido por la API y el worker.
 *
 * Ninguna dependencia HTTP: las rutas viven en services/api/src/economy.ts;
 * la implementación autoritativa, en store.ts (PostgreSQL).
 */
export type WalletBalances = {
  readonly CUP: number;
  readonly NEM: number;
  readonly 'CUP-R': number;
};

export interface EconomyWalletView {
  readonly worldId: string;
  readonly characterId: string;
  readonly balances: WalletBalances;
}

export interface CadecaRatePublic {
  readonly rateVersion: number;
  readonly rateMinor: number;
  readonly spreadBp: number;
  readonly minNem: number;
  readonly maxNem: number;
  readonly dailyCapNem: number;
  readonly quoteTtlMs: number;
}

export interface CadecaQuoteView extends CadecaRatePublic {
  readonly quoteId: string;
  readonly nemMinor: number;
  readonly grossCuprMinor: number;
  readonly feeCuprMinor: number;
  readonly netCuprMinor: number;
  readonly expiresAtMs: number;
}

export interface CadecaConversionView {
  readonly conversionId: string;
  readonly nemMinor: number;
  readonly netCuprMinor: number;
  readonly feeCuprMinor: number;
  readonly rateVersion: number;
  readonly balances: WalletBalances;
  readonly replayed: boolean;
}

export interface StateProductView {
  readonly productId: string;
  readonly displayName: string;
  readonly category: string;
  readonly unit: string;
  readonly priceMinor: number;
  readonly stockUnits: number;
  readonly restockUnits: number;
  readonly maxPerBuyer: number;
  readonly active: boolean;
}

export interface StatePurchaseView {
  readonly purchaseId: string;
  readonly productId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
  readonly cupBalanceMinor: number;
  readonly replayed: boolean;
}

export interface RevolicoListingView {
  readonly listingId: string;
  readonly sellerId: string;
  readonly productId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly status: 'active' | 'sold' | 'cancelled';
}

export interface RevolicoSaleView {
  readonly listingId: string;
  readonly units: number;
  readonly grossMinor: number;
  readonly commissionMinor: number;
  readonly cupBalanceMinor: number;
  readonly replayed: boolean;
}

export interface HousingTransferView {
  readonly transferId: string;
  readonly propertyRef: string;
  readonly priceMinor: number;
  readonly taxMinor: number;
  readonly buyerPaidMinor: number;
  readonly sellerReceivedMinor: number;
  readonly replayed: boolean;
}

export interface TransferView {
  readonly journalId: string;
  readonly amountMinor: number;
  readonly balances: WalletBalances;
  readonly replayed: boolean;
}

export interface AdminAdjustmentView {
  readonly adjustmentId: string;
  readonly journalId: string;
  readonly deltaMinor: number;
  readonly currency: string;
  readonly targetBalanceMinor: number;
}

export interface AdminOverview {
  readonly worldId: string;
  readonly moneySupply: { readonly CUP: number; readonly NEM: number; readonly 'CUP-R': number };
  readonly treasury: { readonly cashMinor: number; readonly taxIncomeMinor: number };
  readonly stateMarket: { readonly products: number; readonly stockUnits: number };
  readonly revolico: { readonly activeListings: number };
  readonly cadeca: { readonly activeRateVersion: number; readonly conversionsTotal: number };
  readonly journals: { readonly total: number; readonly driftAccounts: number };
  readonly suspicious: readonly {
    readonly journalId: string;
    readonly operation: string;
    readonly amountMinor: number;
    readonly createdAt: string;
  }[];
}

export interface JournalTraceLine {
  readonly lineNo: number;
  readonly accountCode: string;
  readonly bookCode: string;
  readonly ownerKind: string;
  readonly currency: string;
  readonly amountMinor: number;
}

export interface JournalTrace {
  readonly journalId: string;
  readonly operation: string;
  readonly ruleSet: string;
  readonly actorId: string;
  readonly memo: string;
  readonly createdAt: string;
  readonly lines: readonly JournalTraceLine[];
}

export interface TransferRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly toCharacterId: string;
  readonly amountMinor: number;
  readonly idempotencyKey: string;
}

export interface CadecaConvertRequest {
  readonly quoteId?: string;
  readonly worldId: string;
  readonly characterId: string;
  readonly nem: number;
  readonly idempotencyKey: string;
}

export interface StateBuyRequest {
  readonly worldId: string;
  readonly characterId: string;
  readonly productId: string;
  readonly units: number;
  readonly idempotencyKey: string;
}

export interface RevolicoListRequest {
  readonly worldId: string;
  readonly sellerId: string;
  readonly productId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly idempotencyKey: string;
}

export interface RevolicoBuyRequest {
  readonly worldId: string;
  readonly buyerId: string;
  readonly listingId: string;
  readonly units: number;
  readonly idempotencyKey: string;
}

export interface RevolicoCancelRequest {
  readonly worldId: string;
  readonly sellerId: string;
  readonly listingId: string;
  readonly idempotencyKey: string;
}

export interface HousingRequest {
  readonly worldId: string;
  readonly buyerId: string;
  readonly sellerId: string;
  readonly propertyRef: string;
  readonly priceMinor: number;
  readonly idempotencyKey: string;
}

export interface AdminAdjustmentRequest {
  readonly worldId: string;
  readonly adminActor: string;
  readonly targetCharacterId: string;
  readonly currency: 'CUP' | 'NEM' | 'CUP-R';
  readonly deltaMinor: number;
  readonly reason: string;
  readonly category: string;
  readonly idempotencyKey: string;
}

export interface EconomyService {
  getWallet(worldId: string, characterId: string): Promise<EconomyWalletView>;
  bootstrap(worldId: string): Promise<void>;
  transfer(request: TransferRequest): Promise<TransferView>;
  getCadecaRate(worldId: string): Promise<CadecaRatePublic>;
  quoteCadeca(worldId: string, nem: number, nowMs: number): Promise<CadecaQuoteView>;
  convertCadeca(request: CadecaConvertRequest, nowMs: number): Promise<CadecaConversionView>;
  listStateProducts(worldId: string): Promise<readonly StateProductView[]>;
  buyStateProduct(request: StateBuyRequest): Promise<StatePurchaseView>;
  listRevolico(worldId: string, productId?: string): Promise<readonly RevolicoListingView[]>;
  createRevolicoListing(request: RevolicoListRequest): Promise<RevolicoListingView>;
  buyRevolicoListing(request: RevolicoBuyRequest): Promise<RevolicoSaleView>;
  cancelRevolicoListing(request: RevolicoCancelRequest): Promise<RevolicoListingView>;
  housingTransfer(request: HousingRequest): Promise<HousingTransferView>;
  adminAdjust(request: AdminAdjustmentRequest): Promise<AdminAdjustmentView>;
  adminOverview(worldId: string): Promise<AdminOverview>;
  journalTrace(worldId: string, journalId: string): Promise<JournalTrace>;
}
