import type { EatResult } from './types';
import { ApiError, apiRequest, newIdempotencyKey } from './client';
import type {
  EconomyCompanyDashboard,
  EconomyCompanyView,
  EconomyEmploymentView,
  EconomyPriceView,
  EconomyProductionOrderView,
  EconomyReservationView,
  EconomyRetailPurchaseView,
  EconomyShipmentView,
  EconomySupplierOfferView,
  EconomySupplierOrderView,
  EconomyVacancyView,
} from './economyWorldTypes';
import type {
  CadecaConversionView,
  CadecaQuoteView,
  CadecaRatePublic,
  ChatConversationView,
  ChatMessagePage,
  ChatMessageView,
  ClockView,
  EconomyWalletView,
  FriendRequestView,
  InventoryItem,
  LifeSnapshot,
  MissionClaimView,
  MissionProgressView,
  NeighborhoodView,
  NpcView,
  PlayerSearchResult,
  PlayerStateView,
  ProfileView,
  PublicProfileView,
  RelationshipView,
  RevolicoListingView,
  RevolicoSaleView,
  SocialSummary,
  StateProductView,
  StatePurchaseView,
  WorldEventView,
} from './types';

function world(worldId: string, path: string): string {
  return `/worlds/${encodeURIComponent(worldId)}${path}`;
}

export interface PhoneApiOptions {
  readonly worldId: string;
  readonly characterId: string;
  /** Se invoca una sola vez si cualquier llamada devuelve 401. */
  readonly onUnauthorized?: () => void;
}

export class PhoneApi {
  readonly worldId: string;
  readonly characterId: string;
  readonly #onUnauthorized?: () => void;
  #unauthorizedNotified = false;

  constructor(options: PhoneApiOptions) {
    this.worldId = options.worldId;
    this.characterId = options.characterId;
    this.#onUnauthorized = options.onUnauthorized;
  }

  #call<T>(path: string, init: RequestInit = {}, idempotencyKey?: string): Promise<T> {
    return apiRequest<T>(path, init, idempotencyKey).catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 401 && !this.#unauthorizedNotified) {
        this.#unauthorizedNotified = true;
        this.#onUnauthorized?.();
      }
      throw error;
    });
  }

  clock(): Promise<ClockView> {
    return this.#call(world(this.worldId, '/world-clock'));
  }

  life(): Promise<LifeSnapshot> {
    return this.#call(world(this.worldId, '/players/me/life'));
  }

  rest(): Promise<LifeSnapshot> {
    return this.#call(world(this.worldId, '/players/me/rest'), { method: 'POST' });
  }

  position(): Promise<PlayerStateView> {
    return this.#call(world(this.worldId, '/players/me/position'));
  }

  eat(productId: string, units = 1, idempotencyKey = newIdempotencyKey()): Promise<EatResult> {
    return this.#call(
      world(this.worldId, '/players/me/eat'),
      { method: 'POST', body: JSON.stringify({ productId, units }) },
      idempotencyKey,
    );
  }
  inventory(): Promise<{ items: InventoryItem[] }> {
    return this.#call(world(this.worldId, '/players/me/inventory'));
  }

  neighborhood(): Promise<NeighborhoodView> {
    return this.#call(world(this.worldId, '/neighborhood'));
  }

  npcs(): Promise<{ worldId: string; items: NpcView[] }> {
    return this.#call(world(this.worldId, '/npcs'));
  }

  wallet(): Promise<EconomyWalletView> {
    return this.#call(world(this.worldId, '/economy/me'));
  }

  products(): Promise<StateProductView[]> {
    return this.#call(world(this.worldId, '/economy/state-market/products'));
  }

  buyProduct(productId: string, units: number): Promise<StatePurchaseView> {
    return this.#call(
      world(this.worldId, '/economy/state-market/purchases'),
      { method: 'POST', body: JSON.stringify({ productId, units }) },
      newIdempotencyKey(),
    );
  }

  cadecaRate(): Promise<CadecaRatePublic> {
    return this.#call(world(this.worldId, '/economy/cadeca/rate'));
  }

  cadecaQuote(nem: number): Promise<CadecaQuoteView> {
    return this.#call(world(this.worldId, '/economy/cadeca/quotes'), {
      method: 'POST',
      body: JSON.stringify({ nem }),
    });
  }

  convertCadeca(nem: number): Promise<CadecaConversionView> {
    return this.#call(
      world(this.worldId, '/economy/cadeca/conversions'),
      { method: 'POST', body: JSON.stringify({ nem }) },
      newIdempotencyKey(),
    );
  }

  economyCompanies(): Promise<EconomyCompanyView[]> {
    return this.#call(world(this.worldId, '/economy-world/companies'));
  }

  economyPrices(): Promise<EconomyPriceView[]> {
    return this.#call(world(this.worldId, '/economy-world/prices'));
  }

  economyVacancies(): Promise<EconomyVacancyView[]> {
    return this.#call(world(this.worldId, '/economy-world/vacancies'));
  }

  economySuppliers(companyId: string, goodId?: string): Promise<EconomySupplierOfferView[]> {
    const suffix = goodId === undefined ? '' : `?goodId=${encodeURIComponent(goodId)}`;
    return this.#call(
      world(
        this.worldId,
        `/economy-world/companies/${encodeURIComponent(companyId)}/suppliers${suffix}`,
      ),
    );
  }

  economySupplierOrders(companyId: string): Promise<EconomySupplierOrderView[]> {
    return this.#call(
      world(
        this.worldId,
        `/economy-world/companies/${encodeURIComponent(companyId)}/supplier-orders`,
      ),
    );
  }

  economyCreateSupplierOrder(
    buyerCompanyId: string,
    supplierCompanyId: string,
    goodId: string,
    units: number,
  ): Promise<EconomySupplierOrderView> {
    return this.#call(
      world(
        this.worldId,
        `/economy-world/companies/${encodeURIComponent(buyerCompanyId)}/supplier-orders`,
      ),
      {
        method: 'POST',
        body: JSON.stringify({ supplierCompanyId, goodId, units }),
      },
      newIdempotencyKey(),
    );
  }

  economyCompanyDashboard(companyId: string): Promise<EconomyCompanyDashboard> {
    return this.#call(
      world(this.worldId, `/economy-world/companies/${encodeURIComponent(companyId)}/dashboard`),
    );
  }

  economyReserveInventory(
    companyId: string,
    goodId: string,
    units: number,
    warehouseId?: string,
  ): Promise<EconomyReservationView> {
    return this.#call(
      world(this.worldId, `/economy-world/companies/${encodeURIComponent(companyId)}/reservations`),
      {
        method: 'POST',
        body: JSON.stringify({
          goodId,
          units,
          ...(warehouseId === undefined ? {} : { warehouseId }),
        }),
      },
      newIdempotencyKey(),
    );
  }

  economyReleaseReservation(reservationId: string): Promise<EconomyReservationView> {
    return this.#call(
      world(
        this.worldId,
        `/economy-world/reservations/${encodeURIComponent(reservationId)}/release`,
      ),
      { method: 'POST' },
      newIdempotencyKey(),
    );
  }

  economyCreateProductionOrder(
    companyId: string,
    facilityId: string,
    recipeId: string,
    plannedUnits: number,
  ): Promise<EconomyProductionOrderView> {
    return this.#call(
      world(
        this.worldId,
        `/economy-world/companies/${encodeURIComponent(companyId)}/production-orders`,
      ),
      { method: 'POST', body: JSON.stringify({ facilityId, recipeId, plannedUnits }) },
      newIdempotencyKey(),
    );
  }

  economyScheduleProductionOrder(orderId: string): Promise<EconomyProductionOrderView> {
    return this.#call(
      world(
        this.worldId,
        `/economy-world/production-orders/${encodeURIComponent(orderId)}/schedule`,
      ),
      { method: 'POST' },
      newIdempotencyKey(),
    );
  }

  economyBuyRetail(
    companyId: string,
    goodId: string,
    units: number,
  ): Promise<EconomyRetailPurchaseView> {
    return this.#call(
      world(
        this.worldId,
        `/economy-world/companies/${encodeURIComponent(companyId)}/retail-purchases`,
      ),
      { method: 'POST', body: JSON.stringify({ goodId, units }) },
      newIdempotencyKey(),
    );
  }

  economyReceiveShipment(shipmentId: string, accept: boolean): Promise<EconomyShipmentView> {
    return this.#call(
      world(this.worldId, `/economy-world/shipments/${encodeURIComponent(shipmentId)}/receive`),
      { method: 'POST', body: JSON.stringify({ accept }) },
      newIdempotencyKey(),
    );
  }

  economyApplyForJob(jobId: string): Promise<EconomyEmploymentView> {
    return this.#call(
      world(this.worldId, `/economy-world/jobs/${encodeURIComponent(jobId)}/applications`),
      { method: 'POST' },
      newIdempotencyKey(),
    );
  }

  revolicoListings(): Promise<RevolicoListingView[]> {
    return this.#call(world(this.worldId, '/economy/revolico/listings'));
  }

  buyRevolico(listingId: string, units: number): Promise<RevolicoSaleView> {
    return this.#call(
      world(this.worldId, `/economy/revolico/listings/${encodeURIComponent(listingId)}/purchases`),
      { method: 'POST', body: JSON.stringify({ units }) },
      newIdempotencyKey(),
    );
  }

  createRevolico(
    productId: string,
    units: number,
    unitPriceMinor: number,
  ): Promise<RevolicoListingView> {
    return this.#call(
      world(this.worldId, '/economy/revolico/listings'),
      { method: 'POST', body: JSON.stringify({ productId, units, unitPriceMinor }) },
      newIdempotencyKey(),
    );
  }

  missions(): Promise<{ items: MissionProgressView[] }> {
    return this.#call(world(this.worldId, '/players/me/missions'));
  }

  claimMission(missionId: string): Promise<MissionClaimView> {
    return this.#call(
      world(this.worldId, `/players/me/missions/${encodeURIComponent(missionId)}/claim`),
      {
        method: 'POST',
      },
    );
  }

  events(limit = 20): Promise<{ items: WorldEventView[] }> {
    return this.#call(world(this.worldId, `/events?limit=${limit}`));
  }

  profile(): Promise<ProfileView> {
    return this.#call(world(this.worldId, '/players/me/profile'));
  }

  updateProfile(input: Record<string, unknown>): Promise<ProfileView> {
    return this.#call(world(this.worldId, '/players/me/profile'), {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  publicProfile(targetId: string): Promise<PublicProfileView> {
    return this.#call(world(this.worldId, `/players/${encodeURIComponent(targetId)}/profile`));
  }

  friends(): Promise<{ items: RelationshipView[] }> {
    return this.#call(world(this.worldId, '/players/me/friends'));
  }

  searchPlayers(query: string): Promise<{ items: PlayerSearchResult[] }> {
    return this.#call(
      world(this.worldId, `/players/search?q=${encodeURIComponent(query)}&limit=20`),
    );
  }

  friendRequests(direction: 'incoming' | 'outgoing'): Promise<{ items: FriendRequestView[] }> {
    return this.#call(world(this.worldId, `/players/me/friend-requests?direction=${direction}`));
  }

  sendFriendRequest(targetId: string, message?: string): Promise<FriendRequestView> {
    return this.#call(world(this.worldId, '/players/me/friend-requests'), {
      method: 'POST',
      body: JSON.stringify({ targetId, ...(message === undefined ? {} : { message }) }),
    });
  }

  respondFriendRequest(requestId: string, action: 'accept' | 'reject'): Promise<FriendRequestView> {
    return this.#call(
      world(this.worldId, `/players/me/friend-requests/${encodeURIComponent(requestId)}/${action}`),
      { method: 'POST' },
    );
  }

  cancelFriendRequest(requestId: string): Promise<FriendRequestView> {
    return this.#call(
      world(this.worldId, `/players/me/friend-requests/${encodeURIComponent(requestId)}/cancel`),
      { method: 'POST' },
    );
  }

  visit(targetId: string): Promise<{ visited: boolean; visitsReceived: number }> {
    return this.#call(world(this.worldId, `/players/${encodeURIComponent(targetId)}/visit`), {
      method: 'POST',
    });
  }

  setRelationship(targetId: string, kind: 'friend' | 'neighbor' | 'blocked'): Promise<unknown> {
    return this.#call(
      world(this.worldId, `/players/me/relationships/${encodeURIComponent(targetId)}`),
      {
        method: 'PUT',
        body: JSON.stringify({ kind }),
      },
    );
  }

  removeRelationship(
    targetId: string,
    kind: 'friend' | 'neighbor' | 'blocked',
  ): Promise<{ removed: boolean }> {
    return this.#call(
      world(
        this.worldId,
        `/players/me/relationships/${encodeURIComponent(targetId)}?kind=${encodeURIComponent(kind)}`,
      ),
      { method: 'DELETE' },
    );
  }

  socialSummary(): Promise<SocialSummary> {
    return this.#call(world(this.worldId, '/players/me/social-summary'));
  }

  conversations(): Promise<{ items: ChatConversationView[] }> {
    return this.#call(world(this.worldId, '/chat/conversations'));
  }

  openPrivateChat(targetId: string): Promise<ChatConversationView> {
    return this.#call(world(this.worldId, '/chat/private'), {
      method: 'POST',
      body: JSON.stringify({ targetId }),
    });
  }

  messages(
    conversationId: string,
    options: { afterSeq?: number; beforeSeq?: number; limit?: number } = {},
  ): Promise<ChatMessagePage> {
    const params = new URLSearchParams();
    if (options.afterSeq !== undefined) params.set('afterSeq', String(options.afterSeq));
    if (options.beforeSeq !== undefined) params.set('beforeSeq', String(options.beforeSeq));
    params.set('limit', String(options.limit ?? 50));
    return this.#call(
      world(
        this.worldId,
        `/chat/conversations/${encodeURIComponent(conversationId)}/messages?${params.toString()}`,
      ),
    );
  }

  sendMessage(
    conversationId: string,
    body: string,
    idempotencyKey = newIdempotencyKey(),
  ): Promise<ChatMessageView> {
    return this.#call(
      world(this.worldId, `/chat/conversations/${encodeURIComponent(conversationId)}/messages`),
      { method: 'POST', body: JSON.stringify({ body }) },
      idempotencyKey,
    );
  }

  markRead(conversationId: string, seq: number): Promise<ChatConversationView> {
    return this.#call(
      world(this.worldId, `/chat/conversations/${encodeURIComponent(conversationId)}/read`),
      { method: 'POST', body: JSON.stringify({ seq }) },
    );
  }
}
