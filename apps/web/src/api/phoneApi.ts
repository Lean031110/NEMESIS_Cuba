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
  EatResult,
  EconomyWalletView,
  FriendRequestView,
  PlayerInstitutionInvitationView,
  InstitutionKind,
  PlayerInstitutionMemberView,
  PlayerInstitutionRespondResult,
  PlayerInstitutionView,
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
  readonly sessionSignal?: () => AbortSignal | undefined;
  readonly pendingMutations?: Map<string, string> | undefined;
  readonly worldId: string;
  readonly characterId: string;
  /** Un 401 avisa una vez por sesión; false aplaza el aviso hasta otra respuesta. */
  readonly onUnauthorized?: () => void | false;
}

export class PhoneApi {
  readonly worldId: string;
  readonly characterId: string;
  readonly #onUnauthorized?: () => void | false;
  #unauthorizedNotified: AbortSignal | null | undefined;
  readonly #sessionSignal?: () => AbortSignal | undefined;

  constructor(options: PhoneApiOptions) {
    this.#pendingMutations = options.pendingMutations ?? new Map();
    this.worldId = options.worldId;
    this.characterId = options.characterId;
    this.#onUnauthorized = options.onUnauthorized;
    this.#sessionSignal = options.sessionSignal;
  }

  #call<T>(path: string, init: RequestInit = {}, idempotencyKey?: string): Promise<T> {
    const session = this.#sessionSignal?.();
    if (session?.aborted) return Promise.reject(new ApiError(0, 'cancelled'));
    const signal =
      session && init.signal && session !== init.signal
        ? AbortSignal.any([session, init.signal])
        : (session ?? init.signal);
    return apiRequest<T>(path, { ...init, signal }, idempotencyKey).catch((error: unknown) => {
      if (
        error instanceof ApiError &&
        error.status === 401 &&
        !session?.aborted &&
        session === this.#sessionSignal?.() &&
        this.#unauthorizedNotified !== (session ?? null)
      ) {
        if (this.#onUnauthorized?.() !== false) this.#unauthorizedNotified = session ?? null;
      }
      throw error;
    });
  }

  readonly #pendingMutations: Map<string, string>;
  async #retryableMutation<T>(path: string, init: RequestInit, explicitKey?: string): Promise<T> {
    const signature = JSON.stringify([
      this.worldId,
      this.characterId,
      init.method,
      path,
      init.body ?? null,
    ]);
    if (explicitKey) return this.#call(path, init, explicitKey);
    const key = this.#pendingMutations.get(signature) ?? newIdempotencyKey();
    this.#pendingMutations.set(signature, key);
    const clearOwnedKey = (): void => {
      if (this.#pendingMutations.get(signature) === key) this.#pendingMutations.delete(signature);
    };
    try {
      const result = await this.#call<T>(path, init, key);
      clearOwnedKey();
      return result;
    } catch (error) {
      if (error instanceof ApiError && [409, 422].includes(error.status)) clearOwnedKey();
      throw error;
    }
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

  position(signal?: AbortSignal): Promise<PlayerStateView> {
    return this.#call(world(this.worldId, '/players/me/position'), signal ? { signal } : {});
  }

  inventory(): Promise<{ items: InventoryItem[] }> {
    return this.#call(world(this.worldId, '/players/me/inventory'));
  }

  eat(productId: string, units = 1, idempotencyKey = newIdempotencyKey()): Promise<EatResult> {
    return this.#call(
      world(this.worldId, '/players/me/eat'),
      { method: 'POST', body: JSON.stringify({ productId, units }) },
      idempotencyKey,
    );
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
    return this.#retryableMutation(world(this.worldId, '/economy/state-market/purchases'), {
      method: 'POST',
      body: JSON.stringify({ productId, units }),
    });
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

  get #cadecaSlot(): string {
    return JSON.stringify(['cadeca-pending', this.worldId, this.characterId]);
  }
  get pendingCadeca(): number | null {
    const value = this.#pendingMutations.get(this.#cadecaSlot);
    return value === undefined ? null : (JSON.parse(value) as { nem: number }).nem;
  }
  async convertCadeca(nem: number, quoteId?: string): Promise<CadecaConversionView> {
    const slot = this.#cadecaSlot;
    const prior = this.#pendingMutations.get(slot);
    if (prior && this.pendingCadeca !== nem) throw new ApiError(409, 'conversion_pending');
    const operation = prior ?? JSON.stringify({ nem, key: newIdempotencyKey(), quoteId });
    const { key, ...body } = JSON.parse(operation) as {
      key: string;
      nem: number;
      quoteId?: string;
    };
    this.#pendingMutations.set(slot, operation);
    const clear = () => {
      if (this.#pendingMutations.get(slot) === operation) this.#pendingMutations.delete(slot);
    };
    try {
      const result = await this.#call<CadecaConversionView>(
        world(this.worldId, '/economy/cadeca/conversions'),
        { method: 'POST', body: JSON.stringify(body) },
        key,
      );
      clear();
      return result;
    } catch (e) {
      if (e instanceof ApiError && [409, 422].includes(e.status)) clear();
      throw e;
    }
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
    return this.#retryableMutation(
      world(this.worldId, `/economy-world/companies/${encodeURIComponent(companyId)}/reservations`),
      {
        method: 'POST',
        body: JSON.stringify({
          goodId,
          units,
          ...(warehouseId === undefined ? {} : { warehouseId }),
        }),
      },
    );
  }

  economyReleaseReservation(reservationId: string): Promise<EconomyReservationView> {
    return this.#retryableMutation(
      world(
        this.worldId,
        `/economy-world/reservations/${encodeURIComponent(reservationId)}/release`,
      ),
      { method: 'POST' },
    );
  }

  economyCreateProductionOrder(
    companyId: string,
    facilityId: string,
    recipeId: string,
    plannedUnits: number,
  ): Promise<EconomyProductionOrderView> {
    return this.#retryableMutation(
      world(
        this.worldId,
        `/economy-world/companies/${encodeURIComponent(companyId)}/production-orders`,
      ),
      { method: 'POST', body: JSON.stringify({ facilityId, recipeId, plannedUnits }) },
    );
  }

  economyScheduleProductionOrder(orderId: string): Promise<EconomyProductionOrderView> {
    return this.#retryableMutation(
      world(
        this.worldId,
        `/economy-world/production-orders/${encodeURIComponent(orderId)}/schedule`,
      ),
      { method: 'POST' },
    );
  }

  economyBuyRetail(
    companyId: string,
    goodId: string,
    units: number,
  ): Promise<EconomyRetailPurchaseView> {
    return this.#retryableMutation(
      world(
        this.worldId,
        `/economy-world/companies/${encodeURIComponent(companyId)}/retail-purchases`,
      ),
      { method: 'POST', body: JSON.stringify({ goodId, units }) },
    );
  }

  economyReceiveShipment(shipmentId: string, accept: boolean): Promise<EconomyShipmentView> {
    return this.#retryableMutation(
      world(this.worldId, `/economy-world/shipments/${encodeURIComponent(shipmentId)}/receive`),
      { method: 'POST', body: JSON.stringify({ accept }) },
    );
  }

  economyApplyForJob(jobId: string): Promise<EconomyEmploymentView> {
    return this.#retryableMutation(
      world(this.worldId, `/economy-world/jobs/${encodeURIComponent(jobId)}/applications`),
      { method: 'POST' },
    );
  }

  revolicoListings(): Promise<RevolicoListingView[]> {
    return this.#call(world(this.worldId, '/economy/revolico/listings'));
  }

  buyRevolico(listingId: string, units: number): Promise<RevolicoSaleView> {
    return this.#retryableMutation(
      world(this.worldId, `/economy/revolico/listings/${encodeURIComponent(listingId)}/purchases`),
      { method: 'POST', body: JSON.stringify({ units }) },
    );
  }

  createRevolico(
    productId: string,
    units: number,
    unitPriceMinor: number,
  ): Promise<RevolicoListingView> {
    return this.#retryableMutation(world(this.worldId, '/economy/revolico/listings'), {
      method: 'POST',
      body: JSON.stringify({ productId, units, unitPriceMinor }),
    });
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

  institutions(
    options: {
      kind?: InstitutionKind;
      query?: string;
      limit?: number;
      offset?: number;
    } = {},
  ): Promise<{ items: PlayerInstitutionView[]; total: number }> {
    const params = new URLSearchParams();
    if (options.kind !== undefined) params.set('kind', options.kind);
    if (options.query !== undefined && options.query.trim() !== '') params.set('q', options.query);
    if (options.limit !== undefined) params.set('limit', String(options.limit));
    if (options.offset !== undefined) params.set('offset', String(options.offset));
    const suffix = params.toString();
    return this.#call(
      world(this.worldId, `/player-institutions${suffix === '' ? '' : `?${suffix}`}`),
    );
  }

  myInstitutions(): Promise<{ items: PlayerInstitutionView[] }> {
    return this.#call(world(this.worldId, '/player-institutions/me'));
  }

  institution(institutionId: string): Promise<PlayerInstitutionView> {
    return this.#call(
      world(this.worldId, `/player-institutions/${encodeURIComponent(institutionId)}`),
    );
  }

  createInstitution(
    input: { kind: InstitutionKind; name: string; description?: string | null },
    idempotencyKey?: string,
  ): Promise<PlayerInstitutionView> {
    return this.#retryableMutation(
      world(this.worldId, '/player-institutions'),
      { method: 'POST', body: JSON.stringify({ ...input, name: input.name?.normalize('NFC') }) },
      idempotencyKey,
    );
  }

  updateInstitution(
    institutionId: string,
    input: { name?: string; description?: string | null },
    idempotencyKey?: string,
  ): Promise<PlayerInstitutionView> {
    return this.#retryableMutation(
      world(this.worldId, `/player-institutions/${encodeURIComponent(institutionId)}`),
      {
        method: 'PATCH',
        body: JSON.stringify({ ...input, name: input.name?.normalize('NFC') }),
      },
      idempotencyKey,
    );
  }

  institutionMembers(institutionId: string): Promise<{ items: PlayerInstitutionMemberView[] }> {
    return this.#call(
      world(this.worldId, `/player-institutions/${encodeURIComponent(institutionId)}/members`),
    );
  }

  inviteToInstitution(
    institutionId: string,
    inviteeCharacterId: string,
    roleKey: string,
    idempotencyKey?: string,
  ): Promise<PlayerInstitutionInvitationView> {
    return this.#retryableMutation(
      world(
        this.worldId,
        `/player-institutions/${encodeURIComponent(institutionId.toLowerCase())}/invitations`,
      ),
      {
        method: 'POST',
        body: JSON.stringify({ inviteeCharacterId: inviteeCharacterId.toLowerCase(), roleKey }),
      },
      idempotencyKey,
    );
  }

  myInvitations(): Promise<{ items: PlayerInstitutionInvitationView[] }> {
    return this.#call(world(this.worldId, '/player-institutions/me/invitations'));
  }

  respondInvitation(
    invitationId: string,
    action: 'accept' | 'decline',
    idempotencyKey?: string,
  ): Promise<PlayerInstitutionRespondResult> {
    return this.#retryableMutation(
      world(
        this.worldId,
        `/player-institutions/me/invitations/${encodeURIComponent(invitationId)}/${action}`,
      ),
      { method: 'POST' },
      idempotencyKey,
    );
  }

  changeInstitutionMemberRole(
    institutionId: string,
    characterId: string,
    roleKey: string,
    expectedVersion: number,
    idempotencyKey?: string,
  ): Promise<PlayerInstitutionMemberView> {
    return this.#retryableMutation(
      world(
        this.worldId,
        `/player-institutions/${encodeURIComponent(institutionId)}/members/${encodeURIComponent(characterId)}`,
      ),
      { method: 'PATCH', body: JSON.stringify({ roleKey, expectedVersion }) },
      idempotencyKey,
    );
  }

  removeInstitutionMember(
    institutionId: string,
    characterId: string,
    expectedVersion: number,
    idempotencyKey?: string,
  ): Promise<{ removed: boolean }> {
    return this.#retryableMutation(
      world(
        this.worldId,
        `/player-institutions/${encodeURIComponent(institutionId)}/members/${encodeURIComponent(characterId)}`,
      ),
      { method: 'DELETE', body: JSON.stringify({ expectedVersion }) },
      idempotencyKey,
    );
  }

  leaveInstitution(
    institutionId: string,
    idempotencyKey?: string,
    expectedVersion?: number,
  ): Promise<{ left: boolean }> {
    return this.#retryableMutation(
      world(this.worldId, `/player-institutions/${encodeURIComponent(institutionId)}/leave`),
      {
        method: 'POST',
        ...(expectedVersion === undefined ? {} : { body: JSON.stringify({ expectedVersion }) }),
      },
      idempotencyKey,
    );
  }

  archiveInstitution(
    institutionId: string,
    idempotencyKey?: string,
  ): Promise<PlayerInstitutionView> {
    return this.#retryableMutation(
      world(this.worldId, `/player-institutions/${encodeURIComponent(institutionId)}/archive`),
      { method: 'POST' },
      idempotencyKey,
    );
  }
}
