import type { Pool } from 'pg';
import { AuditStore, type AppendAuditInput, type AuditEntry } from './audit.js';
import { EventStore, type WorldEventView } from './events.js';
import { SocialStore, type RelationshipKind, type RelationshipView } from './social.js';
import {
  PolicyStore,
  type PolicyCreateInput,
  type PolicyEvaluationView,
  type PolicyStatus,
  type PolicyView,
} from './policy.js';
import { WorldClockStore, characterWorldTimeAt, type ClockView } from './clock.js';
import { InventoryStore, type InventoryItem } from './inventory.js';
import { LifeStore, type LifeView } from './life.js';
import {
  NpcStore,
  type NpcAgentView,
  type NpcDecisionLog,
  type NpcDecisionView,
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
export { PolicyGate, PolicyStore, PolicyStoreError } from './policy.js';
export type {
  PolicyCreateInput,
  PolicyEvaluationView,
  PolicyStatus,
  PolicyView,
} from './policy.js';
export type {
  FriendRequestDirection,
  FriendRequestStatus,
  FriendRequestView,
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
export { InventoryStore } from './inventory.js';
export type { InventoryItem } from './inventory.js';
export { LifeStore, advanceLife } from './life.js';
export { NpcStore } from './npc.js';
export { MissionStore, MissionError } from './mission.js';
export type {
  MissionClaimView,
  MissionCondition,
  MissionDefinition,
  MissionProgressView,
  MissionRewardPort,
  MissionUpsertInput,
} from './mission.js';
export type { NpcAgentView, NpcDecisionLog, NpcDecisionView, NpcUpsertInput } from './npc.js';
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
  readonly policies: PolicyStore;

  constructor(options: GameStoreOptions) {
    this.clock = new WorldClockStore(options);
    this.life = new LifeStore({ pool: options.pool });
    this.inventory = new InventoryStore({ pool: options.pool });
    this.audit = new AuditStore({ pool: options.pool });
    this.events = new EventStore({ pool: options.pool });
    this.social = new SocialStore({ pool: options.pool });
    this.policies = options.policies ?? new PolicyStore({ pool: options.pool });
    this.npc = new NpcStore({ pool: options.pool });
    this.missions = new MissionStore({
      pool: options.pool,
      ...(options.rewards === undefined ? {} : { rewards: options.rewards }),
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
