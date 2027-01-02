import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  EconomyError,
  validateJournal,
  type AccountView,
  type JournalDraft,
} from '@nemesis/economy';

export interface NpcWalletView {
  readonly worldId: string;
  readonly npcId: string;
  readonly currency: 'CUP';
  readonly balanceMinor: number;
}

export interface NpcWageView {
  readonly npcId: string;
  readonly day: string;
  readonly amountMinor: number;
  readonly balanceMinor: number;
  readonly journalId: string;
  readonly replayed: boolean;
}

export interface NpcPurchaseView {
  readonly purchaseId: string;
  readonly npcId: string;
  readonly productId: string;
  readonly units: number;
  readonly unitPriceMinor: number;
  readonly totalMinor: number;
  readonly balanceMinor: number;
  readonly journalId: string;
  readonly replayed: boolean;
}

export interface NpcEmploymentView {
  readonly employmentId: string;
  readonly npcId: string;
  readonly jobId: string;
  readonly companyId: string;
  readonly profession: string;
  readonly wageMinor: number;
  readonly status: string;
}

export interface NpcEconomyOptions {
  readonly pool: Pool;
  readonly ruleSet?: string;
  readonly initialStipendMinor?: number;
  readonly dailyWageMinor?: number;
  readonly foodThresholdUnits?: number;
}

/**
 * Puestos individuales del barrio. Se crean en el catálogo de economía nacional
 * y se ocupan sólo cuando ese catálogo ya fue sembrado; en un mundo sin
 * `economy_job` la vinculación es un no-op y el NPC conserva el estipendio.
 */
const NPC_JOB_ASSIGNMENTS: Readonly<Record<string, string>> = Object.freeze({
  'npc-marta-bodega': 'job-barrio-bodega',
  'npc-ernesto-escuela': 'job-barrio-escuela',
  'npc-yolanda-consultorio': 'job-barrio-consultorio',
  'npc-nena-parque': 'job-barrio-parque',
});

interface AccountRow {
  id: string;
  currency: 'CUP' | 'NEM' | 'CUP-R';
  balance_minor: string | number;
  allow_negative: boolean;
  code: string;
  owner_kind: string;
  owner_id: string;
}

interface NpcProvisionRow {
  product_id: string;
  units: string | number;
  unit_price_minor: string | number;
}

function asInt(value: string | number, label: string): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error(`${label} no es un entero seguro`);
  return parsed;
}

function walletCode(npcId: string): string {
  const normalized = npcId.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  return `NPC_WALLET_${normalized}`.slice(0, 64);
}

function accountView(
  row: AccountRow,
): AccountView & { code: string; ownerKind: string; ownerId: string } {
  return {
    id: row.id,
    currency: row.currency,
    balanceMinor: asInt(row.balance_minor, 'balance_minor'),
    allowNegative: row.allow_negative,
    code: row.code,
    ownerKind: row.owner_kind,
    ownerId: row.owner_id,
  };
}

/**
 * Economía NPC mínima pero real: cartera CUP en el ledger, estipendio inicial,
 * salario diario desde Tesorería y compra de provisiones al mercado estatal.
 *
 * Cada operación es UNA transacción y usa `validateJournal`; los triggers
 * diferidos del ledger vuelven a comprobar cuadre y saldo. No hay saldos
 * editados a mano ni tablas de dinero paralelas.
 */
export class NpcEconomyStore {
  readonly #pool: Pool;
  readonly #ruleSet: string;
  readonly #initialStipendMinor: number;
  readonly #dailyWageMinor: number;
  readonly #foodThresholdUnits: number;

  constructor(options: NpcEconomyOptions) {
    this.#pool = options.pool;
    this.#ruleSet = options.ruleSet ?? 'npc-economy-v1';
    this.#initialStipendMinor = options.initialStipendMinor ?? 5_000;
    this.#dailyWageMinor = options.dailyWageMinor ?? 1_500;
    this.#foodThresholdUnits = options.foodThresholdUnits ?? 2;
  }

  async ensureWorld(worldId: string): Promise<number> {
    const agents = await this.#pool.query<{ npc_id: string }>(
      `SELECT npc_id FROM npc_agent WHERE world_id = $1 AND active ORDER BY npc_id`,
      [worldId],
    );
    let created = 0;
    for (const agent of agents.rows) {
      const wallet = await this.ensureNpc(worldId, agent.npc_id);
      if (wallet !== null) created += 1;
    }
    await this.ensureEmployment(worldId);
    return created;
  }

  /**
   * Vincula NPC del barrio con puestos de `economy_job` y deja `filled`
   * calculado desde las filas reales de empleo. Es idempotente y no crea
   * puestos: si el catálogo nacional no fue sembrado, no hace nada.
   */
  async ensureEmployment(worldId: string): Promise<number> {
    return this.#withTransaction(async (client) => {
      let created = 0;
      for (const [npcId, jobId] of Object.entries(NPC_JOB_ASSIGNMENTS)) {
        // El bloqueo del puesto serializa dos workers que intentan ocupar la
        // última plaza. Sin él ambos podrían leer el mismo `filled` y superar
        // `positions` con dos inserciones distintas.
        const job = await client.query<{ positions: string | number }>(
          `SELECT positions
             FROM economy_job
            WHERE world_id = $1 AND job_id = $2 AND status <> 'closed'
            FOR UPDATE`,
          [worldId, jobId],
        );
        const jobRow = job.rows[0];
        if (jobRow === undefined) continue;
        const used = await client.query<{ used: string | number }>(
          `SELECT COALESCE(SUM(positions), 0) AS used
             FROM economy_employment
            WHERE world_id = $1 AND job_id = $2 AND status = 'active'`,
          [worldId, jobId],
        );
        if (
          asInt(used.rows[0]?.used ?? 0, 'employment.used') >=
          asInt(jobRow.positions, 'job.positions')
        ) {
          await client.query(
            `UPDATE economy_job
                SET filled = $3::int,
                    status = CASE WHEN $3::int >= positions THEN 'filled' ELSE 'open' END,
                    updated_at = now()
              WHERE world_id = $1 AND job_id = $2 AND status <> 'closed'`,
            [worldId, jobId, asInt(jobRow.positions, 'job.positions')],
          );
          continue;
        }
        const inserted = await client.query(
          `INSERT INTO economy_employment
             (world_id, employment_id, job_id, worker_kind, worker_id, positions,
              wage_minor, status)
           SELECT $1, $2, $3, 'npc', $4, 1, job.wage_minor, 'active'
             FROM economy_job job
            WHERE job.world_id = $1 AND job.job_id = $3 AND job.status <> 'closed'
              AND (
                SELECT COALESCE(SUM(employment.positions), 0)
                  FROM economy_employment employment
                 WHERE employment.world_id = $1 AND employment.job_id = $3
                   AND employment.status = 'active'
              ) < job.positions
           ON CONFLICT (world_id, job_id, worker_kind, worker_id) DO NOTHING`,
          [worldId, randomUUID(), jobId, npcId],
        );
        created += inserted.rowCount ?? 0;
        await client.query(
          `UPDATE economy_job job
              SET filled = stats.used,
                  status = CASE WHEN stats.used >= job.positions THEN 'filled' ELSE 'open' END,
                  updated_at = now()
             FROM (
               SELECT COALESCE(SUM(positions), 0)::int AS used
                 FROM economy_employment
                WHERE world_id = $1 AND job_id = $2 AND status = 'active'
             ) stats
            WHERE job.world_id = $1 AND job.job_id = $2 AND job.status <> 'closed'`,
          [worldId, jobId],
        );
      }
      return created;
    });
  }

  async listEmployment(worldId: string, npcId?: string): Promise<NpcEmploymentView[]> {
    const result = await this.#pool.query<{
      employment_id: string;
      worker_id: string;
      job_id: string;
      company_id: string;
      profession: string;
      wage_minor: string | number;
      status: string;
    }>(
      `SELECT employment.employment_id, employment.worker_id, employment.job_id,
              job.company_id, job.profession, employment.wage_minor, employment.status
         FROM economy_employment employment
         JOIN economy_job job
           ON job.world_id = employment.world_id AND job.job_id = employment.job_id
        WHERE employment.world_id = $1 AND employment.worker_kind = 'npc'
          AND ($2::text IS NULL OR employment.worker_id = $2)
        ORDER BY employment.worker_id, employment.job_id`,
      [worldId, npcId ?? null],
    );
    return result.rows.map((row) => ({
      employmentId: row.employment_id,
      npcId: row.worker_id,
      jobId: row.job_id,
      companyId: row.company_id,
      profession: row.profession,
      wageMinor: asInt(row.wage_minor, 'wage_minor'),
      status: row.status,
    }));
  }

  async ensureNpc(worldId: string, npcId: string): Promise<NpcWalletView | null> {
    return this.#withTransaction(async (client) => {
      if (!(await this.#bootstrapped(client, worldId))) return null;
      return this.#ensureNpcTx(client, worldId, npcId);
    });
  }

  async getWallet(worldId: string, npcId: string): Promise<NpcWalletView | null> {
    const result = await this.#pool.query<AccountRow>(
      `SELECT * FROM economy_account
        WHERE world_id = $1 AND owner_kind = 'npc' AND owner_id = $2
          AND kind = 'wallet' AND currency = 'CUP'
        LIMIT 1`,
      [worldId, npcId],
    );
    const row = result.rows[0];
    if (row === undefined) return null;
    return {
      worldId,
      npcId,
      currency: 'CUP',
      balanceMinor: asInt(row.balance_minor, 'balance_minor'),
    };
  }

  /** Paga una sola vez por NPC y día. La clave del diario es estable. */
  async payDailyWages(worldId: string, day: string): Promise<readonly NpcWageView[]> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('día inválido');
    const agents = await this.#pool.query<{ npc_id: string }>(
      `SELECT agent.npc_id
         FROM npc_agent agent
        WHERE agent.world_id = $1 AND agent.active
          AND NOT EXISTS (
            SELECT 1 FROM economy_employment employment
             WHERE employment.world_id = agent.world_id
               AND employment.worker_kind = 'npc'
               AND employment.worker_id = agent.npc_id
               AND employment.status = 'active'
          )
        ORDER BY agent.npc_id`,
      [worldId],
    );
    const paid: NpcWageView[] = [];
    for (const agent of agents.rows) {
      const view = await this.#withTransaction(async (client) => {
        if (!(await this.#bootstrapped(client, worldId))) return null;
        await this.#ensureNpcTx(client, worldId, agent.npc_id);
        const profile = await client.query<{ last_wage_day: string | null }>(
          `SELECT last_wage_day::text FROM npc_economy_profile
            WHERE world_id = $1 AND npc_id = $2 FOR UPDATE`,
          [worldId, agent.npc_id],
        );
        const last = profile.rows[0]?.last_wage_day ?? null;
        if (last !== null && last >= day) return null;
        if (this.#dailyWageMinor <= 0) return null;
        const wallet = await this.#npcWallet(client, worldId, agent.npc_id);
        const treasury = await this.#systemAccount(client, worldId, 'TREASURY_MAIN');
        const journalId = await this.#postJournal(
          client,
          worldId,
          {
            operation: 'npc.wage',
            ruleSet: this.#ruleSet,
            actorId: agent.npc_id,
            idempotencyKey: `npc:wage:${worldId}:${agent.npc_id}:${day}`,
            memo: `salario NPC ${day}`,
            lines: [
              { accountId: treasury.id, amountMinor: -this.#dailyWageMinor },
              { accountId: wallet.id, amountMinor: this.#dailyWageMinor },
            ],
          },
          [treasury, wallet],
        );
        await client.query(
          `UPDATE npc_economy_profile
              SET last_wage_day = $3::date, updated_at = now()
            WHERE world_id = $1 AND npc_id = $2`,
          [worldId, agent.npc_id, day],
        );
        const refreshed = await this.#npcWallet(client, worldId, agent.npc_id);
        return {
          npcId: agent.npc_id,
          day,
          amountMinor: this.#dailyWageMinor,
          balanceMinor: refreshed.balanceMinor,
          journalId,
          replayed: false,
        } satisfies NpcWageView;
      });
      if (view !== null) paid.push(view);
    }
    return paid;
  }

  /** Compra para todos los NPC activos, una sola vez por ciclo. */
  async buyProvisionsForWorld(
    worldId: string,
    cycleKey: string,
  ): Promise<readonly NpcPurchaseView[]> {
    const agents = await this.#pool.query<{ npc_id: string }>(
      `SELECT npc_id FROM npc_agent WHERE world_id = $1 AND active ORDER BY npc_id`,
      [worldId],
    );
    const purchases: NpcPurchaseView[] = [];
    for (const agent of agents.rows) {
      const product = await this.#pool.query<{ product_id: string }>(
        `SELECT product_id FROM npc_provision
          WHERE world_id = $1 AND npc_id = $2
          ORDER BY units, product_id LIMIT 1`,
        [worldId, agent.npc_id],
      );
      const view = await this.buyProvisions(
        worldId,
        agent.npc_id,
        product.rows[0]?.product_id ?? 'pan',
        cycleKey,
      );
      if (view !== null) purchases.push(view);
    }
    return purchases;
  }

  /**
   * Compra una unidad de provisión cuando el stock total está por debajo del
   * umbral. El pago va de la cartera NPC al mercado estatal; la provisión y el
   * asiento se confirman en la misma transacción.
   */
  async buyProvisions(
    worldId: string,
    npcId: string,
    productId: string,
    cycleKey: string,
  ): Promise<NpcPurchaseView | null> {
    return this.#withTransaction(async (client) =>
      this.#buyProvisionsTx(client, worldId, npcId, productId, cycleKey),
    );
  }

  /**
   * Variante para ejecutar dentro de la transacción de una acción NPC. El
   * comprador no abre otra transacción ni puede confirmar por separado.
   */
  async buyProvisionsInTransaction(
    client: PoolClient,
    worldId: string,
    npcId: string,
    productId: string,
    cycleKey: string,
  ): Promise<NpcPurchaseView | null> {
    return this.#buyProvisionsTx(client, worldId, npcId, productId, cycleKey);
  }

  async #buyProvisionsTx(
    client: PoolClient,
    worldId: string,
    npcId: string,
    productId: string,
    cycleKey: string,
  ): Promise<NpcPurchaseView | null> {
    if (!(await this.#bootstrapped(client, worldId))) return null;
    await this.#ensureNpcTx(client, worldId, npcId);
    // La cartera queda bloqueada por #ensureNpcTx; recién ahora es seguro
    // decidir si otro worker ya compró para este mismo ciclo.
    const existing = await client.query<{ purchase_id: string }>(
      `SELECT purchase_id FROM npc_purchase
        WHERE world_id = $1 AND idempotency_key = $2`,
      [worldId, `npc:buy:${worldId}:${npcId}:${cycleKey}`],
    );
    if (existing.rows[0] !== undefined) return null;
    const total = await client.query<{ units: string }>(
      `SELECT COALESCE(SUM(units), 0) AS units FROM npc_provision
        WHERE world_id = $1 AND npc_id = $2`,
      [worldId, npcId],
    );
    if (asInt(total.rows[0]?.units ?? 0, 'provision units') >= this.#foodThresholdUnits) {
      return null;
    }
    const provision = await client.query<NpcProvisionRow>(
      `SELECT product_id, units, unit_price_minor FROM npc_provision
        WHERE world_id = $1 AND npc_id = $2 AND product_id = $3
        FOR UPDATE`,
      [worldId, npcId, productId],
    );
    const price = asInt(provision.rows[0]?.unit_price_minor ?? 1_500, 'unit_price_minor');
    const wallet = await this.#npcWallet(client, worldId, npcId);
    if (wallet.balanceMinor < price) return null;
    const market = await this.#systemAccount(client, worldId, 'STATE_MARKET_MAIN');
    const journalId = await this.#postJournal(
      client,
      worldId,
      {
        operation: 'npc.provision_buy',
        ruleSet: this.#ruleSet,
        actorId: npcId,
        idempotencyKey: `npc:buy:${worldId}:${npcId}:${cycleKey}`,
        memo: `compra de ${productId} por NPC`,
        lines: [
          { accountId: wallet.id, amountMinor: -price },
          { accountId: market.id, amountMinor: price },
        ],
      },
      [wallet, market],
    );
    const purchaseId = randomUUID();
    const purchase = await client.query<{ purchase_id: string }>(
      `INSERT INTO npc_purchase
         (world_id, purchase_id, npc_id, product_id, units, unit_price_minor,
          total_minor, idempotency_key, journal_id)
       VALUES ($1, $2, $3, $4, 1, $5, $5, $6, $7)
       ON CONFLICT (world_id, idempotency_key) DO NOTHING
       RETURNING purchase_id`,
      [
        worldId,
        purchaseId,
        npcId,
        productId,
        price,
        `npc:buy:${worldId}:${npcId}:${cycleKey}`,
        journalId,
      ],
    );
    if (purchase.rows[0] === undefined) return null;
    await client.query(
      `INSERT INTO npc_provision (world_id, npc_id, product_id, units, unit_price_minor)
       VALUES ($1, $2, $3, 1, $4)
       ON CONFLICT (world_id, npc_id, product_id) DO UPDATE
         SET units = npc_provision.units + 1, updated_at = now()`,
      [worldId, npcId, productId, price],
    );
    const refreshed = await this.#npcWallet(client, worldId, npcId);
    return {
      purchaseId,
      npcId,
      productId,
      units: 1,
      unitPriceMinor: price,
      totalMinor: price,
      balanceMinor: refreshed.balanceMinor,
      journalId,
      replayed: false,
    } satisfies NpcPurchaseView;
  }

  async #ensureNpcTx(client: PoolClient, worldId: string, npcId: string): Promise<NpcWalletView> {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO economy_account
         (world_id, id, book_code, code, kind, owner_kind, owner_id, currency, allow_negative)
       VALUES ($1, $2, 'BANK_CUP', $3, 'wallet', 'npc', $4, 'CUP', false)
       ON CONFLICT (world_id, book_code, owner_kind, owner_id, currency)
         WHERE kind = 'wallet' DO NOTHING
       RETURNING id`,
      [worldId, randomUUID(), walletCode(npcId), npcId],
    );
    await client.query(
      `INSERT INTO npc_economy_profile (world_id, npc_id, daily_wage_minor)
       VALUES ($1, $2, $3)
       ON CONFLICT (world_id, npc_id) DO NOTHING`,
      [worldId, npcId, this.#dailyWageMinor],
    );
    const wallet = await this.#npcWallet(client, worldId, npcId);
    if (inserted.rows[0] !== undefined && this.#initialStipendMinor > 0) {
      const treasury = await this.#systemAccount(client, worldId, 'TREASURY_MAIN');
      if (treasury.balanceMinor >= this.#initialStipendMinor) {
        await this.#postJournal(
          client,
          worldId,
          {
            operation: 'npc.stipend',
            ruleSet: this.#ruleSet,
            actorId: npcId,
            idempotencyKey: `npc:stipend:${worldId}:${npcId}`,
            memo: 'estipendio inicial NPC (TEST_ONLY)',
            lines: [
              { accountId: treasury.id, amountMinor: -this.#initialStipendMinor },
              { accountId: wallet.id, amountMinor: this.#initialStipendMinor },
            ],
          },
          [treasury, wallet],
        );
      }
    }
    const refreshed = await this.#npcWallet(client, worldId, npcId);
    return {
      worldId,
      npcId,
      currency: 'CUP',
      balanceMinor: refreshed.balanceMinor,
    };
  }

  async #npcWallet(
    client: PoolClient,
    worldId: string,
    npcId: string,
  ): Promise<AccountView & { code: string; ownerKind: string; ownerId: string }> {
    const row = await client.query<AccountRow>(
      `SELECT * FROM economy_account
        WHERE world_id = $1 AND owner_kind = 'npc' AND owner_id = $2
          AND kind = 'wallet' AND currency = 'CUP'
        FOR UPDATE`,
      [worldId, npcId],
    );
    const account = row.rows[0];
    if (account === undefined) throw new Error('npc_wallet_not_found');
    return accountView(account);
  }

  async #systemAccount(
    client: PoolClient,
    worldId: string,
    code: string,
  ): Promise<AccountView & { code: string; ownerKind: string; ownerId: string }> {
    const row = await client.query<AccountRow>(
      `SELECT * FROM economy_account
        WHERE world_id = $1 AND code = $2
          AND owner_kind IN ('central_bank', 'treasury', 'market', 'system')
          AND kind <> 'wallet'
        FOR UPDATE`,
      [worldId, code],
    );
    const account = row.rows[0];
    if (account === undefined) throw new Error(`system_account_not_found:${code}`);
    return accountView(account);
  }

  async #postJournal(
    client: PoolClient,
    worldId: string,
    draft: JournalDraft,
    accounts: readonly (AccountView & { code: string; ownerKind: string; ownerId: string })[],
  ): Promise<string> {
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM economy_journal
        WHERE world_id = $1 AND actor_id = $2 AND idempotency_key = $3`,
      [worldId, draft.actorId, draft.idempotencyKey],
    );
    if (existing.rows[0] !== undefined) return existing.rows[0].id;

    const map = new Map<string, AccountView>(
      accounts.map((account) => [account.id, account] as const),
    );
    const validated = validateJournal(draft, map);
    const journalId = randomUUID();
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO economy_journal
         (world_id, id, idempotency_key, operation, rule_set, actor_id, memo)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (world_id, actor_id, idempotency_key) DO NOTHING
       RETURNING id`,
      [
        worldId,
        journalId,
        draft.idempotencyKey,
        draft.operation,
        draft.ruleSet,
        draft.actorId,
        draft.memo ?? '',
      ],
    );
    const insertedId = inserted.rows[0]?.id;
    if (insertedId === undefined) {
      const raced = await client.query<{ id: string }>(
        `SELECT id FROM economy_journal
          WHERE world_id = $1 AND actor_id = $2 AND idempotency_key = $3`,
        [worldId, draft.actorId, draft.idempotencyKey],
      );
      const racedId = raced.rows[0]?.id;
      if (racedId === undefined) throw new Error('journal_idempotency_race');
      return racedId;
    }
    for (const line of validated.lines) {
      await client.query(
        `INSERT INTO economy_posting
           (world_id, journal_id, line_no, account_id, currency, amount_minor, memo)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          worldId,
          journalId,
          line.lineNo,
          line.accountId,
          validated.currency,
          line.amountMinor,
          line.memo ?? '',
        ],
      );
    }
    for (const [accountId, resulting] of [...validated.resultingBalances.entries()].sort(
      ([a], [b]) => (a < b ? -1 : 1),
    )) {
      const account = map.get(accountId);
      if (account === undefined) throw new EconomyError('account_not_found', 'cuenta ausente', 500);
      const delta = resulting - account.balanceMinor;
      if (delta === 0) continue;
      const updated = await client.query(
        `UPDATE economy_account
            SET balance_minor = balance_minor + $3, version = version + 1, updated_at = now()
          WHERE world_id = $1 AND id = $2 AND (allow_negative OR balance_minor + $3 >= 0)
          RETURNING id`,
        [worldId, accountId, delta],
      );
      if (updated.rowCount !== 1) {
        throw new EconomyError('insufficient_funds', `cuenta ${accountId} sin fondos`);
      }
    }
    return insertedId;
  }

  async #bootstrapped(client: PoolClient, worldId: string): Promise<boolean> {
    const row = await client.query(`SELECT 1 FROM economy_world_bootstrap WHERE world_id = $1`, [
      worldId,
    ]);
    return row.rowCount === 1;
  }

  async #withTransaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
