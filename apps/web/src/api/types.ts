export interface WalletBalances {
  readonly CUP: number;
  readonly NEM: number;
  readonly 'CUP-R': number;
}

export interface ClockView {
  readonly worldId: string;
  readonly worldTimeMs: number;
  readonly tick: number;
  readonly tickMs: number;
  readonly paused: boolean;
  readonly pausedAtMs: number | null;
  readonly pauseReason: string | null;
  readonly version: number;
}

export interface LifeSnapshot {
  readonly worldId: string;
  readonly characterId: string;
  readonly energy: number;
  readonly hunger: number;
  readonly mood: string;
  readonly siesta: {
    readonly startedAtMs: number;
    readonly endsAtMs: number;
  } | null;
  readonly timeOffsetMs: number;
  readonly siestaWorldStartMs: number | null;
  readonly version: number;
  readonly updatedAtMs: number;
  readonly worldTimeMs: number;
}

export interface InventoryItem {
  readonly productId: string;
  readonly displayName: string;
  readonly category: string;
  readonly unit: string;
  readonly units: number;
  readonly version: number;
  /** `true` solo si el producto tiene un efecto alimenticio definido. */
  readonly edible: boolean;
  readonly satietyPerUnit: number | null;
  readonly energyPerUnit: number | null;
}

export interface EatConsumed {
  readonly productId: string;
  readonly units: number;
  readonly satietyDelta: number;
  readonly energyDelta: number;
  readonly replayed: boolean;
}

export interface EatResult {
  readonly snapshotSource?: 'committed_receipt';
  readonly life: Omit<LifeSnapshot, 'worldTimeMs'>;
  readonly worldTimeMs: number;
  readonly inventory: InventoryItem[];
  readonly consumed: EatConsumed;
}

export interface ProfileView {
  readonly worldId: string;
  readonly characterId: string;
  readonly name: string;
  readonly bio: string | null;
  readonly city: string | null;
  readonly province: string | null;
  readonly occupation: string | null;
  readonly avatarKey: string | null;
  readonly visibility: {
    readonly bio: boolean;
    readonly city: boolean;
    readonly province: boolean;
    readonly occupation: boolean;
    readonly avatar: boolean;
  };
  readonly version: number;
  readonly updatedAt: string | null;
}

export interface PublicProfileView {
  readonly worldId: string;
  readonly characterId: string;
  readonly name: string;
  readonly bio?: string;
  readonly city?: string;
  readonly province?: string;
  readonly occupation?: string;
  readonly avatarKey?: string;
  readonly relationship: 'friend' | 'neighbor' | 'blocked' | null;
}

export interface RelationshipView {
  readonly worldId: string;
  readonly ownerId: string;
  readonly targetId: string;
  readonly kind: 'friend' | 'neighbor' | 'blocked';
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface FriendRequestView {
  readonly requestId: string;
  readonly worldId: string;
  readonly fromId: string;
  readonly toId: string;
  readonly status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  readonly message: string | null;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly respondedAt: string | null;
}

export interface PlayerSearchResult {
  readonly characterId: string;
  readonly name: string;
  readonly username: string;
  readonly bio?: string;
  readonly city?: string;
  readonly relationship: 'friend' | 'neighbor' | 'blocked' | null;
  readonly requestPending: boolean;
}

export interface SocialSummary {
  readonly characterId: string;
  readonly friendCount: number;
  readonly pendingIncoming: number;
  readonly pendingOutgoing: number;
  readonly visitsReceived30d: number;
  readonly distinctVisitors30d: number;
  readonly blockedCount: number;
}

export interface ChatConversationView {
  readonly conversationId: string;
  readonly worldId: string;
  readonly kind: 'private' | 'municipality' | 'province' | 'country' | 'group' | 'event';
  readonly scopeId: string;
  readonly title: string | null;
  readonly status: 'active' | 'read_only' | 'disabled' | 'test_only';
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly lastSeq: number;
  readonly lastReadSeq: number;
  readonly unreadCount: number;
  readonly mutedUntil: string | null;
  readonly role: 'owner' | 'member' | 'moderator' | null;
}

export interface ChatMessageView {
  readonly messageId: string;
  readonly conversationId: string;
  readonly worldId: string;
  readonly senderId: string;
  readonly senderKind: 'player' | 'admin';
  readonly senderName: string;
  readonly adminId: string | null;
  readonly seq: number;
  readonly body: string;
  readonly createdAt: string;
  readonly editedAt: string | null;
  readonly deletedAt: string | null;
}

export interface ChatMessagePage {
  readonly items: ChatMessageView[];
  readonly hasMore: boolean;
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

export interface EconomyWalletView {
  readonly worldId: string;
  readonly characterId: string;
  readonly balances: WalletBalances;
}

export interface MissionProgressView {
  readonly worldId: string;
  readonly missionId: string;
  readonly title: string;
  readonly description: string;
  readonly condition: {
    readonly type:
      | 'purchase_count'
      | 'siesta_count'
      | 'movement_count'
      | 'inventory_units'
      | 'food_consumption_count';
    readonly min: number;
    readonly productId?: string;
  };
  readonly rewardCupMinor: number;
  readonly active: boolean;
  readonly version: number;
  readonly startsAtMs: number | null;
  readonly expiresAtMs: number | null;
  readonly current: number;
  readonly target: number;
  readonly completed: boolean;
  readonly availability: 'scheduled' | 'available' | 'expired';
  readonly available: boolean;
  readonly claimStatus: 'none' | 'pending' | 'paid';
  readonly journalId: string | null;
}

export interface MissionClaimView {
  readonly missionId: string;
  readonly status: 'paid';
  readonly rewardCupMinor: number;
  readonly journalId: string | null;
  readonly balances: WalletBalances | null;
  readonly replayed: boolean;
}

export interface WorldEventView {
  readonly sequence: number;
  readonly id: string;
  readonly type: string;
  readonly version: number;
  readonly producer: string;
  readonly subject: string | null;
  readonly tick: number;
  readonly payload: unknown;
  readonly hash: string;
  readonly recordedAt: string;
}

export interface PlayerStateView {
  readonly worldId: string;
  readonly playerId: string;
  readonly x: number;
  readonly y: number;
  readonly facing: 'north' | 'south' | 'east' | 'west';
  readonly version: number;
  readonly sequence: number;
  readonly updatedAtMs: number;
}

export type NeighborhoodPlaceKind =
  'bodega' | 'consultorio' | 'escuela' | 'parque' | 'mercado' | 'casa' | 'delegacion';

export interface NeighborhoodPlaceView {
  readonly id: string;
  readonly name: string;
  readonly kind: NeighborhoodPlaceKind;
  readonly description: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly app: 'social' | 'chat' | 'economy' | 'missions' | 'profile';
  readonly actionLabel: string;
}

export interface NeighborhoodView {
  readonly id: string;
  readonly name: string;
  readonly municipality: string;
  readonly testOnly: boolean;
  readonly width: number;
  readonly height: number;
  readonly spawn: { readonly x: number; readonly y: number };
  readonly obstacles: readonly {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[];
  readonly places: readonly NeighborhoodPlaceView[];
}

export interface NpcView {
  readonly npcId: string;
  readonly displayName: string;
  readonly locationId: string;
  readonly positionX: number;
  readonly positionY: number;
  readonly activityKind: string;
  readonly activityLabel: string;
  readonly activityStartedMs: number | null;
  readonly activityEndsMs: number | null;
  readonly routineId: string | null;
  readonly routineVersion: number | null;
  readonly simulationLevel?: string;
  readonly visible?: boolean;
  readonly updatedAtMs: number;
}

export type InstitutionKind = 'hospital' | 'enterprise' | 'government' | 'community';

export interface PlayerInstitutionRoleView {
  readonly key: string;
  readonly displayName: string;
  readonly rank: number;
  readonly permissions: readonly string[];
}

export interface PlayerInstitutionView {
  readonly institutionId: string;
  readonly worldId: string;
  readonly kind: InstitutionKind;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly status: 'active' | 'archived';
  readonly ownerCharacterId: string;
  readonly memberCount: number;
  readonly myMembershipVersion?: number | null;
  readonly myRole: PlayerInstitutionRoleView | null;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PlayerInstitutionMemberView {
  readonly version: number;
  readonly characterId: string;
  readonly name: string;
  readonly roleKey: string;
  readonly roleDisplayName: string;
  readonly rank: number;
  readonly status: 'active' | 'removed';
  readonly joinedAt: string;
  readonly updatedAt: string;
}

export interface PlayerInstitutionInvitationView {
  readonly invitationId: string;
  readonly worldId: string;
  readonly institutionId: string;
  readonly institutionName: string;
  readonly institutionKind: InstitutionKind;
  readonly inviteeCharacterId: string;
  readonly invitedByCharacterId: string;
  readonly invitedByName: string;
  readonly roleKey: string;
  readonly roleDisplayName: string;
  readonly status: 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked';
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly expired: boolean;
}

export interface PlayerInstitutionRespondResult {
  readonly invitation: PlayerInstitutionInvitationView;
  readonly membership: PlayerInstitutionMemberView | null;
  readonly replayed: boolean;
}
