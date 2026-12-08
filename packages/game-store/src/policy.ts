import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  evaluatePolicies,
  validatePolicy,
  type PolicyAction,
  type PolicyContext,
  type PolicyDefinition,
  type PolicyEvaluation,
} from '@nemesis/policy';
import { EconomyError } from '@nemesis/economy';
import type { PolicyGate as PolicyGatePort, PolicyGateInput } from '@nemesis/economy-store';

export type PolicyStatus = 'draft' | 'active' | 'retired';

export interface PolicyView {
  readonly worldId: string;
  readonly policyId: string;
  readonly version: number;
  readonly status: PolicyStatus;
  readonly priority: number;
  readonly scope: string;
  readonly conditions: unknown;
  readonly actions: unknown;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly createdBy: string;
  readonly createdAt: string;
}

export interface PolicyCreateInput {
  readonly worldId: string;
  readonly policyId: string;
  readonly priority?: number;
  readonly scope: string;
  readonly conditions: unknown;
  readonly actions: unknown;
  readonly effectiveFrom?: string;
  readonly effectiveTo?: string;
  readonly createdBy: string;
}

export interface PolicyEvaluationView extends PolicyEvaluation {
  readonly priority: number;
  readonly scope: string;
}

interface PolicyRow {
  world_id: string;
  policy_id: string;
  version: number;
  status: PolicyStatus;
  priority: number;
  scope: string;
  conditions: unknown;
  actions: unknown;
  effective_from: Date;
  effective_to: Date | null;
  created_by: string;
  created_at: Date;
}

const POLICY_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const SCOPE_PATTERN = /^[a-z0-9][a-z0-9_.-]{1,63}$/;

export class PolicyStoreError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'PolicyStoreError';
    this.code = code;
  }
}

function toView(row: PolicyRow): PolicyView {
  return {
    worldId: row.world_id,
    policyId: row.policy_id,
    version: row.version,
    status: row.status,
    priority: row.priority,
    scope: row.scope,
    conditions: row.conditions,
    actions: row.actions,
    effectiveFrom: row.effective_from.toISOString(),
    effectiveTo: row.effective_to === null ? null : row.effective_to.toISOString(),
    createdBy: row.created_by,
    createdAt: row.created_at.toISOString(),
  };
}

const SELECT_POLICY = `SELECT world_id, policy_id, version, status, priority, scope,
                              conditions, actions, effective_from, effective_to,
                              created_by, created_at
                       FROM game_policy`;

export interface PolicyDecisionMeta {
  readonly actorId?: string;
  readonly operation?: string;
  readonly correlationId?: string;
  readonly tick?: number;
}

export class PolicyStore {
  readonly #pool: Pool;

  constructor(options: { pool: Pool }) {
    this.#pool = options.pool;
  }

  async create(input: PolicyCreateInput): Promise<PolicyView> {
    if (!POLICY_ID_PATTERN.test(input.policyId)) {
      throw new PolicyStoreError('invalid_policy_id', 'identificador de política inválido');
    }
    if (!SCOPE_PATTERN.test(input.scope)) {
      throw new PolicyStoreError('invalid_scope', 'ámbito inválido');
    }
    const definition: PolicyDefinition = {
      conditions: input.conditions as PolicyDefinition['conditions'],
      actions: input.actions as readonly PolicyAction[],
    };
    validatePolicy(definition);
    const priority = input.priority ?? 0;
    if (!Number.isInteger(priority) || priority < -1000 || priority > 1000) {
      throw new PolicyStoreError('invalid_priority', 'prioridad fuera de rango');
    }
    const effectiveFrom =
      input.effectiveFrom === undefined ? new Date() : new Date(input.effectiveFrom);
    if (Number.isNaN(effectiveFrom.getTime())) {
      throw new PolicyStoreError('invalid_effective_from', 'fecha de entrada inválida');
    }
    const effectiveTo = input.effectiveTo === undefined ? null : new Date(input.effectiveTo);
    if (effectiveTo !== null) {
      if (Number.isNaN(effectiveTo.getTime()) || effectiveTo <= effectiveFrom) {
        throw new PolicyStoreError('invalid_effective_to', 'fecha de expiración inválida');
      }
    }
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
        input.worldId,
        `policy:${input.policyId}`,
      ]);
      const result = await client.query<PolicyRow>(
        `INSERT INTO game_policy
           (world_id, policy_id, version, status, priority, scope, conditions, actions,
            effective_from, effective_to, created_by)
         VALUES ($1, $2,
           COALESCE((SELECT max(version) + 1 FROM game_policy WHERE world_id = $1 AND policy_id = $2), 1),
           'draft', $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9)
         RETURNING world_id, policy_id, version, status, priority, scope, conditions, actions,
                   effective_from, effective_to, created_by, created_at`,
        [
          input.worldId,
          input.policyId,
          priority,
          input.scope,
          JSON.stringify(input.conditions),
          JSON.stringify(input.actions),
          effectiveFrom.toISOString(),
          effectiveTo === null ? null : effectiveTo.toISOString(),
          input.createdBy,
        ],
      );
      await client.query('COMMIT');
      const row = result.rows[0];
      if (row === undefined) throw new PolicyStoreError('policy_not_saved', 'no se guardó');
      return toView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async activate(worldId: string, policyId: string, version: number): Promise<PolicyView> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
        worldId,
        `policy:${policyId}`,
      ]);
      const target = await client.query<PolicyRow>(
        `${SELECT_POLICY} WHERE world_id = $1 AND policy_id = $2 AND version = $3 FOR UPDATE`,
        [worldId, policyId, version],
      );
      const row = target.rows[0];
      if (row === undefined) {
        throw new PolicyStoreError('policy_not_found', 'política no encontrada');
      }
      if (row.status === 'active') {
        await client.query('COMMIT');
        return toView(row);
      }
      if (row.status !== 'draft' && row.status !== 'retired') {
        throw new PolicyStoreError('policy_invalid_transition', 'transición de estado inválida');
      }
      await client.query(
        `UPDATE game_policy SET status = 'retired'
          WHERE world_id = $1 AND policy_id = $2 AND status = 'active'`,
        [worldId, policyId],
      );
      const activated = await client.query<PolicyRow>(
        `UPDATE game_policy SET status = 'active'
          WHERE world_id = $1 AND policy_id = $2 AND version = $3
          RETURNING world_id, policy_id, version, status, priority, scope, conditions, actions,
                    effective_from, effective_to, created_by, created_at`,
        [worldId, policyId, version],
      );
      await client.query('COMMIT');
      const activatedRow = activated.rows[0];
      if (activatedRow === undefined) {
        throw new PolicyStoreError('policy_not_saved', 'no se activó');
      }
      return toView(activatedRow);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async list(worldId: string, status?: PolicyStatus): Promise<PolicyView[]> {
    const result =
      status === undefined
        ? await this.#pool.query<PolicyRow>(
            `${SELECT_POLICY} WHERE world_id = $1 ORDER BY policy_id, version DESC`,
            [worldId],
          )
        : await this.#pool.query<PolicyRow>(
            `${SELECT_POLICY} WHERE world_id = $1 AND status = $2 ORDER BY policy_id, version DESC`,
            [worldId, status],
          );
    return result.rows.map(toView);
  }

  async evaluate(
    worldId: string,
    scope: string,
    context: PolicyContext,
    meta?: PolicyDecisionMeta,
  ): Promise<PolicyEvaluationView[]> {
    return this.#evaluate(this.#pool, worldId, scope, context, meta);
  }

  async evaluateWith(
    client: PoolClient,
    worldId: string,
    scope: string,
    context: PolicyContext,
    meta?: PolicyDecisionMeta,
  ): Promise<PolicyEvaluationView[]> {
    return this.#evaluate(client, worldId, scope, context, meta);
  }

  async #evaluate(
    queryable: Pool | PoolClient,
    worldId: string,
    scope: string,
    context: PolicyContext,
    meta?: PolicyDecisionMeta,
  ): Promise<PolicyEvaluationView[]> {
    if (!SCOPE_PATTERN.test(scope)) {
      throw new PolicyStoreError('invalid_scope', 'ámbito inválido');
    }
    const result = await queryable.query<PolicyRow>(
      `${SELECT_POLICY}
        WHERE world_id = $1 AND scope = $2 AND status = 'active'
          AND effective_from <= now()
          AND (effective_to IS NULL OR effective_to > now())
        ORDER BY priority DESC, policy_id`,
      [worldId, scope],
    );
    const policies = result.rows.map((row) => ({
      policyId: row.policy_id,
      version: row.version,
      priority: row.priority,
      definition: {
        conditions: row.conditions as PolicyDefinition['conditions'],
        actions: row.actions as readonly PolicyAction[],
      },
    }));
    const trace = evaluatePolicies(policies, context).map((item) => {
      const source = result.rows.find((row) => row.policy_id === item.policyId);
      return { ...item, priority: source?.priority ?? 0, scope };
    });
    if (meta !== undefined) {
      for (const item of trace) {
        if (!item.matched) continue;
        await queryable.query(
          `INSERT INTO game_policy_decision
             (id, world_id, policy_id, policy_version, scope, decision, reason, context,
              actor_id, operation, correlation_id, tick)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12)`,
          [
            randomUUID(),
            worldId,
            item.policyId,
            item.version,
            scope,
            item.decision,
            item.reason,
            JSON.stringify(context),
            meta.actorId ?? null,
            meta.operation ?? null,
            meta.correlationId ?? null,
            meta.tick ?? null,
          ],
        );
      }
    }
    return trace;
  }
}

/** Aplica el motor de políticas dentro de la transacción económica. */
export class PolicyGate implements PolicyGatePort {
  readonly #store: PolicyStore;

  constructor(store: PolicyStore) {
    this.#store = store;
  }

  async check(client: PoolClient, input: PolicyGateInput): Promise<void> {
    const meta = {
      actorId: input.actorId,
      operation: input.operation,
      ...(input.correlationId === undefined ? {} : { correlationId: input.correlationId }),
      ...(input.tick === undefined ? {} : { tick: input.tick }),
    };
    const trace = await this.#store.evaluateWith(client, input.worldId, input.scope, input.context);
    const decisive = trace.find((item) => item.matched && item.decision !== 'abstain');
    if (decisive?.decision === 'deny') {
      // El rechazo revierte la transacción económica; la traza se escribe en
      // una transacción independiente para que la decisión no desaparezca.
      await this.#store.evaluate(input.worldId, input.scope, input.context, meta);
      throw new EconomyError(
        'policy_denied',
        `política ${decisive.policyId}@${decisive.version}: ${decisive.reason ?? 'denegado'}`,
        403,
      );
    }
    if (trace.some((item) => item.matched)) {
      await this.#store.evaluateWith(client, input.worldId, input.scope, input.context, meta);
    }
  }
}
