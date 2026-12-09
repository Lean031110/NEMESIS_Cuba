import { apiRequest, newIdempotencyKey } from './client';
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
}

export class PhoneApi {
  readonly worldId: string;
  readonly characterId: string;

  constructor(options: PhoneApiOptions) {
    this.worldId = options.worldId;
    this.characterId = options.characterId;
  }

  clock(): Promise<ClockView> {
    return apiRequest(world(this.worldId, '/world-clock'));
  }

  life(): Promise<LifeSnapshot> {
    return apiRequest(world(this.worldId, '/players/me/life'));
  }

  rest(): Promise<LifeSnapshot> {
    return apiRequest(world(this.worldId, '/players/me/rest'), { method: 'POST' });
  }

  position(): Promise<PlayerStateView> {
    return apiRequest(world(this.worldId, '/players/me/position'));
  }

  inventory(): Promise<{ items: InventoryItem[] }> {
    return apiRequest(world(this.worldId, '/players/me/inventory'));
  }

  neighborhood(): Promise<NeighborhoodView> {
    return apiRequest(world(this.worldId, '/neighborhood'));
  }

  wallet(): Promise<EconomyWalletView> {
    return apiRequest(world(this.worldId, '/economy/me'));
  }

  products(): Promise<StateProductView[]> {
    return apiRequest(world(this.worldId, '/economy/state-market/products'));
  }

  buyProduct(productId: string, units: number): Promise<StatePurchaseView> {
    return apiRequest(
      world(this.worldId, '/economy/state-market/purchases'),
      { method: 'POST', body: JSON.stringify({ productId, units }) },
      newIdempotencyKey(),
    );
  }

  cadecaRate(): Promise<CadecaRatePublic> {
    return apiRequest(world(this.worldId, '/economy/cadeca/rate'));
  }

  cadecaQuote(nem: number): Promise<CadecaQuoteView> {
    return apiRequest(world(this.worldId, '/economy/cadeca/quotes'), {
      method: 'POST',
      body: JSON.stringify({ nem }),
    });
  }

  convertCadeca(nem: number): Promise<CadecaConversionView> {
    return apiRequest(
      world(this.worldId, '/economy/cadeca/conversions'),
      { method: 'POST', body: JSON.stringify({ nem }) },
      newIdempotencyKey(),
    );
  }

  revolicoListings(): Promise<RevolicoListingView[]> {
    return apiRequest(world(this.worldId, '/economy/revolico/listings'));
  }

  buyRevolico(listingId: string, units: number): Promise<RevolicoSaleView> {
    return apiRequest(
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
    return apiRequest(
      world(this.worldId, '/economy/revolico/listings'),
      { method: 'POST', body: JSON.stringify({ productId, units, unitPriceMinor }) },
      newIdempotencyKey(),
    );
  }

  missions(): Promise<{ items: MissionProgressView[] }> {
    return apiRequest(world(this.worldId, '/players/me/missions'));
  }

  claimMission(missionId: string): Promise<MissionClaimView> {
    return apiRequest(
      world(this.worldId, `/players/me/missions/${encodeURIComponent(missionId)}/claim`),
      {
        method: 'POST',
      },
    );
  }

  events(limit = 20): Promise<{ items: WorldEventView[] }> {
    return apiRequest(world(this.worldId, `/events?limit=${limit}`));
  }

  profile(): Promise<ProfileView> {
    return apiRequest(world(this.worldId, '/players/me/profile'));
  }

  updateProfile(input: Record<string, unknown>): Promise<ProfileView> {
    return apiRequest(world(this.worldId, '/players/me/profile'), {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  publicProfile(targetId: string): Promise<PublicProfileView> {
    return apiRequest(world(this.worldId, `/players/${encodeURIComponent(targetId)}/profile`));
  }

  friends(): Promise<{ items: RelationshipView[] }> {
    return apiRequest(world(this.worldId, '/players/me/friends'));
  }

  searchPlayers(query: string): Promise<{ items: PlayerSearchResult[] }> {
    return apiRequest(
      world(this.worldId, `/players/search?q=${encodeURIComponent(query)}&limit=20`),
    );
  }

  friendRequests(direction: 'incoming' | 'outgoing'): Promise<{ items: FriendRequestView[] }> {
    return apiRequest(world(this.worldId, `/players/me/friend-requests?direction=${direction}`));
  }

  sendFriendRequest(targetId: string, message?: string): Promise<FriendRequestView> {
    return apiRequest(world(this.worldId, '/players/me/friend-requests'), {
      method: 'POST',
      body: JSON.stringify({ targetId, ...(message === undefined ? {} : { message }) }),
    });
  }

  respondFriendRequest(requestId: string, action: 'accept' | 'reject'): Promise<FriendRequestView> {
    return apiRequest(
      world(this.worldId, `/players/me/friend-requests/${encodeURIComponent(requestId)}/${action}`),
      { method: 'POST' },
    );
  }

  cancelFriendRequest(requestId: string): Promise<FriendRequestView> {
    return apiRequest(
      world(this.worldId, `/players/me/friend-requests/${encodeURIComponent(requestId)}/cancel`),
      { method: 'POST' },
    );
  }

  visit(targetId: string): Promise<{ visited: boolean; visitsReceived: number }> {
    return apiRequest(world(this.worldId, `/players/${encodeURIComponent(targetId)}/visit`), {
      method: 'POST',
    });
  }

  setRelationship(targetId: string, kind: 'friend' | 'neighbor' | 'blocked'): Promise<unknown> {
    return apiRequest(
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
    return apiRequest(
      world(
        this.worldId,
        `/players/me/relationships/${encodeURIComponent(targetId)}?kind=${encodeURIComponent(kind)}`,
      ),
      { method: 'DELETE' },
    );
  }

  socialSummary(): Promise<SocialSummary> {
    return apiRequest(world(this.worldId, '/players/me/social-summary'));
  }

  conversations(): Promise<{ items: ChatConversationView[] }> {
    return apiRequest(world(this.worldId, '/chat/conversations'));
  }

  openPrivateChat(targetId: string): Promise<ChatConversationView> {
    return apiRequest(world(this.worldId, '/chat/private'), {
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
    return apiRequest(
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
    return apiRequest(
      world(this.worldId, `/chat/conversations/${encodeURIComponent(conversationId)}/messages`),
      { method: 'POST', body: JSON.stringify({ body }) },
      idempotencyKey,
    );
  }

  markRead(conversationId: string, seq: number): Promise<ChatConversationView> {
    return apiRequest(
      world(this.worldId, `/chat/conversations/${encodeURIComponent(conversationId)}/read`),
      { method: 'POST', body: JSON.stringify({ seq }) },
    );
  }
}
