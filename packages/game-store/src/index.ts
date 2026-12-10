import type { Pool } from 'pg';
import type { NotificationEventPort } from '@nemesis/notifications';
import { AuditStore, type AppendAuditInput, type AuditEntry } from './audit.js';
import { EventStore, type WorldEventView } from './events.js';
import { SocialStore, type RelationshipKind, type RelationshipView } from './social.js';
import {
  ChatStore,
  type ChatConversationKind,
  type ChatConversationStatus,
  type ChatMessagePage,
  type ChatModerationAction,
  type ChatReportStatus,
  type ChatSendPolicy,
} from './chat.js';
import {
  PolicyStore,
  type PolicyCreateInput,
  type PolicyEvaluationView,
  type PolicyStatus,
  type PolicyView,
} from './policy.js';
import { WorldClockStore, characterWorldTimeAt, type ClockView } from './clock.js';
import { InventoryStore, type InventoryItem } from './inventory.js';
import {
  LifeStore,
  type EatInput,
  type EatResult,
  type LifeView,
  type MetabolismOptions,
  type MetabolismReport,
} from './life.js';
import {
  NpcStore,
  type NpcAgentView,
  type NpcDecisionLog,
  type NpcDecisionView,
  type NpcPublicView,
  type NpcUpsertInput,
} from './npc.js';
import {
  MissionStore,
  type MissionClaimView,
  type MissionDefinition,
  type MissionProgressView,
  type MissionRewardPort,
  type MissionUpsertInput,
} from './mission.js';

export { AuditStore } from './audit.js';
export { EventStore } from './events.js';
export { SocialStore, SocialError } from './social.js';
export { ChatStore, ChatError } from './chat.js';
export { PolicyGate, PolicyStore, PolicyStoreError } from './policy.js';
export type {
  PolicyCreateInput,
  PolicyEvaluationView,
  PolicyStatus,
  PolicyView,
} from './policy.js';
export type {
  ChatAdminOverview,
  ChatAuditInput,
  ChatConversationKind,
  ChatConversationStatus,
  ChatConversationView,
  ChatMemberRole,
  ChatMemberView,
  ChatMessagePage,
  ChatMessageView,
  ChatModerationAction,
  ChatModerationView,
  ChatReportStatus,
  ChatReportView,
  ChatSendPolicy,
} from './chat.js';
export type {
  FriendRequestDirection,
  FriendRequestStatus,
  FriendRequestView,
  PlayerSearchResult,
  ProfileUpdateInput,
  ProfileView,
  PublicProfileView,
  SocialAuditInput,
  RelationshipKind,
  RelationshipView,
  SocialAdminOverview,
  SocialSummary,
  VisitResult,
} from './social.js';
export type { WorldEventView } from './events.js';
export type { AppendAuditInput, AuditActorKind, AuditEntry } from './audit.js';
export { WorldClockStore, characterWorldTimeAt, tickAt, worldTimeAt } from './clock.js';
export type { ClockRow, ClockView } from './clock.js';
export { InventoryStore, listInventoryWithFood } from './inventory.js';
export type { InventoryItem } from './inventory.js';
export { LifeStore, advanceLife, MetabolismError, MAX_EAT_UNITS } from './life.js';
export { PlayerInstitutionStore, PlayerInstitutionError } from './institution.js';
export type {
  PlayerInstitutionCreateInput,
  PlayerInstitutionInvitationView,
  PlayerInstitutionInviteInput,
  PlayerInstitutionListOptions,
  PlayerInstitutionMemberView,
  PlayerInstitutionRespondResult,
  PlayerInstitutionRoleView,
  PlayerInstitutionStatus,
  PlayerInstitutionUpdateInput,
  PlayerInstitutionView,
  PlayerInvitationStatus,
  PlayerMembershipStatus,
} from './institution.js';
export type {
  EatConsumed,
  EatInput,
  EatResult,
  MetabolismOptions,
  MetabolismReport,
} from './life.js';
export { NpcStore } from './npc.js';
export { NpcAutonomyStore } from './npc-autonomy.js';
export { NpcEconomyStore } from './npc-economy.js';
export type {
  NpcEconomyOptions,
  NpcPurchaseView,
  NpcWageView,
  NpcWalletView,
} from './npc-economy.js';
export { MissionStore, MissionError, TUTORIAL_MISSION_CATALOG } from './mission.js';
export type {
  MissionClaimView,
  MissionCondition,
  MissionDefinition,
  MissionProgressView,
  MissionRewardPort,
  MissionUpsertInput,
} from './mission.js';
export type {
  NpcAgentView,
  NpcDecisionLog,
  NpcDecisionView,
  NpcPublicView,
  NpcUpsertInput,
} from './npc.js';
export type {
  InstitutionMemberView,
  InstitutionView,
  NpcAutonomyOptions,
  NpcQueueStats,
  NpcSimulationReport,
  NpcSimulationRunView,
} from './npc-autonomy.js';
export type { LifeView } from './life.js';

export interface LifeSnapshot extends LifeView {
  /** Tiempo del mundo visto por este personaje (excluye su siesta). */
  readonly worldTimeMs: number;
}

export interface GameStoreOptions {
  readonly pool: Pool;
  readonly tickMs?: number;
  readonly rewards?: MissionRewardPort;
  readonly policies?: PolicyStore;
  /** Puerto durable de notificaciones compartido por chat, social y misiones. */
  readonly notifications?: NotificationEventPort;
  /** Reloj autoritativo inyectable para pruebas; por defecto Date.now(). */
  readonly now?: () => number;
}

/** Fachada de los servicios lúdicos; cada dominio conserva su propio store. */
export class GameStore {
  readonly clock: WorldClockStore;
  readonly life: LifeStore;
  readonly inventory: InventoryStore;
  readonly audit: AuditStore;
  readonly npc: NpcStore;
  readonly missions: MissionStore;
  readonly events: EventStore;
  readonly social: SocialStore;
  readonly chat: ChatStore;
  readonly policies: PolicyStore;

  constructor(options: GameStoreOptions) {
    this.clock = new WorldClockStore(options);
    this.life = new LifeStore({ pool: options.pool });
    this.inventory = new InventoryStore({ pool: options.pool });
    this.audit = new AuditStore({ pool: options.pool });
    this.events = new EventStore({ pool: options.pool });
    this.social = new SocialStore({
      pool: options.pool,
      ...(options.notifications === undefined ? {} : { notifications: options.notifications }),
    });
    this.chat = new ChatStore({
      pool: options.pool,
      ...(options.notifications === undefined ? {} : { notifications: options.notifications }),
    });
    this.policies = options.policies ?? new PolicyStore({ pool: options.pool });
    this.npc = new NpcStore({ pool: options.pool });
    this.missions = new MissionStore({
      pool: options.pool,
      ...(options.rewards === undefined ? {} : { rewards: options.rewards }),
      ...(options.notifications === undefined ? {} : { notifications: options.notifications }),
      ...(options.now === undefined ? {} : { now: options.now }),
    });
  }

  async getClock(worldId: string, nowMs: number): Promise<ClockView> {
    return this.clock.get(worldId, nowMs);
  }

  async getLife(worldId: string, characterId: string, nowMs: number): Promise<LifeSnapshot> {
    const clock = await this.clock.row(worldId, nowMs);
    const life = await this.life.get(worldId, characterId, nowMs, clock);
    return { ...life, worldTimeMs: characterWorldTimeAt(clock, nowMs, life) };
  }

  async startSiesta(worldId: string, characterId: string, nowMs: number): Promise<LifeSnapshot> {
    const clock = await this.clock.row(worldId, nowMs);
    const life = await this.life.startSiesta(worldId, characterId, nowMs, clock);
    return { ...life, worldTimeMs: characterWorldTimeAt(clock, nowMs, life) };
  }

  async listInventory(worldId: string, characterId: string): Promise<InventoryItem[]> {
    return this.inventory.listCharacter(worldId, characterId);
  }

  async eat(
    worldId: string,
    characterId: string,
    input: EatInput,
    idempotencyKey: string,
    nowMs: number,
  ): Promise<EatResult> {
    return this.life.eat(worldId, characterId, input, idempotencyKey, nowMs);
  }

  async processMetabolism(
    worldId: string,
    nowMs: number,
    options: MetabolismOptions = {},
  ): Promise<MetabolismReport> {
    return this.life.processMetabolism(worldId, nowMs, options);
  }

  async ensureFoodCatalog(worldId: string): Promise<number> {
    return this.life.ensureFoodCatalog(worldId);
  }

  async ensureLifeRows(worldId: string, nowMs: number): Promise<number> {
    return this.life.ensureLifeRows(worldId, nowMs);
  }

  async getProfile(worldId: string, characterId: string) {
    return this.social.getProfile(worldId, characterId);
  }

  async updateProfile(
    worldId: string,
    characterId: string,
    input: import('./social.js').ProfileUpdateInput,
    audit?: import('./social.js').SocialAuditInput,
  ) {
    return this.social.updateProfile(worldId, characterId, input, audit);
  }

  async publicProfile(worldId: string, viewerId: string, targetId: string) {
    return this.social.publicProfile(worldId, viewerId, targetId);
  }

  async listFriends(worldId: string, characterId: string) {
    return this.social.listFriends(worldId, characterId);
  }

  async searchPlayers(worldId: string, viewerId: string, query: string, limit = 20) {
    return this.social.searchPlayers(worldId, viewerId, query, limit);
  }

  async sendFriendRequest(
    worldId: string,
    fromId: string,
    toId: string,
    message?: string | null,
    audit?: import('./social.js').SocialAuditInput,
  ) {
    return this.social.sendFriendRequest(worldId, fromId, toId, message, audit);
  }

  async listFriendRequests(
    worldId: string,
    characterId: string,
    direction: import('./social.js').FriendRequestDirection,
  ) {
    return this.social.listFriendRequests(worldId, characterId, direction);
  }

  async respondFriendRequest(
    worldId: string,
    actorId: string,
    requestId: string,
    action: 'accept' | 'reject',
    audit?: import('./social.js').SocialAuditInput,
  ) {
    return this.social.respondFriendRequest(worldId, actorId, requestId, action, audit);
  }

  async cancelFriendRequest(
    worldId: string,
    actorId: string,
    requestId: string,
    audit?: import('./social.js').SocialAuditInput,
  ) {
    return this.social.cancelFriendRequest(worldId, actorId, requestId, audit);
  }

  async visitProfile(worldId: string, visitorId: string, hostId: string, nowMs: number) {
    return this.social.visitProfile(worldId, visitorId, hostId, nowMs);
  }

  async socialSummary(worldId: string, characterId: string, nowMs: number) {
    return this.social.summary(worldId, characterId, nowMs);
  }

  async socialAdminOverview(worldId: string, nowMs: number) {
    return this.social.adminOverview(worldId, nowMs);
  }

  async ensureNationalChatChannel(worldId: string) {
    return this.chat.ensureNationalChannel(worldId);
  }

  async listChatConversations(worldId: string, characterId: string, includeTestOnly = false) {
    return this.chat.listConversations(worldId, characterId, { includeTestOnly });
  }

  async getChatConversation(
    worldId: string,
    characterId: string,
    conversationId: string,
    includeTestOnly = false,
  ) {
    return this.chat.getConversation(worldId, characterId, conversationId, { includeTestOnly });
  }

  async createPrivateChat(worldId: string, actorId: string, targetId: string) {
    return this.chat.createPrivateConversation(worldId, actorId, targetId, {
      actorId,
      actorKind: 'player',
      action: 'chat.private.create',
      subject: targetId,
    });
  }

  async listChatMessages(
    worldId: string,
    characterId: string,
    conversationId: string,
    afterSeq = 0,
    limit = 50,
    includeTestOnly = false,
  ) {
    return this.chat.listMessages(worldId, characterId, conversationId, {
      afterSeq,
      limit,
      includeTestOnly,
    });
  }

  async listChatMessagePage(
    worldId: string,
    characterId: string,
    conversationId: string,
    options: {
      afterSeq?: number;
      beforeSeq?: number;
      limit?: number;
      includeTestOnly?: boolean;
    } = {},
  ): Promise<ChatMessagePage> {
    return this.chat.listMessagePage(worldId, characterId, conversationId, options);
  }

  async sendChatMessage(
    worldId: string,
    senderId: string,
    conversationId: string,
    body: string,
    idempotencyKey: string,
    nowMs: number,
    policy: ChatSendPolicy,
  ) {
    return this.chat.sendMessage(
      worldId,
      senderId,
      conversationId,
      body,
      idempotencyKey,
      nowMs,
      policy,
      {
        actorId: senderId,
        actorKind: 'player',
        action: 'chat.message.send',
        subject: conversationId,
      },
    );
  }

  async sendChatAnnouncement(
    worldId: string,
    adminId: string,
    conversationId: string,
    body: string,
    idempotencyKey: string,
    nowMs: number,
    policy: ChatSendPolicy,
  ) {
    return this.chat.sendAdminAnnouncement(
      worldId,
      adminId,
      conversationId,
      body,
      idempotencyKey,
      nowMs,
      policy,
      {
        actorId: adminId,
        actorKind: 'admin',
        action: 'chat.announcement.publish',
        subject: conversationId,
      },
    );
  }

  async markChatRead(
    worldId: string,
    characterId: string,
    conversationId: string,
    seq: number,
    includeTestOnly = false,
  ) {
    return this.chat.markRead(worldId, characterId, conversationId, seq, { includeTestOnly });
  }

  async muteChat(
    worldId: string,
    characterId: string,
    conversationId: string,
    untilMs: number | null,
    includeTestOnly = false,
  ) {
    return this.chat.muteSelf(worldId, characterId, conversationId, untilMs, { includeTestOnly });
  }

  async setNotificationMute(
    worldId: string,
    characterId: string,
    conversationId: string,
    untilMs: number | null,
    options: { includeTestOnly?: boolean } = {},
  ) {
    return this.chat.setNotificationMute(worldId, characterId, conversationId, untilMs, options);
  }

  async reportChatMessage(
    worldId: string,
    reporterId: string,
    conversationId: string,
    messageId: string,
    reason: string,
  ) {
    return this.chat.reportMessage(worldId, reporterId, conversationId, messageId, reason, {
      actorId: reporterId,
      actorKind: 'player',
      action: 'chat.message.report',
      subject: messageId,
    });
  }

  async listChatReports(
    worldId: string,
    options: { status?: ChatReportStatus; limit?: number } = {},
  ) {
    return this.chat.listReports(worldId, options);
  }

  async resolveChatReport(
    worldId: string,
    adminId: string,
    reportId: string,
    status: Exclude<ChatReportStatus, 'open'>,
    resolution: string,
  ) {
    return this.chat.resolveReport(worldId, adminId, reportId, status, resolution, {
      actorId: adminId,
      actorKind: 'admin',
      action: 'chat.report.resolve',
      subject: reportId,
    });
  }

  async moderateChat(
    worldId: string,
    adminId: string,
    input: {
      conversationId?: string | null;
      targetCharacterId?: string | null;
      action: ChatModerationAction;
      reason: string;
      untilMs?: number | null;
      messageId?: string | null;
    },
  ) {
    return this.chat.moderate(worldId, adminId, input, {
      actorId: adminId,
      actorKind: 'admin',
      action: `chat.moderation.${input.action}`,
      ...((input.conversationId ?? input.messageId) === undefined
        ? {}
        : { subject: (input.conversationId ?? input.messageId) as string }),
    });
  }

  async createChatChannel(
    worldId: string,
    adminId: string,
    input: {
      kind: Exclude<ChatConversationKind, 'private'>;
      scopeId: string;
      title: string;
      status: Exclude<ChatConversationStatus, 'disabled'>;
    },
  ) {
    return this.chat.createChannel(worldId, adminId, input, {
      actorId: adminId,
      actorKind: 'admin',
      action: 'chat.channel.upsert',
      subject: `${input.kind}:${input.scopeId}`,
    });
  }

  async listChatMembers(worldId: string, conversationId: string) {
    return this.chat.listMembers(worldId, conversationId);
  }

  async chatAdminOverview(worldId: string, nowMs: number) {
    return this.chat.adminOverview(worldId, nowMs);
  }

  async appendAudit(input: AppendAuditInput): Promise<AuditEntry> {
    return this.audit.append(input);
  }

  async listAudit(
    worldId: string,
    options: { limit?: number; offset?: number } = {},
  ): Promise<{ items: AuditEntry[]; total: number }> {
    return this.audit.list(worldId, options);
  }

  async pauseClock(worldId: string, nowMs: number, reason: string): Promise<ClockView> {
    return this.clock.pause(worldId, nowMs, reason);
  }

  async resumeClock(worldId: string, nowMs: number): Promise<ClockView> {
    return this.clock.resume(worldId, nowMs);
  }

  async listNpcs(worldId: string): Promise<NpcAgentView[]> {
    return this.npc.list(worldId);
  }

  async getNpc(worldId: string, npcId: string): Promise<NpcAgentView> {
    return this.npc.get(worldId, npcId);
  }

  async listPublic(worldId: string): Promise<NpcPublicView[]> {
    return this.npc.listPublic(worldId);
  }

  async getPublic(worldId: string, npcId: string): Promise<NpcPublicView> {
    return this.npc.getPublic(worldId, npcId);
  }

  async upsertNpc(input: NpcUpsertInput): Promise<NpcAgentView> {
    return this.npc.upsert(input);
  }

  async decideNpc(
    worldId: string,
    npcId: string,
    perception: import('@nemesis/npc').NpcPerception,
  ): Promise<NpcDecisionView> {
    return this.npc.decide(worldId, npcId, perception);
  }

  async applyNpcAction(
    worldId: string,
    npcId: string,
    action: import('@nemesis/npc').NpcAction,
    nowMs: number,
  ): Promise<NpcAgentView> {
    return this.npc.apply(worldId, npcId, action, nowMs);
  }

  async listNpcDecisions(worldId: string, npcId: string, limit: number): Promise<NpcDecisionLog[]> {
    return this.npc.decisions(worldId, npcId, limit);
  }

  async upsertMission(input: MissionUpsertInput): Promise<MissionDefinition> {
    return this.missions.upsert(input);
  }

  async ensureTutorialMissions(worldId: string): Promise<MissionDefinition[]> {
    return this.missions.ensureTutorialMissions(worldId);
  }

  async listMissions(worldId: string, characterId: string): Promise<MissionProgressView[]> {
    return this.missions.list(worldId, characterId);
  }

  async listMissionDefinitions(worldId: string): Promise<MissionDefinition[]> {
    return this.missions.definitions(worldId);
  }

  async claimMission(
    worldId: string,
    characterId: string,
    missionId: string,
  ): Promise<MissionClaimView> {
    return this.missions.claim(worldId, characterId, missionId);
  }

  async listMissionClaims(
    worldId: string,
    characterId: string,
  ): Promise<Awaited<ReturnType<MissionStore['claims']>>> {
    return this.missions.claims(worldId, characterId);
  }

  async listEvents(worldId: string, limit: number): Promise<WorldEventView[]> {
    return this.events.list(worldId, limit);
  }

  async listRelationships(worldId: string, ownerId: string): Promise<RelationshipView[]> {
    return this.social.list(worldId, ownerId);
  }

  async upsertRelationship(
    worldId: string,
    ownerId: string,
    targetId: string,
    kind: RelationshipKind,
    audit?: import('./social.js').SocialAuditInput,
  ): Promise<RelationshipView> {
    return this.social.upsert(worldId, ownerId, targetId, kind, audit);
  }

  async removeRelationship(
    worldId: string,
    ownerId: string,
    targetId: string,
    kind: RelationshipKind,
    audit?: import('./social.js').SocialAuditInput,
  ): Promise<boolean> {
    return this.social.remove(worldId, ownerId, targetId, kind, audit);
  }

  async createPolicy(input: PolicyCreateInput): Promise<PolicyView> {
    return this.policies.create(input);
  }

  async activatePolicy(worldId: string, policyId: string, version: number): Promise<PolicyView> {
    return this.policies.activate(worldId, policyId, version);
  }

  async listPolicies(worldId: string, status?: PolicyStatus): Promise<PolicyView[]> {
    return this.policies.list(worldId, status);
  }

  async evaluatePolicy(
    worldId: string,
    scope: string,
    context: Record<string, unknown>,
    meta?: { actorId?: string; operation?: string; correlationId?: string; tick?: number },
  ): Promise<PolicyEvaluationView[]> {
    return this.policies.evaluate(worldId, scope, context, meta);
  }
}
