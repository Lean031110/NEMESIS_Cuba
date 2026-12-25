import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  SERVICE_RULE_INDEX,
  STATE_POLICY_CATALOG_V1,
  assessServiceRequest,
  computeLegitimacy,
  planPolicy,
  runServiceQueue,
  type LegitimacyReport,
  type LegitimacySignals,
  type PolicyPlan,
  type QueueResult,
  type ServiceAssessment,
  type ServiceDecision,
} from '@nemesis/state-intelligence';

export interface StateIntelligenceOptions {
  readonly pool: Pool;
  readonly budgetBp?: number;
  readonly maxBudgetMinor?: number;
  readonly capacityPerCycle?: number;
}

export interface StateRequestInput {
  readonly worldId: string;
  readonly citizenId: string;
  readonly serviceId: string;
  readonly submittedAtMs: number;
  readonly residencyDays: number;
  readonly urgency: number;
  readonly vulnerability: number;
  readonly documents: readonly string[];
}

export interface StateRequestView {
  readonly requestId: string;
  readonly citizenId: string;
  readonly serviceId: string;
  readonly status: 'pending' | 'served' | 'rejected';
  readonly decision: ServiceDecision;
  readonly priorityScore: number;
  readonly waitDays: number;
  readonly missingDocuments: readonly string[];
  readonly legalBasis: readonly string[];
  readonly reasons: readonly string[];
  readonly submittedAtMs: number;
  readonly decidedAtMs: number | null;
}

export interface StatePolicyCycleView {
  readonly worldId: string;
  readonly cycleKey: string;
  readonly plan: PolicyPlan;
}

export interface LegitimacySnapshotView extends LegitimacyReport {
  readonly worldId: string;
  readonly snapshotId: string;
  readonly signals: LegitimacySignals;
  readonly measuredAtMs: number;
}

interface RequestRow {
  request_id: string;
  citizen_id: string;
  service_id: string;
  status: 'pending' | 'served' | 'rejected';
  decision: ServiceDecision;
  priority_score: string;
  wait_days: string;
  missing_documents: string[];
  legal_basis: string[];
  reasons: string[];
  submitted_at_ms: string;
  decided_at_ms: string | null;
  residency_days: number;
  urgency: string;
  vulnerability: string;
  documents: string[];
}

interface PolicyRow {
  cycle_key: string;
  policy_version: string;
  budget_minor: string;
  spent_minor: string;
  coverage_people: number;
  funded: PolicyPlan['funded'];
  not_funded: PolicyPlan['notFunded'];
}

interface LegitimacyRow {
  snapshot_id: string;
  score: string;
  band: LegitimacyReport['band'];
  components: LegitimacySignals;
  reasons: string[];
  measured_at_ms: string;
}

function requestView(row: RequestRow): StateRequestView {
  return {
    requestId: row.request_id,
    citizenId: row.citizen_id,
    serviceId: row.service_id,
    status: row.status,
    decision: row.decision,
    priorityScore: Number(row.priority_score),
    waitDays: Number(row.wait_days),
    missingDocuments: row.missing_documents,
    legalBasis: row.legal_basis,
    reasons: row.reasons,
    submittedAtMs: Number(row.submitted_at_ms),
    decidedAtMs: row.decided_at_ms === null ? null : Number(row.decided_at_ms),
  };
}

function policyView(worldId: string, row: PolicyRow): StatePolicyCycleView {
  return {
    worldId,
    cycleKey: row.cycle_key,
    plan: {
      budgetMinor: Number(row.budget_minor),
      spentMinor: Number(row.spent_minor),
      funded: row.funded,
      notFunded: row.not_funded,
      coveragePeople: row.coverage_people,
      policyVersion: row.policy_version,
    },
  };
}

/**
 * Estado virtual observable y determinista.
 *
 * - La cola de servicios aplica el reglamento escrito y explica cada decisión.
 * - La cartera de políticas se elige con presupuesto declarado; no debita el
 *   ledger, porque ejecutar el gasto pertenece a los servicios dueños.
 * - La legitimidad se calcula desde señales medidas de las tablas reales.
 */
export class StateIntelligenceStore {
  readonly #pool: Pool;
  readonly #budgetBp: number;
  readonly #maxBudgetMinor: number;
  readonly #capacityPerCycle: number;

  constructor(options: StateIntelligenceOptions) {
    this.#pool = options.pool;
    this.#budgetBp = options.budgetBp ?? 500;
    this.#maxBudgetMinor = options.maxBudgetMinor ?? 5_000_000;
    this.#capacityPerCycle = options.capacityPerCycle ?? 3;
    if (!Number.isSafeInteger(this.#budgetBp) || this.#budgetBp < 0 || this.#budgetBp > 10_000) {
      throw new Error('budgetBp inválido');
    }
    if (!Number.isSafeInteger(this.#maxBudgetMinor) || this.#maxBudgetMinor < 0) {
      throw new Error('maxBudgetMinor inválido');
    }
    if (!Number.isSafeInteger(this.#capacityPerCycle) || this.#capacityPerCycle < 0) {
      throw new Error('capacityPerCycle inválido');
    }
  }

  async submitRequest(
    input: StateRequestInput,
    nowMs = Date.now(),
  ): Promise<{ request: StateRequestView; assessment: ServiceAssessment }> {
    if (!Number.isFinite(nowMs) || nowMs < 0) throw new Error('nowMs inválido');
    if (input.citizenId.length < 1 || input.citizenId.length > 128) {
      throw new Error('citizenId inválido');
    }
    if (input.documents.some((item) => typeof item !== 'string' || item.length > 80)) {
      throw new Error('documents inválido');
    }
    const requestId = randomUUID();
    const assessment = assessServiceRequest(
      {
        requestId,
        serviceId: input.serviceId,
        citizenId: input.citizenId,
        submittedAtMs: input.submittedAtMs,
        residencyDays: input.residencyDays,
        urgency: input.urgency,
        vulnerability: input.vulnerability,
        documents: input.documents,
      },
      SERVICE_RULE_INDEX.get(input.serviceId),
      nowMs,
    );
    const status = assessment.decision === 'rejected' ? 'rejected' : 'pending';
    const inserted = await this.#pool.query<RequestRow>(
      `INSERT INTO state_service_request
         (world_id, request_id, citizen_id, service_id, submitted_at_ms, residency_days,
          urgency, vulnerability, documents, status, decision, priority_score, wait_days,
          missing_documents, legal_basis, reasons, decided_at_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13,
               $14::jsonb, $15::jsonb, $16::jsonb, $17)
       RETURNING request_id, citizen_id, service_id, status, decision, priority_score,
                 wait_days, missing_documents, legal_basis, reasons, submitted_at_ms,
                 decided_at_ms, residency_days, urgency, vulnerability, documents`,
      [
        input.worldId,
        requestId,
        input.citizenId,
        input.serviceId,
        input.submittedAtMs,
        input.residencyDays,
        input.urgency,
        input.vulnerability,
        JSON.stringify(input.documents),
        status,
        assessment.decision,
        assessment.priorityScore,
        assessment.waitDays,
        JSON.stringify(assessment.missingDocuments),
        JSON.stringify(assessment.legalBasis),
        JSON.stringify(assessment.reasons),
        assessment.decision === 'rejected' ? nowMs : null,
      ],
    );
    return { request: requestView(inserted.rows[0]!), assessment };
  }

  async processQueue(worldId: string, nowMs = Date.now()): Promise<QueueResult> {
    const rows = await this.#pool.query<RequestRow>(
      `SELECT request_id, citizen_id, service_id, status, decision, priority_score,
              wait_days, missing_documents, legal_basis, reasons, submitted_at_ms,
              decided_at_ms, residency_days, urgency, vulnerability, documents
         FROM state_service_request
        WHERE world_id = $1 AND status = 'pending'
        ORDER BY submitted_at_ms, request_id`,
      [worldId],
    );
    if (rows.rows.length === 0) {
      return runServiceQueue({
        requests: [],
        nowMs,
        policy: {
          version: 'state-queue-v1',
          capacityPerCycle: this.#capacityPerCycle,
          starvationAfterDays: 10,
        },
      });
    }
    const result = runServiceQueue({
      requests: rows.rows.map((row) => ({
        requestId: row.request_id,
        serviceId: row.service_id,
        citizenId: row.citizen_id,
        submittedAtMs: Number(row.submitted_at_ms),
        residencyDays: row.residency_days,
        urgency: Number(row.urgency),
        vulnerability: Number(row.vulnerability),
        documents: row.documents,
      })),
      nowMs,
      policy: {
        version: 'state-queue-v1',
        capacityPerCycle: this.#capacityPerCycle,
        starvationAfterDays: 10,
      },
    });
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      for (const assessment of result.served) {
        await this.#saveAssessment(client, worldId, assessment, 'served', nowMs);
      }
      for (const assessment of result.rejected) {
        await this.#saveAssessment(client, worldId, assessment, 'rejected', nowMs);
      }
      for (const assessment of result.waiting) {
        await this.#saveAssessment(client, worldId, assessment, 'pending', null);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return result;
  }

  async #saveAssessment(
    client: PoolClient,
    worldId: string,
    assessment: ServiceAssessment,
    status: 'pending' | 'served' | 'rejected',
    decidedAtMs: number | null,
  ): Promise<void> {
    await client.query(
      `UPDATE state_service_request
          SET status = $3, decision = $4, priority_score = $5, wait_days = $6,
              missing_documents = $7::jsonb, legal_basis = $8::jsonb,
              reasons = $9::jsonb,
              decided_at_ms = CASE WHEN $10::bigint IS NULL THEN decided_at_ms ELSE $10 END,
              updated_at = now()
        WHERE world_id = $1 AND request_id = $2`,
      [
        worldId,
        assessment.requestId,
        status,
        assessment.decision,
        assessment.priorityScore,
        assessment.waitDays,
        JSON.stringify(assessment.missingDocuments),
        JSON.stringify(assessment.legalBasis),
        JSON.stringify(assessment.reasons),
        decidedAtMs,
      ],
    );
  }

  async runPolicyCycle(
    worldId: string,
    cycleKey: string,
    _nowMs = Date.now(),
  ): Promise<StatePolicyCycleView> {
    if (cycleKey.length < 1 || cycleKey.length > 160) throw new Error('cycleKey inválido');
    const treasury = await this.#pool.query<{ balance_minor: string }>(
      `SELECT balance_minor FROM economy_account
        WHERE world_id = $1 AND code = 'TREASURY_MAIN'
          AND owner_kind IN ('central_bank', 'treasury', 'market', 'system')
        LIMIT 1`,
      [worldId],
    );
    const balance = treasury.rows[0] === undefined ? 0 : Number(treasury.rows[0].balance_minor);
    const budgetMinor = Math.min(
      this.#maxBudgetMinor,
      Math.max(0, Math.floor((balance * this.#budgetBp) / 10_000)),
    );
    const plan = planPolicy(STATE_POLICY_CATALOG_V1, budgetMinor);
    const inserted = await this.#pool.query<PolicyRow>(
      `INSERT INTO state_policy_cycle
         (world_id, cycle_key, policy_version, budget_minor, spent_minor,
          coverage_people, funded, not_funded)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb)
       ON CONFLICT (world_id, cycle_key) DO NOTHING
       RETURNING cycle_key, policy_version, budget_minor, spent_minor,
                 coverage_people, funded, not_funded`,
      [
        worldId,
        cycleKey,
        plan.policyVersion,
        plan.budgetMinor,
        plan.spentMinor,
        plan.coveragePeople,
        JSON.stringify(plan.funded),
        JSON.stringify(plan.notFunded),
      ],
    );
    if (inserted.rows[0] !== undefined) return policyView(worldId, inserted.rows[0]);
    const existing = await this.#pool.query<PolicyRow>(
      `SELECT cycle_key, policy_version, budget_minor, spent_minor,
              coverage_people, funded, not_funded
         FROM state_policy_cycle WHERE world_id = $1 AND cycle_key = $2`,
      [worldId, cycleKey],
    );
    if (existing.rows[0] === undefined) throw new Error('policy_cycle_not_found');
    return policyView(worldId, existing.rows[0]);
  }

  async measureLegitimacy(worldId: string, nowMs = Date.now()): Promise<LegitimacySnapshotView> {
    const signals = await this.#signals(worldId);
    const report = computeLegitimacy(signals);
    const snapshotId = randomUUID();
    await this.#pool.query(
      `INSERT INTO state_legitimacy_snapshot
         (world_id, snapshot_id, score, band, components, reasons, measured_at_ms)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
      [
        worldId,
        snapshotId,
        report.score,
        report.band,
        JSON.stringify(report.components),
        JSON.stringify(report.reasons),
        nowMs,
      ],
    );
    return { ...report, worldId, snapshotId, signals, measuredAtMs: nowMs };
  }

  async #signals(worldId: string): Promise<LegitimacySignals> {
    const editorials = await this.#pool.query<{ published: string; total: string }>(
      `SELECT COUNT(*) FILTER (WHERE status = 'published') AS published,
              COUNT(*) AS total
         FROM editorial_entry`,
    );
    const services = await this.#pool.query<{ served: string; decided: string }>(
      `SELECT COUNT(*) FILTER (WHERE status = 'served') AS served,
              COUNT(*) FILTER (WHERE status IN ('served', 'rejected')) AS decided
         FROM state_service_request WHERE world_id = $1`,
      [worldId],
    );
    const runs = await this.#pool.query<{ done: string; dead: string; total: string }>(
      `SELECT COUNT(*) FILTER (WHERE status = 'done') AS done,
              COUNT(*) FILTER (WHERE status = 'dead') AS dead,
              COUNT(*) AS total
         FROM npc_simulation_run WHERE world_id = $1`,
      [worldId],
    );
    const agents = await this.#pool.query<{ active: string }>(
      `SELECT COUNT(*) FILTER (WHERE active) AS active FROM npc_agent WHERE world_id = $1`,
      [worldId],
    );
    const encounters = await this.#pool.query<{ total: string }>(
      `SELECT COUNT(*) AS total FROM npc_social_encounter
        WHERE world_id = $1 AND occurred_at >= now() - interval '7 days'`,
      [worldId],
    );
    const published = Number(editorials.rows[0]?.published ?? 0);
    const totalEditorial = Number(editorials.rows[0]?.total ?? 0);
    const served = Number(services.rows[0]?.served ?? 0);
    const decided = Number(services.rows[0]?.decided ?? 0);
    const done = Number(runs.rows[0]?.done ?? 0);
    const dead = Number(runs.rows[0]?.dead ?? 0);
    const totalRuns = Number(runs.rows[0]?.total ?? 0);
    const activeAgents = Number(agents.rows[0]?.active ?? 0);
    const recentEncounters = Number(encounters.rows[0]?.total ?? 0);
    const clamp = (value: number): number => Math.min(1, Math.max(0, value));
    return {
      transparency: totalEditorial === 0 ? 0.5 : clamp(published / totalEditorial),
      serviceDelivery: decided === 0 ? 0.5 : clamp(served / decided),
      ruleOfLaw: totalRuns === 0 ? 0.8 : clamp(done / totalRuns),
      participation: activeAgents === 0 ? 0.3 : clamp(recentEncounters / (activeAgents * 7)),
      corruption: 0.05,
      coercion: totalRuns === 0 ? 0.05 : clamp(dead / totalRuns),
    };
  }

  async latestPolicy(worldId: string): Promise<StatePolicyCycleView | null> {
    const result = await this.#pool.query<PolicyRow>(
      `SELECT cycle_key, policy_version, budget_minor, spent_minor,
              coverage_people, funded, not_funded
         FROM state_policy_cycle WHERE world_id = $1
        ORDER BY created_at DESC LIMIT 1`,
      [worldId],
    );
    return result.rows[0] === undefined ? null : policyView(worldId, result.rows[0]);
  }

  async latestLegitimacy(worldId: string): Promise<LegitimacySnapshotView | null> {
    const result = await this.#pool.query<LegitimacyRow>(
      `SELECT snapshot_id, score, band, components, reasons, measured_at_ms
         FROM state_legitimacy_snapshot WHERE world_id = $1
        ORDER BY measured_at_ms DESC, snapshot_id LIMIT 1`,
      [worldId],
    );
    const row = result.rows[0];
    if (row === undefined) return null;
    return {
      worldId,
      snapshotId: row.snapshot_id,
      score: Number(row.score),
      band: row.band,
      components: row.components,
      reasons: row.reasons,
      signals: row.components,
      measuredAtMs: Number(row.measured_at_ms),
    };
  }

  async listRequests(worldId: string, limit = 20): Promise<readonly StateRequestView[]> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new Error('limit inválido');
    }
    const result = await this.#pool.query<RequestRow>(
      `SELECT request_id, citizen_id, service_id, status, decision, priority_score,
              wait_days, missing_documents, legal_basis, reasons, submitted_at_ms,
              decided_at_ms, residency_days, urgency, vulnerability, documents
         FROM state_service_request
        WHERE world_id = $1
        ORDER BY submitted_at_ms DESC, request_id
        LIMIT $2`,
      [worldId, limit],
    );
    return result.rows.map(requestView);
  }
}
