import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  assertGovernmentProposalDraft,
  proposeGovernmentActions,
  sanitizeAdvisorProposal,
  type GovernmentAdvisor,
  type GovernmentContext,
  type GovernmentEffects,
  type GovernmentProposalDraft,
  type GovernmentProposalKind,
  type GovernmentProposalSource,
} from '@nemesis/npc';

export type GovernmentProposalStatus = 'proposed' | 'approved' | 'rejected' | 'applied';

export interface GovernmentProposalView {
  readonly worldId: string;
  readonly proposalId: string;
  readonly kind: GovernmentProposalKind;
  readonly title: string;
  readonly summary: string;
  readonly source: GovernmentProposalSource;
  readonly status: GovernmentProposalStatus;
  readonly regionId: string;
  readonly evidence: Readonly<Record<string, unknown>>;
  readonly effects: GovernmentEffects;
  readonly idempotencyKey: string;
  readonly proposedBy: string;
  readonly approvedBy: string | null;
  readonly decisionReason: string | null;
  readonly createdAt: string;
  readonly decidedAt: string | null;
  readonly appliedAt: string | null;
}

interface ProposalRow {
  world_id: string;
  proposal_id: string;
  kind: GovernmentProposalKind;
  title: string;
  summary: string;
  source: GovernmentProposalSource;
  status: GovernmentProposalStatus;
  region_id: string;
  evidence: Record<string, unknown>;
  effects: GovernmentEffects;
  idempotency_key: string;
  proposed_by: string;
  approved_by: string | null;
  decision_reason: string | null;
  created_at: Date;
  decided_at: Date | null;
  applied_at: Date | null;
}

interface RegionRow {
  region_id: string;
  population: number;
  food_units: string;
  unrest: string;
  infrastructure: string;
  needs: { hunger?: number };
}

function toView(row: ProposalRow): GovernmentProposalView {
  return {
    worldId: row.world_id,
    proposalId: row.proposal_id,
    kind: row.kind,
    title: row.title,
    summary: row.summary,
    source: row.source,
    status: row.status,
    regionId: row.region_id,
    evidence: row.evidence,
    effects: row.effects,
    idempotencyKey: row.idempotency_key,
    proposedBy: row.proposed_by,
    approvedBy: row.approved_by,
    decisionReason: row.decision_reason,
    createdAt: row.created_at.toISOString(),
    decidedAt: row.decided_at?.toISOString() ?? null,
    appliedAt: row.applied_at?.toISOString() ?? null,
  };
}

function assertActor(actorId: string): void {
  if (actorId.trim().length < 1 || actorId.length > 128) throw new Error('actor inválido');
}

function assertReason(reason: string): void {
  if (reason.trim().length < 1 || reason.length > 500) throw new Error('motivo inválido');
}

function contextFor(row: RegionRow, nowMs: number): GovernmentContext {
  return {
    regionId: row.region_id,
    population: row.population,
    foodUnits: Number(row.food_units),
    unrest: Number(row.unrest),
    hunger: row.needs.hunger ?? 100,
    infrastructure: Number(row.infrastructure),
    nowMs,
  };
}

/**
 * Gobierno NPC: las propuestas nacen del estado autoritativo o de un asesor
 * opcional, pero nunca se aprueban solas. Aprobar y aplicar exigen un actor
 * administrativo explícito; aplicar es idempotente y solo afecta la región.
 */
export class NpcGovernmentStore {
  readonly #pool: Pool;
  readonly #advisor: GovernmentAdvisor | undefined;

  constructor(options: { pool: Pool; advisor?: GovernmentAdvisor }) {
    this.#pool = options.pool;
    this.#advisor = options.advisor;
  }

  async propose(
    worldId: string,
    draft: GovernmentProposalDraft,
    proposedBy = 'npc-government',
  ): Promise<GovernmentProposalView> {
    assertGovernmentProposalDraft(draft);
    assertActor(proposedBy);
    const result = await this.#pool.query<ProposalRow>(
      `INSERT INTO government_proposal
         (world_id, proposal_id, kind, title, summary, source, region_id,
          evidence, effects, idempotency_key, proposed_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11)
       ON CONFLICT (world_id, idempotency_key) DO NOTHING
       RETURNING world_id, proposal_id, kind, title, summary, source, status,
                 region_id, evidence, effects, idempotency_key, proposed_by,
                 approved_by, decision_reason, created_at, decided_at, applied_at`,
      [
        worldId,
        randomUUID(),
        draft.kind,
        draft.title,
        draft.summary,
        draft.source,
        draft.regionId,
        JSON.stringify(draft.evidence),
        JSON.stringify(draft.effects),
        draft.idempotencyKey,
        proposedBy,
      ],
    );
    const row =
      result.rows[0] ??
      (
        await this.#pool.query<ProposalRow>(
          `SELECT world_id, proposal_id, kind, title, summary, source, status,
                  region_id, evidence, effects, idempotency_key, proposed_by,
                  approved_by, decision_reason, created_at, decided_at, applied_at
             FROM government_proposal
            WHERE world_id = $1 AND idempotency_key = $2`,
          [worldId, draft.idempotencyKey],
        )
      ).rows[0];
    if (row === undefined) throw new Error('government_proposal_not_created');
    return toView(row);
  }

  async list(
    worldId: string,
    status?: GovernmentProposalStatus,
  ): Promise<GovernmentProposalView[]> {
    const result = await this.#pool.query<ProposalRow>(
      `SELECT world_id, proposal_id, kind, title, summary, source, status,
              region_id, evidence, effects, idempotency_key, proposed_by,
              approved_by, decision_reason, created_at, decided_at, applied_at
         FROM government_proposal
        WHERE world_id = $1 AND ($2::text IS NULL OR status = $2)
        ORDER BY created_at DESC, proposal_id`,
      [worldId, status ?? null],
    );
    return result.rows.map(toView);
  }

  async decide(
    worldId: string,
    proposalId: string,
    actorId: string,
    decision: 'approve' | 'reject',
    reason: string,
  ): Promise<GovernmentProposalView> {
    assertActor(actorId);
    assertReason(reason);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const locked = await this.#lockProposal(client, worldId, proposalId);
      if (locked.status !== 'proposed') throw new Error('government_proposal_not_pending');
      const status = decision === 'approve' ? 'approved' : 'rejected';
      await client.query(
        `UPDATE government_proposal
            SET status = $3, approved_by = $4, decision_reason = $5, decided_at = now()
          WHERE world_id = $1 AND proposal_id = $2`,
        [worldId, proposalId, status, decision === 'approve' ? actorId : null, reason],
      );
      await client.query(
        `INSERT INTO government_decision
           (world_id, decision_id, proposal_id, actor_id, decision, reason)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [worldId, randomUUID(), proposalId, actorId, decision, reason],
      );
      const updated = await this.#lockProposal(client, worldId, proposalId);
      await client.query('COMMIT');
      return toView(updated);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async apply(
    worldId: string,
    proposalId: string,
    actorId: string,
    reason = 'aplicación autorizada',
  ): Promise<GovernmentProposalView> {
    assertActor(actorId);
    assertReason(reason);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const locked = await this.#lockProposal(client, worldId, proposalId);
      if (locked.status === 'applied') {
        await client.query('COMMIT');
        return toView(locked);
      }
      if (locked.status !== 'approved') throw new Error('government_proposal_not_approved');
      const effects = locked.effects;
      if (effects.regionId !== locked.region_id) throw new Error('government_region_mismatch');
      if (effects.foodUnits !== undefined) {
        await client.query(
          `UPDATE npc_region_population
              SET food_units = food_units + $3, version = version + 1, updated_at = now()
            WHERE world_id = $1 AND region_id = $2`,
          [worldId, locked.region_id, effects.foodUnits],
        );
      }
      if (effects.unrestDelta !== undefined) {
        await client.query(
          `UPDATE npc_region_population
              SET unrest = GREATEST(0, LEAST(100, unrest + $3)),
                  version = version + 1, updated_at = now()
            WHERE world_id = $1 AND region_id = $2`,
          [worldId, locked.region_id, effects.unrestDelta],
        );
      }
      await client.query(
        `UPDATE government_proposal
            SET status = 'applied', applied_at = now()
          WHERE world_id = $1 AND proposal_id = $2`,
        [worldId, proposalId],
      );
      await client.query(
        `INSERT INTO government_decision
           (world_id, decision_id, proposal_id, actor_id, decision, reason)
         VALUES ($1, $2, $3, $4, 'apply', $5)`,
        [worldId, randomUUID(), proposalId, actorId, reason],
      );
      const updated = await this.#lockProposal(client, worldId, proposalId);
      await client.query('COMMIT');
      return toView(updated);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Genera propuestas regladas para cada región; no aprueba ni aplica. */
  async proposeFromWorld(worldId: string, nowMs = Date.now()): Promise<number> {
    const regions = await this.#pool.query<RegionRow>(
      `SELECT region_id, population, food_units, unrest, infrastructure, needs
         FROM npc_region_population WHERE world_id = $1 ORDER BY region_id`,
      [worldId],
    );
    let created = 0;
    for (const region of regions.rows) {
      for (const draft of proposeGovernmentActions(contextFor(region, nowMs))) {
        await this.propose(worldId, draft);
        created += 1;
      }
    }
    return created;
  }

  /** Un asesor externo solo puede crear propuestas saneadas y pendientes. */
  async proposeFromAdvisor(worldId: string, nowMs = Date.now()): Promise<number> {
    if (this.#advisor === undefined) return 0;
    const regions = await this.#pool.query<RegionRow>(
      `SELECT region_id, population, food_units, unrest, infrastructure, needs
         FROM npc_region_population WHERE world_id = $1 ORDER BY region_id`,
      [worldId],
    );
    let created = 0;
    for (const region of regions.rows) {
      const context = contextFor(region, nowMs);
      const suggestions = await this.#advisor.suggest(context);
      for (const suggestion of suggestions) {
        const draft = sanitizeAdvisorProposal(suggestion, context);
        if (draft === null) continue;
        await this.propose(worldId, draft, 'npc-advisor');
        created += 1;
      }
    }
    return created;
  }

  async #lockProposal(
    client: PoolClient,
    worldId: string,
    proposalId: string,
  ): Promise<ProposalRow> {
    const result = await client.query<ProposalRow>(
      `SELECT world_id, proposal_id, kind, title, summary, source, status,
              region_id, evidence, effects, idempotency_key, proposed_by,
              approved_by, decision_reason, created_at, decided_at, applied_at
         FROM government_proposal
        WHERE world_id = $1 AND proposal_id = $2
        FOR UPDATE`,
      [worldId, proposalId],
    );
    const row = result.rows[0];
    if (row === undefined) throw new Error('government_proposal_not_found');
    return row;
  }
}
