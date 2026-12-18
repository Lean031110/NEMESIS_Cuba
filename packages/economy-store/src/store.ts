import { debitInventory } from './inventory.js';
/**
 * Implementación autoritativa del servicio económico sobre PostgreSQL.
 *
 * Invariantes de ejecución:
 *  - Cada operación mutadora es UNA transacción: bloqueo de cuentas en orden
 *    estable (por id) con `FOR UPDATE`, validación pura (`validateJournal`),
 *    inserción del diario y sus asientos, actualización de saldos con guarda
 *    (`allow_negative OR balance + delta >= 0`) y registro de la operación
 *    idempotente. Si cualquier paso falla, no queda nada a medias.
 *  - El trigger diferido `economy_posting_balanced` repite en la base la
 *    invariante de cuadre por divisa; el CHECK de cuenta repite el no-negativo.
 *  - El `replayed` de una respuesta guardada se reconstruye; jamás se
 *    re-ejecuta el efecto.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { NotificationEventPort } from '@nemesis/notifications';
import type { PolicyGate } from './policy.js';
import {
  EconomyError,
  ECONOMY_RULE_SET_V0,
  assertRuleSetAllowed,
  ruleSetChecksum,
  type EconomyNodeEnv,
  type EconomyRuleSet,
  INSTITUTIONS,
  BOOKS,
  SYSTEM_ACCOUNTS,
  characterAccountCode,
  walletBookFor,
  assertRateWithinBand,
  planHousingTransfer,
  mulBp,
  planRestock,
  planListing,
  planPurchase,
  planStatePurchase,
  quoteCadeca as quoteCadecaPure,
  rateViewFromRules,
  remainingDailyAllowance,
  transferWithinLimits,
  validateJournal,
  type AccountView,
  type JournalDraft,
  type PostingLine,
} from '@nemesis/economy';
import type {
  AdminAdjustmentRequest,
  AdminAdjustmentView,
  AdminOverview,
  CadecaConversionView,
  CadecaConvertRequest,
  CadecaQuoteView,
  CadecaRatePublic,
  EconomyService,
  EconomyWalletView,
  HousingRequest,
  HousingTransferView,
  JournalTrace,
  JournalTraceLine,
  RevolicoBuyRequest,
  RevolicoCancelRequest,
  RevolicoListRequest,
  RevolicoListingView,
  RevolicoSaleView,
  StateBuyRequest,
  StatePurchaseView,
  StateProductView,
  TransferRequest,
  TransferView,
} from './types.js';

interface AccountRow {
  world_id: string;
  id: string;
  book_code: string;
  code: string;
  kind: string;
  owner_kind: string;
  owner_id: string;
  currency: 'CUP' | 'NEM' | 'CUP-R';
  balance_minor: string | number;
  allow_negative: boolean;
}

function asSafeInt(value: string | number, label: string): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`${label} no es un entero seguro: ${String(value)}`);
  }
  return parsed;
}

function accountViewOf(
  row: AccountRow,
): AccountView & { code: string; ownerKind: string; ownerId: string } {
  return {
    id: row.id,
    currency: row.currency,
    balanceMinor: asSafeInt(row.balance_minor, 'balance_minor'),
    allowNegative: row.allow_negative,
    code: row.code,
    ownerKind: row.owner_kind,
    ownerId: row.owner_id,
  };
}

/** Saldos de las tres carteras de un personaje, leídos directamente. */
function emptyBalances(): { CUP: number; NEM: number; 'CUP-R': number } {
  return { CUP: 0, NEM: 0, 'CUP-R': 0 };
}

function hashRequest(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex');
}

const ID_HASH_FORMAT = 'economy-v1';

// A quote identifier binds the user's confirmation, never a source of prices.
function cadecaQuoteId(
  worldId: string,
  quote: ReturnType<typeof quoteCadecaPure>,
  expiresAtMs = quote.expiresAtMs,
): string {
  return `${expiresAtMs}:${hashRequest([worldId, quote.nemMinor, quote.rateVersion, quote.rateMinor, quote.spreadBp, quote.feeCuprMinor, quote.netCuprMinor, expiresAtMs])}`;
}
function operationHash(operation: string, payload: unknown): string {
  return hashRequest({ format: ID_HASH_FORMAT, operation, payload });
}

export interface EconomyStoreOptions {
  readonly pool: Pool;
  readonly ruleSet?: EconomyRuleSet;
  /** Si se informa, la regla se valida contra la política del entorno. */
  readonly nodeEnv?: EconomyNodeEnv;
  /** Solo staging: autorización explícita para reglas TEST_ONLY. */
  readonly allowTestOnly?: boolean;
  /** Políticas activas que deben permitir la operación antes de confirmarla. */
  readonly policyGate?: PolicyGate;
  /** Puerto durable de notificaciones; ausente en pruebas unitarias. */
  readonly notifications?: NotificationEventPort;
}

export class EconomyStore implements EconomyService {
  readonly #pool: Pool;
  readonly #rules: EconomyRuleSet;
  readonly #policyGate: PolicyGate | undefined;
  readonly #notifications: NotificationEventPort | undefined;

  constructor(options: EconomyStoreOptions) {
    this.#pool = options.pool;
    this.#rules = options.ruleSet ?? ECONOMY_RULE_SET_V0;
    this.#policyGate = options.policyGate;
    this.#notifications = options.notifications;
    if (options.nodeEnv !== undefined) {
      assertRuleSetAllowed(this.#rules, {
        nodeEnv: options.nodeEnv,
        allowTestOnly: options.allowTestOnly === true,
      });
    }
  }

  get rules(): EconomyRuleSet {
    return this.#rules;
  }

  async #publishNotification(
    client: PoolClient,
    worldId: string,
    draft: {
      eventType: string;
      actorId: string;
      aggregateId: string;
      dedupeKey: string;
      payload: Record<string, unknown>;
    },
  ): Promise<void> {
    if (this.#notifications === undefined) return;
    await this.#notifications.publish(client, { worldId, ...draft });
  }

  /** Staging: comprobar el mundo preparado sin sembrar cuentas ni reparar datos. */
  async verifyBootstrap(worldId: string): Promise<void> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      if (!(await this.#hasCompatibleBootstrap(client, worldId)))
        throw new Error('Mundo sin inicialización económica');
      await this.#assertBootstrapIntegrity(client, worldId);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #hasCompatibleBootstrap(client: PoolClient, worldId: string): Promise<boolean> {
    const marker = await client.query(
      `SELECT rule_set, rule_version, checksum FROM economy_world_bootstrap WHERE world_id = $1`,
      [worldId],
    );
    const existing = marker.rows[0] as
      { rule_set: string; rule_version: number; checksum: string } | undefined;
    if (existing !== undefined) {
      const expected = ruleSetChecksum(this.#rules);
      if (
        existing.rule_set !== this.#rules.ruleSet ||
        existing.rule_version !== this.#rules.version ||
        existing.checksum !== expected
      ) {
        throw new EconomyError(
          'rule_set_mismatch',
          'el mundo fue inicializado con otra versión o checksum de regla',
          409,
        );
      }
      return true;
    }
    return false;
  }

  async bootstrap(worldId: string): Promise<void> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await this.#bootstrapTx(client, worldId);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Arranque idempotente: instituciones, libros, cuentas de sistema, emisión
   *  inicial de Tesorería, flotante del mercado estatal, catálogo, regla y
   *  tasa CADECA v1. Todas las escrituras son ON CONFLICT DO NOTHING o
   *  diarios con clave idempotente fija. */
  async #bootstrapTx(client: PoolClient, worldId: string): Promise<void> {
    // Serializa arranques concurrentes del mismo mundo. El lock es de la
    // transacción: si el bootstrap falla, no deja marca ni datos parciales.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `world:bootstrap:${worldId}`,
    ]);
    if (await this.#hasCompatibleBootstrap(client, worldId)) {
      // Un mundo arrancado con una versión anterior puede no tener las
      // cuentas de sistema añadidas después (p. ej. TRADE_ESCROW). Se
      // completan de forma idempotente antes de validar la integridad.
      await this.#ensureSystemAccounts(client, worldId);
      await this.#assertBootstrapIntegrity(client, worldId);
      return;
    }

    // On first bootstrap, a migrated catalog can predate a custom ruleset.
    // Never silently adopt a different price or overwrite an existing market.
    const defaults = new Map(ECONOMY_RULE_SET_V0.stateMarket.products.map((p) => [p.productId, p]));
    const customized = this.#rules.stateMarket.products.filter((product) => {
      const base = defaults.get(product.productId);
      return product.priceMinor !== base?.priceMinor || product.maxPerBuyer !== base?.maxPerBuyer;
    });
    if (customized.length) {
      const present = await client.query<{
        product_id: string;
        price_minor: string;
        max_per_buyer: number;
      }>(
        'SELECT product_id,price_minor,max_per_buyer FROM economy_state_product WHERE world_id=$1 AND product_id=ANY($2::text[]) FOR SHARE',
        [worldId, customized.map((p) => p.productId)],
      );
      for (const row of present.rows) {
        const p = customized.find((p) => p.productId === row.product_id)!;
        const base = defaults.get(p.productId);
        if (
          (p.priceMinor !== base?.priceMinor && p.priceMinor !== Number(row.price_minor)) ||
          (p.maxPerBuyer !== base?.maxPerBuyer && p.maxPerBuyer !== row.max_per_buyer)
        )
          throw new EconomyError(
            'rule_set_mismatch',
            'El precio o límite configurado contradice el catálogo persistido',
            409,
          );
      }
    }

    for (const institution of INSTITUTIONS) {
      await client.query(
        `INSERT INTO economy_institution (world_id, code, institution_type, display_name)
         VALUES ($1, $2, $3, $4) ON CONFLICT (world_id, code) DO NOTHING`,
        [worldId, institution.code, institution.institutionType, institution.displayName],
      );
    }
    for (const book of BOOKS) {
      await client.query(
        `INSERT INTO economy_ledger_book (world_id, book_code, institution_code, currency)
         VALUES ($1, $2, $3, $4) ON CONFLICT (world_id, book_code) DO NOTHING`,
        [worldId, book.bookCode, book.institutionCode, book.currency],
      );
    }
    await this.#ensureSystemAccounts(client, worldId);

    // Regla versionada y tasa inicial de CADECA.
    await client.query(
      `INSERT INTO economy_rule_set (rule_set, version, status, params, description)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (rule_set, version) DO NOTHING`,
      [
        this.#rules.ruleSet,
        this.#rules.version,
        this.#rules.status,
        JSON.stringify(this.#rules),
        'regla TEST_ONLY del núcleo económico (doc 44: ECON-001/003/004 PENDING)',
      ],
    );
    await client.query(
      `INSERT INTO economy_cadeca_rate
         (world_id, rate_version, rate_minor, spread_bp, band_bp, min_nem, max_nem, daily_cap_nem, quote_ttl_ms, decided_by, status)
       VALUES ($1, 1, $2, $3, $4, $5, $6, $7, $8, 'auto', 'active')
       ON CONFLICT (world_id, rate_version) DO NOTHING`,
      [
        worldId,
        this.#rules.cadeca.rateMinor,
        this.#rules.cadeca.spreadBp,
        this.#rules.cadeca.bandBp,
        this.#rules.cadeca.minNem,
        this.#rules.cadeca.maxNem,
        this.#rules.cadeca.dailyCapNem,
        this.#rules.cadeca.quoteTtlMs,
      ],
    );

    // Catálogo del mercado estatal.
    for (const product of this.#rules.stateMarket.products) {
      await client.query(
        `INSERT INTO economy_state_product
           (world_id, product_id, display_name, category, unit, price_minor, stock_units, restock_units, max_per_buyer)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (world_id, product_id) DO NOTHING`,
        [
          worldId,
          product.productId,
          product.displayName,
          product.category,
          product.unit,
          product.priceMinor,
          product.stockUnits,
          product.restockUnits,
          product.maxPerBuyer,
        ],
      );
    }

    // Emisión inicial: Tesorería y flotante del mercado estatal. La clave del
    // diario es fija: un reintento no duplica la emisión.
    await this.#postBootstrapJournal(
      client,
      worldId,
      'bootstrap:treasury:initial',
      [
        {
          accountCode: 'SYSTEM_CUP_ISSUER',
          bookCode: 'BCN_CUP_CLEARING',
          amountMinor: -this.#rules.bootstrap.treasuryInitialMinor,
        },
        {
          accountCode: 'TREASURY_MAIN',
          bookCode: 'TREASURY_CUP',
          amountMinor: this.#rules.bootstrap.treasuryInitialMinor,
        },
      ],
      'emisión inicial de caja fiscal',
    );
    await this.#postBootstrapJournal(
      client,
      worldId,
      'bootstrap:state-market:float',
      [
        {
          accountCode: 'SYSTEM_CUP_ISSUER',
          bookCode: 'BCN_CUP_CLEARING',
          amountMinor: -this.#rules.bootstrap.stateMarketFloatMinor,
        },
        {
          accountCode: 'STATE_MARKET_MAIN',
          bookCode: 'BANK_CUP',
          amountMinor: this.#rules.bootstrap.stateMarketFloatMinor,
        },
      ],
      'flotante inicial del mercado estatal',
    );

    await client.query(
      `INSERT INTO economy_world_bootstrap (world_id, rule_set, rule_version, checksum)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (world_id) DO UPDATE
         SET rule_set = EXCLUDED.rule_set,
             rule_version = EXCLUDED.rule_version,
             checksum = EXCLUDED.checksum,
             completed_at = now()`,
      [worldId, this.#rules.ruleSet, this.#rules.version, ruleSetChecksum(this.#rules)],
    );
  }

  /** Inserta cuentas de sistema ausentes sin tocar las existentes. */
  async #ensureSystemAccounts(client: PoolClient, worldId: string): Promise<void> {
    for (const account of SYSTEM_ACCOUNTS) {
      await client.query(
        `INSERT INTO economy_account (world_id, id, book_code, code, kind, owner_kind, owner_id, currency, allow_negative)
         SELECT $1, $2, $3, $4, $5, $6, $7, b.currency, $8
           FROM economy_ledger_book b
          WHERE b.world_id = $1 AND b.book_code = $3
         ON CONFLICT (world_id, book_code, code) WHERE owner_kind <> 'character' DO NOTHING`,
        [
          worldId,
          randomUUID(),
          account.bookCode,
          account.code,
          account.kind,
          account.ownerKind,
          account.ownerId,
          account.allowNegative,
        ],
      );
    }
  }

  /** Comprueba que la marca de bootstrap no oculta datos faltantes o corruptos. */
  async #assertBootstrapIntegrity(client: PoolClient, worldId: string): Promise<void> {
    const row = await client.query(
      `SELECT
         (SELECT count(*)::int FROM economy_institution WHERE world_id = $1) AS institutions,
         (SELECT count(*)::int FROM economy_ledger_book WHERE world_id = $1) AS books,
         (SELECT count(*)::int FROM economy_account
           WHERE world_id = $1 AND kind <> 'wallet') AS accounts,
         (SELECT count(*)::int FROM economy_cadeca_rate
           WHERE world_id = $1 AND status = 'active') AS rates`,
      [worldId],
    );
    const counts = row.rows[0] as {
      institutions: number;
      books: number;
      accounts: number;
      rates: number;
    };
    if (
      counts.institutions < INSTITUTIONS.length ||
      counts.books < BOOKS.length ||
      counts.accounts < SYSTEM_ACCOUNTS.length ||
      counts.rates < 1
    ) {
      throw new EconomyError(
        'bootstrap_corrupt',
        'el mundo está marcado como inicializado pero faltan instituciones, libros, cuentas o tasa',
        500,
      );
    }
  }

  async #postBootstrapJournal(
    client: PoolClient,
    worldId: string,
    idempotencyKey: string,
    lines: readonly { accountCode: string; bookCode: string; amountMinor: number }[],
    memo: string,
  ): Promise<void> {
    const existing = await client.query(
      `SELECT id FROM economy_journal WHERE world_id = $1 AND idempotency_key = $2`,
      [worldId, idempotencyKey],
    );
    if (existing.rowCount !== null && existing.rowCount > 0) {
      return;
    }
    const accounts: (AccountView & { code: string; ownerKind: string; ownerId: string })[] = [];
    for (const line of lines) {
      const row = await client.query(
        `SELECT * FROM economy_account WHERE world_id = $1 AND book_code = $2 AND code = $3 FOR UPDATE`,
        [worldId, line.bookCode, line.accountCode],
      );
      const account = row.rows[0] as AccountRow | undefined;
      if (account === undefined) {
        throw new EconomyError(
          'account_not_found',
          `cuenta de sistema ${line.accountCode} ausente`,
          500,
        );
      }
      accounts.push(accountViewOf(account));
    }
    const draft: JournalDraft = {
      operation: 'economy.bootstrap',
      ruleSet: this.#rules.ruleSet,
      actorId: 'system-bootstrap',
      idempotencyKey,
      memo,
      lines: lines.map((line, index) => ({
        accountId: accounts[index]?.id ?? '',
        amountMinor: line.amountMinor,
      })),
    };
    await this.#postValidatedJournal(
      client,
      worldId,
      draft,
      new Map(accounts.map((a) => [a.id, a])),
    );
  }

  /** Publica un diario ya validado: filas + saldos guardados. */
  async #postValidatedJournal(
    client: PoolClient,
    worldId: string,
    draft: JournalDraft,
    accounts: ReadonlyMap<string, AccountView>,
    preValidated?: ReturnType<typeof validateJournal>,
  ): Promise<string> {
    const validated = preValidated ?? validateJournal(draft, accounts);
    const journalId = randomUUID();
    await client.query(
      `INSERT INTO economy_journal (world_id, id, idempotency_key, operation, rule_set, actor_id, memo)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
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
    for (const line of validated.lines) {
      await client.query(
        `INSERT INTO economy_posting (world_id, journal_id, line_no, account_id, currency, amount_minor, memo)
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
      const account = accounts.get(accountId);
      if (account === undefined) {
        throw new EconomyError(
          'account_not_found',
          `cuenta ${accountId} ausente al aplicar saldo`,
          500,
        );
      }
      const delta = resulting - account.balanceMinor;
      if (delta === 0) {
        continue;
      }
      const updated = await client.query(
        `UPDATE economy_account
         SET balance_minor = balance_minor + $3, version = version + 1, updated_at = now()
         WHERE world_id = $1 AND id = $2 AND (allow_negative OR balance_minor + $3 >= 0)
         RETURNING balance_minor`,
        [worldId, accountId, delta],
      );
      const row = updated.rows[0] as { balance_minor: string | number } | undefined;
      if (row === undefined) {
        throw new EconomyError('insufficient_funds', `cuenta ${accountId} no admite el movimiento`);
      }
    }
    return journalId;
  }

  /**
   * Advisory lock transaccional por personaje: serializa las operaciones del
   * mismo actor ANTES del chequeo de idempotencia. Se adquieren en orden
   * lexicográfico estable, así dos operaciones cruzadas (A→B y B→A) no
   * pueden interbloquearse. Una carrera con la misma clave idempotente queda
   * reducida a: primera gana, segunda reproduce el recibo guardado.
   */
  async #lockActors(
    client: PoolClient,
    worldId: string,
    actorIds: readonly string[],
  ): Promise<void> {
    const unique = [...new Set(actorIds)].filter((id) => id.length > 0).sort();
    for (const actorId of unique) {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `${worldId}:actor:${actorId}`,
      ]);
    }
  }

  /** Lectura consistente y sin efectos: exige un mundo ya inicializado. */
  async #assertBootstrapped(client: PoolClient, worldId: string): Promise<void> {
    const marker = await client.query(
      `SELECT rule_set, rule_version, checksum FROM economy_world_bootstrap WHERE world_id = $1`,
      [worldId],
    );
    const row = marker.rows[0] as
      { rule_set: string; rule_version: number; checksum: string } | undefined;
    if (row === undefined) {
      throw new EconomyError(
        'world_not_bootstrapped',
        'el mundo no está inicializado; ejecute bootstrap antes de leer',
        503,
      );
    }
    if (
      row.rule_set !== this.#rules.ruleSet ||
      row.rule_version !== this.#rules.version ||
      row.checksum !== ruleSetChecksum(this.#rules)
    ) {
      throw new EconomyError(
        'rule_set_mismatch',
        'el mundo fue inicializado con otra versión o checksum de regla',
        409,
      );
    }
  }

  async #readWorld<T>(worldId: string, run: (client: PoolClient) => Promise<T>): Promise<T> {
    return this.#withReadTransaction(async (client) => {
      await this.#assertBootstrapped(client, worldId);
      return run(client);
    });
  }

  async #withReadTransaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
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

  /** Bloquea y devuelve cuentas por id en orden estable. */
  async #lockAccounts(
    client: PoolClient,
    worldId: string,
    accountIds: readonly string[],
  ): Promise<Map<string, AccountView & { code: string; ownerKind: string; ownerId: string }>> {
    const unique = [...new Set(accountIds)].sort();
    const map = new Map<
      string,
      AccountView & { code: string; ownerKind: string; ownerId: string }
    >();
    if (unique.length === 0) {
      return map;
    }
    const rows = await client.query(
      `SELECT * FROM economy_account WHERE world_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE`,
      [worldId, unique],
    );
    for (const row of rows.rows as AccountRow[]) {
      map.set(row.id, accountViewOf(row));
    }
    if (map.size !== unique.length) {
      throw new EconomyError('account_not_found', 'cuenta requerida ausente');
    }
    return map;
  }

  async #findAccount(
    client: PoolClient,
    worldId: string,
    ownerKind: string,
    ownerId: string,
    currency: 'CUP' | 'NEM' | 'CUP-R',
  ): Promise<AccountView & { code: string; ownerKind: string; ownerId: string }> {
    const row = await client.query(
      `SELECT * FROM economy_account
       WHERE world_id = $1 AND owner_kind = $2 AND owner_id = $3 AND currency = $4 AND kind = 'wallet'
       LIMIT 1`,
      [worldId, ownerKind, ownerId, currency],
    );
    const account = row.rows[0] as AccountRow | undefined;
    if (account === undefined) {
      throw new EconomyError('account_not_found', `sin cartera ${currency} para ${ownerId}`);
    }
    return accountViewOf(account);
  }

  /** Crea (si faltan) las tres carteras del personaje y aplica la beca. */
  async #ensureCharacterTx(
    client: PoolClient,
    worldId: string,
    characterId: string,
  ): Promise<Map<string, AccountView & { code: string; ownerKind: string; ownerId: string }>> {
    await this.#bootstrapTx(client, worldId);
    const currencies = ['CUP', 'NEM', 'CUP-R'] as const;
    const accounts = new Map<
      string,
      AccountView & { code: string; ownerKind: string; ownerId: string }
    >();
    let createdCup = false;
    for (const currency of currencies) {
      const bookCode = walletBookFor(currency);
      const code = characterAccountCode(currency);
      const inserted = await client.query(
        `INSERT INTO economy_account (world_id, id, book_code, code, kind, owner_kind, owner_id, currency, allow_negative)
         VALUES ($1, $2, $3, $4, 'wallet', 'character', $5,
                 (SELECT currency FROM economy_ledger_book WHERE world_id = $1 AND book_code = $3), false)
         ON CONFLICT (world_id, book_code, owner_kind, owner_id, currency) WHERE kind = 'wallet' DO NOTHING
         RETURNING id`,
        [worldId, randomUUID(), bookCode, code, characterId],
      );
      const idRow = inserted.rows[0] as { id: string } | undefined;
      if (idRow !== undefined && currency === 'CUP') {
        createdCup = true;
      }
    }
    for (const currency of currencies) {
      const account = await this.#findAccount(client, worldId, 'character', characterId, currency);
      accounts.set(account.id, account);
    }
    if (createdCup && this.#rules.welcome.enabled && this.#rules.welcome.cupMinor > 0) {
      const issuer = await this.#findSystemAccount(client, worldId, 'SYSTEM_CUP_ISSUER');
      const wallet = await this.#findAccount(client, worldId, 'character', characterId, 'CUP');
      const map = new Map<string, AccountView>([
        [issuer.id, issuer],
        [wallet.id, wallet],
      ]);
      await this.#postValidatedJournal(
        client,
        worldId,
        {
          operation: 'economy.welcome_grant',
          ruleSet: this.#rules.ruleSet,
          actorId: characterId,
          idempotencyKey: `welcome:${worldId}:${characterId}`,
          memo: 'beca única de bienvenida (TEST_ONLY)',
          lines: [
            { accountId: issuer.id, amountMinor: -this.#rules.welcome.cupMinor },
            { accountId: wallet.id, amountMinor: this.#rules.welcome.cupMinor },
          ],
        },
        map,
      );
      const refreshed = await this.#lockAccounts(client, worldId, [issuer.id, wallet.id]);
      refreshed.forEach((value, key) => accounts.set(key, value));
    }
    return accounts;
  }

  async #walletBalances(
    client: PoolClient,
    worldId: string,
    characterId: string,
  ): Promise<{ CUP: number; NEM: number; 'CUP-R': number }> {
    const balances = emptyBalances();
    for (const currency of ['CUP', 'NEM', 'CUP-R'] as const) {
      // Una cartera ausente tras el aprovisionamiento es corrupción, no un
      // saldo cero. Los errores de conexión/SQL tampoco se ocultan (P1-04).
      const wallet = await this.#findAccount(client, worldId, 'character', characterId, currency);
      balances[currency] = wallet.balanceMinor;
    }
    return balances;
  }

  async #findSystemAccount(
    client: PoolClient,
    worldId: string,
    code: string,
  ): Promise<AccountView & { code: string; ownerKind: string; ownerId: string }> {
    const row = await client.query(
      `SELECT * FROM economy_account WHERE world_id = $1 AND code = $2 AND owner_kind IN ('central_bank', 'treasury', 'market', 'system') AND kind <> 'wallet' LIMIT 1`,
      [worldId, code],
    );
    const account = row.rows[0] as AccountRow | undefined;
    if (account === undefined) {
      throw new EconomyError('account_not_found', `cuenta de sistema ${code} ausente`, 500);
    }
    return accountViewOf(account);
  }

  async #checkIdempotency<T extends object>(
    client: PoolClient,
    worldId: string,
    actorId: string,
    idempotencyKey: string,
    operation: string,
    payload: unknown,
  ): Promise<{ replay: (T & { replayed: boolean }) | null; hash: string }> {
    const hash = operationHash(operation, payload);
    const existing = await client.query(
      `SELECT request_hash, result FROM economy_operation
       WHERE world_id = $1 AND actor_id = $2 AND idempotency_key = $3`,
      [worldId, actorId, idempotencyKey],
    );
    const row = existing.rows[0] as { request_hash: string; result: unknown } | undefined;
    if (row !== undefined) {
      if (row.request_hash !== hash) {
        throw new EconomyError('idempotency_conflict', 'misma clave con otro contenido', 409);
      }
      const stored = row.result as T & { replayed?: boolean };
      return { replay: { ...stored, replayed: true }, hash };
    }
    return { replay: null, hash };
  }

  async #storeOperation(
    client: PoolClient,
    worldId: string,
    actorId: string,
    idempotencyKey: string,
    hash: string,
    result: object,
  ): Promise<void> {
    await client.query(
      `INSERT INTO economy_operation (world_id, actor_id, idempotency_key, request_hash, result)
       VALUES ($1, $2, $3, $4, $5)`,
      [worldId, actorId, idempotencyKey, hash, JSON.stringify(result)],
    );
  }

  async #transferCountToday(
    client: PoolClient,
    worldId: string,
    characterId: string,
  ): Promise<number> {
    const row = await client.query(
      `SELECT count(*)::int AS n FROM economy_journal
       WHERE world_id = $1 AND actor_id = $2 AND operation = 'economy.transfer'
         AND created_at >= date_trunc('day', now() AT TIME ZONE 'utc')`,
      [worldId, characterId],
    );
    return (row.rows[0] as { n: number }).n;
  }

  async #cadecaConvertedToday(
    client: PoolClient,
    worldId: string,
    characterId: string,
  ): Promise<number> {
    const row = await client.query(
      `SELECT COALESCE(sum(c.nem_minor), 0)::bigint AS total FROM economy_cadeca_conversion c
       JOIN economy_account a ON a.world_id = c.world_id AND a.id = c.account_id
       WHERE c.world_id = $1 AND a.owner_id = $2
         AND c.created_at >= date_trunc('day', now() AT TIME ZONE 'utc')`,
      [worldId, characterId],
    );
    return asSafeInt((row.rows[0] as { total: string | number }).total, 'nem hoy');
  }

  async getWallet(worldId: string, characterId: string): Promise<EconomyWalletView> {
    return this.#withTransaction(async (client) => {
      await this.#ensureCharacterTx(client, worldId, characterId);
      const balances = await this.#walletBalances(client, worldId, characterId);
      return { worldId, characterId, balances };
    });
  }

  async transfer(request: TransferRequest): Promise<TransferView> {
    const { worldId, characterId, toCharacterId, amountMinor, idempotencyKey } = request;
    if (characterId === toCharacterId) {
      throw new EconomyError('transfer_to_self', 'el emisor y el receptor son la misma persona');
    }
    if (!transferWithinLimits(amountMinor, this.#rules.transfer)) {
      throw new EconomyError(
        'transfer_amount_out_of_range',
        'importe fuera del rango permitido (SOCIAL-001)',
      );
    }
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, [characterId, toCharacterId]);
      const idem = await this.#checkIdempotency<TransferView>(
        client,
        worldId,
        characterId,
        idempotencyKey,
        'economy.transfer',
        { toCharacterId, amountMinor },
      );
      if (idem.replay !== null) {
        return idem.replay;
      }
      await this.#policyGate?.check(client, {
        worldId,
        scope: 'economy.transfer',
        context: { amountMinor, fromCharacterId: characterId, toCharacterId },
        actorId: characterId,
        operation: 'economy.transfer',
        correlationId: idempotencyKey,
      });
      await this.#ensureCharacterTx(client, worldId, toCharacterId);
      const from = await this.#findAccount(client, worldId, 'character', characterId, 'CUP');
      const to = await this.#findAccount(client, worldId, 'character', toCharacterId, 'CUP');
      const count = await this.#transferCountToday(client, worldId, characterId);
      if (count >= this.#rules.transfer.maxPerDay) {
        throw new EconomyError(
          'transfer_limit_exceeded',
          'límite diario de transferencias alcanzado',
        );
      }
      const locked = await this.#lockAccounts(client, worldId, [from.id, to.id]);
      const commission =
        this.#rules.transfer.commissionBp > 0
          ? mulBp(amountMinor, this.#rules.transfer.commissionBp, 'floor')
          : 0;
      const lines: PostingLine[] = [
        { accountId: from.id, amountMinor: -amountMinor },
        { accountId: to.id, amountMinor: amountMinor - commission },
      ];
      if (commission > 0) {
        const market = await this.#findSystemAccount(client, worldId, 'STATE_MARKET_MAIN');
        locked.set(market.id, market);
        lines.push({ accountId: market.id, amountMinor: commission });
      }
      const draft: JournalDraft = {
        operation: 'economy.transfer',
        ruleSet: this.#rules.ruleSet,
        actorId: characterId,
        idempotencyKey: `${idempotencyKey}:journal`,
        memo: `transferencia a ${toCharacterId}`,
        lines,
      };
      const journalId = await this.#postValidatedJournal(client, worldId, draft, locked);
      const balances = await this.#walletBalances(client, worldId, characterId);
      const view: TransferView = {
        journalId,
        amountMinor,
        balances,
        replayed: false,
      };
      await this.#storeOperation(client, worldId, characterId, idempotencyKey, idem.hash, view);
      await this.#publishNotification(client, worldId, {
        eventType: 'economy.transfer.posted',
        actorId: characterId,
        aggregateId: journalId,
        dedupeKey: `economy-transfer:${journalId}`,
        payload: { journalId, fromCharacterId: characterId, toCharacterId, amountMinor },
      });
      return view;
    });
  }

  /**
   * Acredita una recompensa desde la emisión. Es una faucet explícita y
   * auditada: el asiento siempre tiene contrapartida en SYSTEM_CUP_ISSUER.
   * La clave de idempotencia la decide el dominio que otorga la recompensa.
   */
  async grantReward(request: {
    worldId: string;
    characterId: string;
    amountMinor: number;
    idempotencyKey: string;
    reason: string;
  }): Promise<{
    journalId: string;
    amountMinor: number;
    balances: { CUP: number; NEM: number; 'CUP-R': number };
    replayed: boolean;
  }> {
    const { worldId, characterId, amountMinor, idempotencyKey, reason } = request;
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new EconomyError('invalid_amount', 'la recompensa debe ser un entero positivo');
    }
    if (idempotencyKey.length === 0 || idempotencyKey.length > 160) {
      throw new EconomyError('invalid_idempotency_key', 'clave de idempotencia inválida');
    }
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, [characterId]);
      const idem = await this.#checkIdempotency<{
        journalId: string;
        amountMinor: number;
        balances: { CUP: number; NEM: number; 'CUP-R': number };
        replayed: boolean;
      }>(client, worldId, characterId, idempotencyKey, 'economy.reward', {
        amountMinor,
        reason,
      });
      if (idem.replay !== null) {
        return idem.replay;
      }
      await this.#ensureCharacterTx(client, worldId, characterId);
      const issuer = await this.#findSystemAccount(client, worldId, 'SYSTEM_CUP_ISSUER');
      const wallet = await this.#findAccount(client, worldId, 'character', characterId, 'CUP');
      const locked = await this.#lockAccounts(client, worldId, [issuer.id, wallet.id]);
      const journalId = await this.#postValidatedJournal(
        client,
        worldId,
        {
          operation: 'economy.reward',
          ruleSet: this.#rules.ruleSet,
          actorId: characterId,
          idempotencyKey: `${idempotencyKey}:journal`,
          memo: `recompensa: ${reason}`,
          lines: [
            { accountId: issuer.id, amountMinor: -amountMinor },
            { accountId: wallet.id, amountMinor },
          ],
        },
        locked,
      );
      const balances = await this.#walletBalances(client, worldId, characterId);
      const view = { journalId, amountMinor, balances, replayed: false };
      await this.#storeOperation(client, worldId, characterId, idempotencyKey, idem.hash, view);
      return view;
    });
  }

  async getCadecaRate(worldId: string): Promise<CadecaRatePublic> {
    const client = await this.#pool.connect();
    try {
      await this.#assertBootstrapped(client, worldId);
      const row = await client.query(
        `SELECT rate_version, rate_minor, spread_bp, min_nem, max_nem, daily_cap_nem, quote_ttl_ms
         FROM economy_cadeca_rate WHERE world_id = $1 AND status = 'active'
         ORDER BY rate_version DESC LIMIT 1`,
        [worldId],
      );
      const rate = row.rows[0] as
        | {
            rate_version: number;
            rate_minor: string | number;
            spread_bp: number;
            min_nem: number;
            max_nem: number;
            daily_cap_nem: number;
            quote_ttl_ms: string | number;
          }
        | undefined;
      if (rate === undefined) {
        throw new EconomyError('cadeca_disabled', 'sin tasa activa', 503);
      }
      return {
        rateVersion: rate.rate_version,
        rateMinor: asSafeInt(rate.rate_minor, 'rate_minor'),
        spreadBp: rate.spread_bp,
        minNem: rate.min_nem,
        maxNem: rate.max_nem,
        dailyCapNem: rate.daily_cap_nem,
        quoteTtlMs: asSafeInt(rate.quote_ttl_ms, 'quote_ttl_ms'),
      };
    } finally {
      client.release();
    }
  }

  /**
   * Presión de precios observada (bp) para la revisión de CADECA. Usa las
   * observaciones reales del mercado estatal frente al precio de catálogo;
   * sin datos devuelve 0, nunca una aleatoriedad descontrolada.
   */
  async getMarketPressureBp(worldId: string): Promise<number> {
    return this.#readWorld(worldId, async (client) => {
      const row = await client.query(
        `SELECT COALESCE(round(avg(
           (o.avg_price_minor::numeric / NULLIF(p.price_minor, 0) - 1) * 10_000
         )), 0)::int AS bp
         FROM economy_market_observation o
         JOIN economy_state_product p
           ON p.world_id = o.world_id AND p.product_id = o.product_id
         WHERE o.world_id = $1 AND o.channel = 'state'
           AND o.recorded_at >= now() - interval '7 days'`,
        [worldId],
      );
      return (row.rows[0] as { bp: number }).bp;
    });
  }

  async quoteCadeca(worldId: string, nem: number, nowMs: number): Promise<CadecaQuoteView> {
    const client = await this.#pool.connect();
    try {
      await this.#assertBootstrapped(client, worldId);
      const rateRow = await client.query(
        `SELECT rate_version, rate_minor, spread_bp, band_bp, min_nem, max_nem, daily_cap_nem, quote_ttl_ms
         FROM economy_cadeca_rate WHERE world_id = $1 AND status = 'active'
         ORDER BY rate_version DESC LIMIT 1`,
        [worldId],
      );
      const rate = rateRow.rows[0] as
        | {
            rate_version: number;
            rate_minor: string | number;
            spread_bp: number;
            band_bp: number;
            min_nem: number;
            max_nem: number;
            daily_cap_nem: number;
            quote_ttl_ms: string | number;
          }
        | undefined;
      if (rate === undefined) {
        throw new EconomyError('cadeca_disabled', 'sin tasa activa', 503);
      }
      const view = rateViewFromRules(
        {
          rateMinor: asSafeInt(rate.rate_minor, 'rate_minor'),
          spreadBp: rate.spread_bp,
          bandBp: rate.band_bp,
          minNem: rate.min_nem,
          maxNem: rate.max_nem,
          dailyCapNem: rate.daily_cap_nem,
          quoteTtlMs: asSafeInt(rate.quote_ttl_ms, 'quote_ttl_ms'),
        },
        rate.rate_version,
      );
      const quote = quoteCadecaPure(nem, view, nowMs);
      const full: CadecaQuoteView = {
        quoteId: cadecaQuoteId(worldId, quote),
        ...quote,
        minNem: view.minNem,
        maxNem: view.maxNem,
        dailyCapNem: view.dailyCapNem,
        quoteTtlMs: view.quoteTtlMs,
      };
      return full;
    } finally {
      client.release();
    }
  }

  async convertCadeca(request: CadecaConvertRequest, nowMs: number): Promise<CadecaConversionView> {
    const { worldId, characterId, nem, idempotencyKey } = request;
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, [characterId]);
      const idem = await this.#checkIdempotency<CadecaConversionView>(
        client,
        worldId,
        characterId,
        idempotencyKey,
        'economy.cadeca.convert',
        request.quoteId !== undefined ? { nem, quoteId: request.quoteId } : { nem },
      );
      if (idem.replay !== null) {
        return idem.replay;
      }
      await this.#policyGate?.check(client, {
        worldId,
        scope: 'economy.cadeca.convert',
        context: { nem },
        actorId: characterId,
        operation: 'economy.cadeca.convert',
        correlationId: idempotencyKey,
      });
      await this.#ensureCharacterTx(client, worldId, characterId);
      const rateRow = await client.query(
        `SELECT rate_version, rate_minor, spread_bp, band_bp, min_nem, max_nem, daily_cap_nem, quote_ttl_ms
         FROM economy_cadeca_rate WHERE world_id = $1 AND status = 'active'
         ORDER BY rate_version DESC LIMIT 1 FOR UPDATE`,
        [worldId],
      );
      const rate = rateRow.rows[0] as
        | {
            rate_version: number;
            rate_minor: string | number;
            spread_bp: number;
            band_bp: number;
            min_nem: number;
            max_nem: number;
            daily_cap_nem: number;
            quote_ttl_ms: string | number;
          }
        | undefined;
      if (rate === undefined) {
        throw new EconomyError('cadeca_disabled', 'sin tasa activa', 503);
      }
      const view = {
        rateVersion: rate.rate_version,
        rateMinor: asSafeInt(rate.rate_minor, 'rate_minor'),
        spreadBp: rate.spread_bp,
        bandBp: rate.band_bp,
        minNem: rate.min_nem,
        maxNem: rate.max_nem,
        dailyCapNem: rate.daily_cap_nem,
        quoteTtlMs: asSafeInt(rate.quote_ttl_ms, 'quote_ttl_ms'),
      };
      const quote = quoteCadecaPure(nem, view, nowMs);
      if (request.quoteId !== undefined) {
        const expiresAtMs = Number(request.quoteId.split(':', 1)[0]);
        if (
          !Number.isSafeInteger(expiresAtMs) ||
          expiresAtMs < nowMs ||
          expiresAtMs > quote.expiresAtMs ||
          request.quoteId !== cadecaQuoteId(worldId, quote, expiresAtMs)
        )
          throw new EconomyError('cadeca_rate_expired', 'Vuelve a cotizar antes de confirmar.');
      }
      const convertedToday = await this.#cadecaConvertedToday(client, worldId, characterId);
      const remaining = remainingDailyAllowance(convertedToday, view);
      if (nem > remaining) {
        throw new EconomyError(
          'cadeca_daily_cap_exceeded',
          `tope diario restante ${remaining} NEM`,
        );
      }
      const nemIssuer = await this.#findSystemAccount(client, worldId, 'SYSTEM_NEM_ISSUER');
      const cuprIssuer = await this.#findSystemAccount(client, worldId, 'SYSTEM_CUPR_ISSUER');
      const nemWallet = await this.#findAccount(client, worldId, 'character', characterId, 'NEM');
      const cuprWallet = await this.#findAccount(
        client,
        worldId,
        'character',
        characterId,
        'CUP-R',
      );
      const locked = await this.#lockAccounts(client, worldId, [
        nemIssuer.id,
        nemWallet.id,
        cuprIssuer.id,
        cuprWallet.id,
      ]);
      // Libro NEM: la cartera pierde NEM que vuelven a la emisión.
      const nemJournal = await this.#postValidatedJournal(
        client,
        worldId,
        {
          operation: 'economy.cadeca.convert.nem',
          ruleSet: this.#rules.ruleSet,
          actorId: characterId,
          idempotencyKey: `${idempotencyKey}:nem`,
          memo: `CADECA retira ${nem} NEM`,
          lines: [
            { accountId: nemWallet.id, amountMinor: -nem },
            { accountId: nemIssuer.id, amountMinor: nem },
          ],
        },
        locked,
      );
      // Libro CUP-R: la Tesorería emite CUP-R neto de spread.
      const cuprJournal = await this.#postValidatedJournal(
        client,
        worldId,
        {
          operation: 'economy.cadeca.convert.cupr',
          ruleSet: this.#rules.ruleSet,
          actorId: characterId,
          idempotencyKey: `${idempotencyKey}:cupr`,
          memo: `CADECA emite ${quote.netCuprMinor} CUP-R (spread ${quote.feeCuprMinor})`,
          lines: [
            { accountId: cuprIssuer.id, amountMinor: -quote.netCuprMinor },
            { accountId: cuprWallet.id, amountMinor: quote.netCuprMinor },
          ],
        },
        locked,
      );
      const conversionId = randomUUID();
      await client.query(
        `INSERT INTO economy_cadeca_conversion
           (world_id, id, account_id, journal_id, rate_version, nem_minor, gross_cupr_minor, fee_cupr_minor, net_cupr_minor)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          worldId,
          conversionId,
          cuprWallet.id,
          cuprJournal,
          quote.rateVersion,
          nem,
          quote.grossCuprMinor,
          quote.feeCuprMinor,
          quote.netCuprMinor,
        ],
      );
      const refreshed = await this.#walletBalances(client, worldId, characterId);
      const result: CadecaConversionView = {
        conversionId,
        nemMinor: nem,
        netCuprMinor: quote.netCuprMinor,
        feeCuprMinor: quote.feeCuprMinor,
        rateVersion: quote.rateVersion,
        balances: refreshed,
        replayed: false,
      };
      void nemJournal;
      await this.#storeOperation(client, worldId, characterId, idempotencyKey, idem.hash, result);
      await this.#publishNotification(client, worldId, {
        eventType: 'economy.conversion.confirmed',
        actorId: characterId,
        aggregateId: conversionId,
        dedupeKey: `economy-conversion:${conversionId}`,
        payload: {
          conversionId,
          characterId,
          nemMinor: result.nemMinor,
          netCuprMinor: result.netCuprMinor,
          feeCuprMinor: result.feeCuprMinor,
        },
      });
      return result;
    });
  }

  async listStateProducts(worldId: string): Promise<readonly StateProductView[]> {
    const client = await this.#pool.connect();
    try {
      await this.#assertBootstrapped(client, worldId);
      const rows = await client.query(
        `SELECT product_id, display_name, category, unit, price_minor, stock_units, restock_units, max_per_buyer, active
         FROM economy_state_product WHERE world_id = $1 ORDER BY product_id`,
        [worldId],
      );
      return (rows.rows as Record<string, unknown>[]).map((row) => ({
        productId: row['product_id'] as string,
        displayName: row['display_name'] as string,
        category: row['category'] as string,
        unit: row['unit'] as string,
        priceMinor: asSafeInt(row['price_minor'] as string | number, 'price_minor'),
        stockUnits: asSafeInt(row['stock_units'] as string | number, 'stock_units'),
        restockUnits: asSafeInt(row['restock_units'] as string | number, 'restock_units'),
        maxPerBuyer: row['max_per_buyer'] as number,
        active: row['active'] as boolean,
      }));
    } finally {
      client.release();
    }
  }

  async buyStateProduct(request: StateBuyRequest): Promise<StatePurchaseView> {
    const { worldId, characterId, productId, units, idempotencyKey } = request;
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, [characterId]);
      const idem = await this.#checkIdempotency<StatePurchaseView>(
        client,
        worldId,
        characterId,
        idempotencyKey,
        'economy.state_market.buy',
        { productId, units },
      );
      if (idem.replay !== null) {
        return idem.replay;
      }
      await this.#policyGate?.check(client, {
        worldId,
        scope: 'economy.state_market.buy',
        context: { productId, units },
        actorId: characterId,
        operation: 'economy.state_market.buy',
        correlationId: idempotencyKey,
      });
      await this.#ensureCharacterTx(client, worldId, characterId);
      const productRow = await client.query(
        `SELECT * FROM economy_state_product WHERE world_id = $1 AND product_id = $2 FOR UPDATE`,
        [worldId, productId],
      );
      const product = productRow.rows[0] as
        | {
            product_id: string;
            price_minor: string | number;
            stock_units: string | number;
            max_per_buyer: number;
            active: boolean;
            display_name: string;
          }
        | undefined;
      if (product === undefined) {
        throw new EconomyError('product_not_found', `producto ${productId} inexistente`);
      }
      const plan = planStatePurchase(
        {
          productId: product.product_id,
          priceMinor: asSafeInt(product.price_minor, 'price_minor'),
          stockUnits: asSafeInt(product.stock_units, 'stock_units'),
          maxPerBuyer: product.max_per_buyer,
          active: product.active,
        },
        units,
        this.#rules.stateMarket,
      );
      const wallet = await this.#findAccount(client, worldId, 'character', characterId, 'CUP');
      const market = await this.#findSystemAccount(client, worldId, 'STATE_MARKET_MAIN');
      const treasury = await this.#findSystemAccount(client, worldId, 'TREASURY_TAXES_INCOME');
      const locked = await this.#lockAccounts(client, worldId, [wallet.id, market.id, treasury.id]);
      const journalId = await this.#postValidatedJournal(
        client,
        worldId,
        {
          operation: 'economy.state_market.buy',
          ruleSet: this.#rules.ruleSet,
          actorId: characterId,
          idempotencyKey: `${idempotencyKey}:journal`,
          memo: `compra estatal ${units}×${productId}`,
          lines: [
            { accountId: wallet.id, amountMinor: -plan.totalMinor },
            { accountId: market.id, amountMinor: plan.grossMinor },
            { accountId: treasury.id, amountMinor: plan.taxMinor },
          ],
        },
        locked,
      );
      await client.query(
        `UPDATE economy_state_product SET stock_units = stock_units - $3, version = version + 1, updated_at = now()
         WHERE world_id = $1 AND product_id = $2 AND stock_units >= $3`,
        [worldId, productId, units],
      );
      const purchaseId = randomUUID();
      await client.query(
        `INSERT INTO economy_state_purchase
           (world_id, id, journal_id, character_id, product_id, units, unit_price_minor, tax_minor, total_minor)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          worldId,
          purchaseId,
          journalId,
          characterId,
          productId,
          units,
          plan.unitPriceMinor,
          plan.taxMinor,
          plan.totalMinor,
        ],
      );
      // Las existencias del canal administrado viven en
      // economy_state_product (autoridad del mercado estatal); aquí solo se
      // acredita el inventario del comprador.
      await client.query(
        `INSERT INTO economy_inventory (world_id, owner_kind, owner_id, product_id, units)
         VALUES ($1, 'character', $2, $3, $4)
         ON CONFLICT (world_id, owner_kind, owner_id, product_id)
         DO UPDATE SET units = economy_inventory.units + $4, version = economy_inventory.version + 1, updated_at = now()`,
        [worldId, characterId, productId, units],
      );
      await this.#observePrice(client, worldId, 'state', productId, units, plan.unitPriceMinor);
      const refreshed = await this.#lockAccounts(client, worldId, [wallet.id]);
      const view: StatePurchaseView = {
        purchaseId,
        productId,
        units,
        unitPriceMinor: plan.unitPriceMinor,
        taxMinor: plan.taxMinor,
        totalMinor: plan.totalMinor,
        cupBalanceMinor: refreshed.get(wallet.id)?.balanceMinor ?? 0,
        replayed: false,
      };
      await this.#storeOperation(client, worldId, characterId, idempotencyKey, idem.hash, view);
      await this.#publishNotification(client, worldId, {
        eventType: 'economy.purchase.confirmed',
        actorId: characterId,
        aggregateId: journalId,
        dedupeKey: `economy-purchase:${purchaseId}`,
        payload: {
          journalId,
          characterId,
          productId,
          units,
          totalMinor: plan.totalMinor,
          channel: 'state',
        },
      });
      return view;
    });
  }

  async #moveInventory(
    client: PoolClient,
    worldId: string,
    fromKind: string,
    fromId: string,
    toKind: string,
    toId: string,
    productId: string,
    units: number,
  ): Promise<void> {
    if (!(await debitInventory(client, worldId, fromKind, fromId, productId, units))) {
      throw new EconomyError(
        'inventory_insufficient',
        `existencias insuficientes de ${productId} en ${fromKind}/${fromId}`,
      );
    }
    await client.query(
      `INSERT INTO economy_inventory (world_id, owner_kind, owner_id, product_id, units)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (world_id, owner_kind, owner_id, product_id)
       DO UPDATE SET units = economy_inventory.units + $5, version = economy_inventory.version + 1, updated_at = now()`,
      [worldId, toKind, toId, productId, units],
    );
  }

  async #observePrice(
    client: PoolClient,
    worldId: string,
    channel: 'state' | 'revolico',
    productId: string,
    units: number,
    priceMinor: number,
  ): Promise<void> {
    if (units <= 0) {
      return;
    }
    await client.query(
      `INSERT INTO economy_market_observation (world_id, recorded_at, channel, product_id, units, avg_price_minor)
       VALUES ($1, now(), $2, $3, $4, $5)
       ON CONFLICT (world_id, recorded_at, channel, product_id)
       DO UPDATE SET units = economy_market_observation.units + $4,
                     avg_price_minor = (economy_market_observation.avg_price_minor + $5) / 2`,
      [worldId, channel, productId, units, priceMinor],
    );
  }

  async listRevolico(worldId: string, productId?: string): Promise<readonly RevolicoListingView[]> {
    const client = await this.#pool.connect();
    try {
      await this.#assertBootstrapped(client, worldId);
      const rows = await client.query(
        `SELECT id, seller_id, product_id, units, unit_price_minor, status
         FROM economy_revolico_listing
         WHERE world_id = $1 AND status = 'active' AND ($2::text IS NULL OR product_id = $2)
         ORDER BY product_id, unit_price_minor LIMIT 200`,
        [worldId, productId ?? null],
      );
      return (rows.rows as Record<string, unknown>[]).map((row) => ({
        listingId: row['id'] as string,
        sellerId: row['seller_id'] as string,
        productId: row['product_id'] as string,
        units: asSafeInt(row['units'] as string | number, 'units'),
        unitPriceMinor: asSafeInt(row['unit_price_minor'] as string | number, 'unit_price_minor'),
        status: row['status'] as 'active',
      }));
    } finally {
      client.release();
    }
  }

  async createRevolicoListing(request: RevolicoListRequest): Promise<RevolicoListingView> {
    const { worldId, sellerId, productId, units, unitPriceMinor, idempotencyKey } = request;
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, [sellerId]);
      const idem = await this.#checkIdempotency<RevolicoListingView>(
        client,
        worldId,
        sellerId,
        idempotencyKey,
        'economy.revolico.list',
        { productId, units, unitPriceMinor },
      );
      if (idem.replay !== null) {
        return idem.replay;
      }
      await this.#ensureCharacterTx(client, worldId, sellerId);
      const plan = planListing(
        { productId, units, unitPriceMinor, sellerId },
        this.#rules.revolico,
      );
      const activeCount = await client.query(
        `SELECT count(*)::int AS n FROM economy_revolico_listing
         WHERE world_id = $1 AND seller_id = $2 AND status = 'active'`,
        [worldId, sellerId],
      );
      if (
        (activeCount.rows[0] as { n: number }).n >= this.#rules.revolico.maxActiveListingsPerSeller
      ) {
        throw new EconomyError('listing_limit_exceeded', 'demasiados anuncios activos');
      }
      const listingId = randomUUID();
      // Reserva: existencias del vendedor pasan al escrow del anuncio.
      await client.query(
        `INSERT INTO economy_inventory (world_id, owner_kind, owner_id, product_id, units)
         VALUES ($1, 'character', $2, $3, 0)
         ON CONFLICT (world_id, owner_kind, owner_id, product_id) DO NOTHING`,
        [worldId, sellerId, productId],
      );
      await this.#moveInventory(
        client,
        worldId,
        'character',
        sellerId,
        'listing',
        listingId,
        productId,
        units,
      );
      await client.query(
        `INSERT INTO economy_revolico_listing
           (world_id, id, seller_id, product_id, units, unit_price_minor, reference_price_minor, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')`,
        [worldId, listingId, sellerId, productId, units, unitPriceMinor, plan.referencePriceMinor],
      );
      const view: RevolicoListingView = {
        listingId,
        sellerId,
        productId,
        units,
        unitPriceMinor,
        status: 'active',
      };
      await this.#storeOperation(client, worldId, sellerId, idempotencyKey, idem.hash, view);
      return view;
    });
  }

  async buyRevolicoListing(request: RevolicoBuyRequest): Promise<RevolicoSaleView> {
    const { worldId, buyerId, listingId, units, idempotencyKey } = request;
    return this.#withTransaction(async (client) => {
      // Lectura inicial sin bloqueo para conocer al vendedor y fijar el orden
      // de los advisory locks; la revalidación con FOR UPDATE ocurre después.
      const previewRow = await client.query(
        `SELECT * FROM economy_revolico_listing WHERE world_id = $1 AND id = $2`,
        [worldId, listingId],
      );
      const preview = previewRow.rows[0] as { seller_id: string } | undefined;
      if (preview !== undefined) {
        await this.#lockActors(client, worldId, [buyerId, preview.seller_id]);
      } else {
        await this.#lockActors(client, worldId, [buyerId]);
      }
      const idem = await this.#checkIdempotency<RevolicoSaleView>(
        client,
        worldId,
        buyerId,
        idempotencyKey,
        'economy.revolico.buy',
        { listingId, units },
      );
      if (idem.replay !== null) {
        return idem.replay;
      }
      const listingRow = await client.query(
        `SELECT * FROM economy_revolico_listing WHERE world_id = $1 AND id = $2 FOR UPDATE`,
        [worldId, listingId],
      );
      const listing = listingRow.rows[0] as
        | {
            id: string;
            seller_id: string;
            product_id: string;
            units: string | number;
            unit_price_minor: string | number;
            status: string;
          }
        | undefined;
      if (listing === undefined) {
        throw new EconomyError('listing_not_found', 'anuncio inexistente');
      }
      if (listing.status !== 'active') {
        throw new EconomyError('listing_not_active', 'el anuncio ya no está activo');
      }
      const available = asSafeInt(listing.units, 'units');
      if (units < 1 || units > available) {
        throw new EconomyError('invalid_units', `unidades deben estar entre 1 y ${available}`);
      }
      if (listing.seller_id === buyerId) {
        throw new EconomyError('transfer_to_self', 'no puedes comprar tu propio anuncio');
      }
      await this.#policyGate?.check(client, {
        worldId,
        scope: 'economy.revolico.buy',
        context: {
          listingId,
          units,
          sellerId: listing.seller_id,
          productId: listing.product_id,
        },
        actorId: buyerId,
        operation: 'economy.revolico.buy',
        correlationId: idempotencyKey,
      });
      await this.#ensureCharacterTx(client, worldId, buyerId);
      await this.#ensureCharacterTx(client, worldId, listing.seller_id);
      const plan = planPurchase(
        asSafeInt(listing.unit_price_minor, 'unit_price_minor'),
        units,
        this.#rules.revolico,
      );
      const buyerWallet = await this.#findAccount(client, worldId, 'character', buyerId, 'CUP');
      const sellerWallet = await this.#findAccount(
        client,
        worldId,
        'character',
        listing.seller_id,
        'CUP',
      );
      const market = await this.#findSystemAccount(client, worldId, 'STATE_MARKET_MAIN');
      const locked = await this.#lockAccounts(client, worldId, [
        buyerWallet.id,
        sellerWallet.id,
        market.id,
      ]);
      const journalId = await this.#postValidatedJournal(
        client,
        worldId,
        {
          operation: 'economy.revolico.buy',
          ruleSet: this.#rules.ruleSet,
          actorId: buyerId,
          idempotencyKey: `${idempotencyKey}:journal`,
          memo: `Revolico ${units}×${listing.product_id} de ${listing.seller_id}`,
          lines: [
            { accountId: buyerWallet.id, amountMinor: -plan.grossMinor },
            { accountId: sellerWallet.id, amountMinor: plan.sellerNetMinor },
            { accountId: market.id, amountMinor: plan.commissionMinor },
          ],
        },
        locked,
      );
      // Escrow: unidades pasan al comprador; lo no vendido sigue reservado.
      await this.#moveInventory(
        client,
        worldId,
        'listing',
        listingId,
        'character',
        buyerId,
        listing.product_id,
        units,
      );
      const remaining = available - units;
      if (remaining === 0) {
        await client.query(
          `UPDATE economy_revolico_listing
           SET status = 'sold', units = 0, buyer_id = $3, journal_id = $4, closed_at = now()
           WHERE world_id = $1 AND id = $2`,
          [worldId, listingId, buyerId, journalId],
        );
      } else {
        await client.query(
          `UPDATE economy_revolico_listing SET units = $3 WHERE world_id = $1 AND id = $2`,
          [worldId, listingId, remaining],
        );
      }
      await this.#observePrice(
        client,
        worldId,
        'revolico',
        listing.product_id,
        units,
        plan.grossMinor / units,
      );
      const refreshed = await this.#lockAccounts(client, worldId, [buyerWallet.id]);
      const view: RevolicoSaleView = {
        listingId,
        units,
        grossMinor: plan.grossMinor,
        commissionMinor: plan.commissionMinor,
        cupBalanceMinor: refreshed.get(buyerWallet.id)?.balanceMinor ?? 0,
        replayed: false,
      };
      await this.#storeOperation(client, worldId, buyerId, idempotencyKey, idem.hash, view);
      await this.#publishNotification(client, worldId, {
        eventType: 'economy.purchase.confirmed',
        actorId: buyerId,
        aggregateId: journalId,
        dedupeKey: `economy-purchase:${journalId}:${buyerId}`,
        payload: {
          journalId,
          characterId: buyerId,
          productId: listing.product_id,
          units,
          totalMinor: plan.grossMinor,
          channel: 'revolico',
        },
      });
      await this.#publishNotification(client, worldId, {
        eventType: 'economy.sale.confirmed',
        actorId: buyerId,
        aggregateId: journalId,
        dedupeKey: `economy-sale:${journalId}:${listing.seller_id}`,
        payload: {
          journalId,
          sellerId: listing.seller_id,
          buyerId,
          productId: listing.product_id,
          units,
          netMinor: plan.sellerNetMinor,
        },
      });
      return view;
    });
  }

  async cancelRevolicoListing(request: RevolicoCancelRequest): Promise<RevolicoListingView> {
    const { worldId, sellerId, listingId, idempotencyKey } = request;
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, [sellerId]);
      const idem = await this.#checkIdempotency<RevolicoListingView>(
        client,
        worldId,
        sellerId,
        idempotencyKey,
        'economy.revolico.cancel',
        { listingId },
      );
      if (idem.replay !== null) {
        return idem.replay;
      }
      await this.#ensureCharacterTx(client, worldId, sellerId);
      const listingRow = await client.query(
        `SELECT * FROM economy_revolico_listing WHERE world_id = $1 AND id = $2 FOR UPDATE`,
        [worldId, listingId],
      );
      const listing = listingRow.rows[0] as
        | {
            id: string;
            seller_id: string;
            product_id: string;
            units: string | number;
            unit_price_minor: string | number;
            status: string;
          }
        | undefined;
      if (listing === undefined) {
        throw new EconomyError('listing_not_found', 'anuncio inexistente');
      }
      if (listing.seller_id !== sellerId) {
        throw new EconomyError('listing_not_owned', 'el anuncio no es del solicitante', 403);
      }
      if (listing.status !== 'active') {
        throw new EconomyError('listing_not_active', 'el anuncio ya no está activo');
      }
      const units = asSafeInt(listing.units, 'units');
      // Devuelve el escrow al vendedor y cierra el anuncio sin diario (no
      // hubo movimiento de dinero).
      await this.#moveInventory(
        client,
        worldId,
        'listing',
        listingId,
        'character',
        sellerId,
        listing.product_id,
        units,
      );
      await client.query(
        `UPDATE economy_revolico_listing SET status = 'cancelled', units = 0, closed_at = now()
         WHERE world_id = $1 AND id = $2`,
        [worldId, listingId],
      );
      const view: RevolicoListingView = {
        listingId,
        sellerId,
        productId: listing.product_id,
        units: 0,
        unitPriceMinor: asSafeInt(listing.unit_price_minor, 'unit_price_minor'),
        status: 'cancelled',
      };
      await this.#storeOperation(client, worldId, sellerId, idempotencyKey, idem.hash, view);
      return view;
    });
  }

  async housingTransfer(request: HousingRequest): Promise<HousingTransferView> {
    const { worldId, buyerId, sellerId, propertyRef, priceMinor, idempotencyKey } = request;
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, [buyerId, sellerId]);
      const idem = await this.#checkIdempotency<HousingTransferView>(
        client,
        worldId,
        buyerId,
        idempotencyKey,
        'economy.housing.transfer',
        { propertyRef, sellerId, priceMinor },
      );
      if (idem.replay !== null) {
        return idem.replay;
      }
      await this.#ensureCharacterTx(client, worldId, buyerId);
      await this.#ensureCharacterTx(client, worldId, sellerId);
      const plan = planHousingTransfer(priceMinor, sellerId, buyerId, this.#rules.housing);
      const buyerWallet = await this.#findAccount(client, worldId, 'character', buyerId, 'CUP');
      const sellerWallet = await this.#findAccount(client, worldId, 'character', sellerId, 'CUP');
      const treasury = await this.#findSystemAccount(client, worldId, 'TREASURY_TAXES_INCOME');
      const locked = await this.#lockAccounts(client, worldId, [
        buyerWallet.id,
        sellerWallet.id,
        treasury.id,
      ]);
      const transferId = randomUUID();
      const journalId = await this.#postValidatedJournal(
        client,
        worldId,
        {
          operation: 'economy.housing.transfer',
          ruleSet: this.#rules.ruleSet,
          actorId: buyerId,
          idempotencyKey: `${idempotencyKey}:journal`,
          memo: `transmisión ${propertyRef} con impuesto ${plan.taxMinor}`,
          lines: [
            { accountId: buyerWallet.id, amountMinor: -plan.buyerPaysMinor },
            { accountId: sellerWallet.id, amountMinor: plan.sellerReceivesMinor },
            { accountId: treasury.id, amountMinor: plan.taxMinor },
          ],
        },
        locked,
      );
      await client.query(
        `INSERT INTO economy_housing_transfer
           (world_id, id, property_ref, seller_id, buyer_id, price_minor, tax_bp, tax_minor, journal_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          worldId,
          transferId,
          propertyRef,
          sellerId,
          buyerId,
          priceMinor,
          plan.taxBp,
          plan.taxMinor,
          journalId,
        ],
      );
      const view: HousingTransferView = {
        transferId,
        propertyRef,
        priceMinor,
        taxMinor: plan.taxMinor,
        buyerPaidMinor: plan.buyerPaysMinor,
        sellerReceivedMinor: plan.sellerReceivesMinor,
        replayed: false,
      };
      await this.#storeOperation(client, worldId, buyerId, idempotencyKey, idem.hash, view);
      return view;
    });
  }

  async adminAdjust(request: AdminAdjustmentRequest): Promise<AdminAdjustmentView> {
    const {
      worldId,
      adminActor,
      targetCharacterId,
      currency,
      deltaMinor,
      reason,
      category,
      idempotencyKey,
    } = request;
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, [targetCharacterId]);
      const idem = await this.#checkIdempotency<AdminAdjustmentView>(
        client,
        worldId,
        adminActor,
        idempotencyKey,
        'economy.admin.adjust',
        { targetCharacterId, currency, deltaMinor, reason, category },
      );
      if (idem.replay !== null) {
        return idem.replay;
      }
      const accounts = await this.#ensureCharacterTx(client, worldId, targetCharacterId);
      const wallet = await this.#findAccount(
        client,
        worldId,
        'character',
        targetCharacterId,
        currency,
      );
      const issuerCode =
        currency === 'CUP'
          ? 'SYSTEM_CUP_ISSUER'
          : currency === 'NEM'
            ? 'SYSTEM_NEM_ISSUER'
            : 'SYSTEM_CUPR_ISSUER';
      const issuer = await this.#findSystemAccount(client, worldId, issuerCode);
      const locked = await this.#lockAccounts(client, worldId, [wallet.id, issuer.id]);
      const adjustmentId = randomUUID();
      const journalId = await this.#postValidatedJournal(
        client,
        worldId,
        {
          operation: 'economy.admin.adjust',
          ruleSet: this.#rules.ruleSet,
          actorId: adminActor,
          idempotencyKey: `adjust:${adjustmentId}`,
          memo: `${category}: ${reason}`,
          lines: [
            { accountId: issuer.id, amountMinor: -deltaMinor },
            { accountId: wallet.id, amountMinor: deltaMinor },
          ],
        },
        locked,
      );
      await client.query(
        `INSERT INTO economy_admin_adjustment
           (world_id, id, admin_actor, reason, target_account, delta_minor, category, journal_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [worldId, adjustmentId, adminActor, reason, wallet.id, deltaMinor, category, journalId],
      );
      const refreshed = await this.#lockAccounts(client, worldId, [wallet.id]);
      const view: AdminAdjustmentView = {
        adjustmentId,
        journalId,
        deltaMinor,
        currency,
        targetBalanceMinor: refreshed.get(wallet.id)?.balanceMinor ?? 0,
      };
      void accounts;
      await this.#storeOperation(client, worldId, adminActor, idempotencyKey, idem.hash, view);
      return view;
    });
  }

  /** Reposición del mercado estatal desde el sector exterior. La Tesorería
   *  paga la compra (sumidero: el CUP sale de circulación) y el stock entra
   *  limitado por `planRestock` contra el nivel de referencia del catálogo. */
  async applyStateMarketRestock(
    worldId: string,
    payload: {
      readonly restocks: readonly { readonly productId: string; readonly units: number }[];
      readonly idempotencyKey: string;
      readonly decidedBy: string;
    },
  ): Promise<{
    journalId: string;
    totalCostMinor: number;
    applied: readonly { productId: string; units: number }[];
  }> {
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, ['system-restock']);
      const idem = await this.#checkIdempotency<{
        journalId: string;
        totalCostMinor: number;
        applied: unknown[];
      }>(
        client,
        worldId,
        'system-restock',
        payload.idempotencyKey,
        'economy.state_market.restock',
        { restocks: payload.restocks },
      );
      if (idem.replay !== null) {
        return {
          ...idem.replay,
          applied: idem.replay.applied as { productId: string; units: number }[],
        };
      }
      await this.#bootstrapTx(client, worldId);
      const applied: { productId: string; units: number }[] = [];
      let totalCost = 0;
      for (const restock of payload.restocks) {
        const seed = this.#rules.stateMarket.products.find(
          (p) => p.productId === restock.productId,
        );
        if (seed === undefined) {
          continue;
        }
        const row = await client.query(
          `SELECT stock_units, restock_units, price_minor FROM economy_state_product
           WHERE world_id = $1 AND product_id = $2 FOR UPDATE`,
          [worldId, restock.productId],
        );
        const product = row.rows[0] as
          | { stock_units: string | number; restock_units: number; price_minor: string | number }
          | undefined;
        if (product === undefined) {
          continue;
        }
        const plan = planRestock(
          {
            stockUnits: asSafeInt(product.stock_units, 'stock_units'),
            restockUnits: Math.min(product.restock_units, restock.units),
          },
          seed.stockUnits,
        );
        if (plan.restockUnits <= 0) {
          continue;
        }
        await client.query(
          `UPDATE economy_state_product SET stock_units = stock_units + $3, version = version + 1, updated_at = now()
           WHERE world_id = $1 AND product_id = $2`,
          [worldId, restock.productId, plan.restockUnits],
        );
        const cost = plan.restockUnits * asSafeInt(product.price_minor, 'price_minor');
        totalCost += cost;
        applied.push({ productId: restock.productId, units: plan.restockUnits });
      }
      if (applied.length === 0) {
        const empty = {
          journalId: '',
          totalCostMinor: 0,
          applied: [] as { productId: string; units: number }[],
        };
        await this.#storeOperation(
          client,
          worldId,
          'system-restock',
          payload.idempotencyKey,
          idem.hash,
          empty,
        );
        return empty;
      }
      const treasury = await this.#findSystemAccount(client, worldId, 'TREASURY_MAIN');
      const external = await this.#findSystemAccount(client, worldId, 'EXTERNAL_SECTOR');
      const locked = await this.#lockAccounts(client, worldId, [treasury.id, external.id]);
      const journalId = await this.#postValidatedJournal(
        client,
        worldId,
        {
          operation: 'economy.state_market.restock',
          ruleSet: this.#rules.ruleSet,
          actorId: `worker:${payload.decidedBy}`,
          idempotencyKey: `${payload.idempotencyKey}:journal`,
          memo: `compra exterior de reposición (${applied.length} productos)`,
          lines: [
            { accountId: treasury.id, amountMinor: -totalCost },
            { accountId: external.id, amountMinor: totalCost },
          ],
        },
        locked,
      );
      void journalId;
      const result = { journalId, totalCostMinor: totalCost, applied };
      await this.#storeOperation(
        client,
        worldId,
        'system-restock',
        payload.idempotencyKey,
        idem.hash,
        result,
      );
      return result;
    });
  }

  /** Aplica una revisión de tasa CADECA validando la banda contra la vigente. */
  async applyCadecaRate(
    worldId: string,
    payload: {
      readonly rateMinor: number;
      readonly decidedBy: string;
      readonly idempotencyKey: string;
    },
  ): Promise<{ rateVersion: number; rateMinor: number }> {
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, ['system-cadeca']);
      const idem = await this.#checkIdempotency<{ rateVersion: number; rateMinor: number }>(
        client,
        worldId,
        'system-cadeca',
        payload.idempotencyKey,
        'economy.cadeca.rate_review',
        { rateMinor: payload.rateMinor },
      );
      if (idem.replay !== null) {
        return idem.replay;
      }
      await this.#bootstrapTx(client, worldId);
      const currentRow = await client.query(
        `SELECT rate_version, rate_minor, band_bp FROM economy_cadeca_rate
         WHERE world_id = $1 AND status = 'active' ORDER BY rate_version DESC LIMIT 1 FOR UPDATE`,
        [worldId],
      );
      const current = currentRow.rows[0] as
        { rate_version: number; rate_minor: string | number; band_bp: number } | undefined;
      if (current === undefined) {
        throw new EconomyError('cadeca_disabled', 'sin tasa activa', 503);
      }
      const previousMinor = asSafeInt(current.rate_minor, 'rate_minor');
      if (payload.rateMinor === previousMinor) {
        const same = { rateVersion: current.rate_version, rateMinor: previousMinor };
        await this.#storeOperation(
          client,
          worldId,
          'system-cadeca',
          payload.idempotencyKey,
          idem.hash,
          same,
        );
        return same;
      }
      assertRateWithinBand(previousMinor, payload.rateMinor, current.band_bp);
      const nextVersion = current.rate_version + 1;
      await client.query(
        `UPDATE economy_cadeca_rate SET status = 'retired' WHERE world_id = $1 AND rate_version = $2`,
        [worldId, current.rate_version],
      );
      await client.query(
        `INSERT INTO economy_cadeca_rate
           (world_id, rate_version, rate_minor, spread_bp, band_bp, min_nem, max_nem, daily_cap_nem, quote_ttl_ms, decided_by, status)
         SELECT $1, $3, $4, spread_bp, band_bp, min_nem, max_nem, daily_cap_nem, quote_ttl_ms, $5, 'active'
         FROM economy_cadeca_rate WHERE world_id = $1 AND rate_version = $2`,
        [worldId, current.rate_version, nextVersion, payload.rateMinor, payload.decidedBy],
      );
      const result = { rateVersion: nextVersion, rateMinor: payload.rateMinor };
      await this.#storeOperation(
        client,
        worldId,
        'system-cadeca',
        payload.idempotencyKey,
        idem.hash,
        result,
      );
      return result;
    });
  }

  /** Cierra el período fiscal de la Tesorería agregando sus diarios. */
  async applyTreasuryPeriod(
    worldId: string,
    payload: { readonly period: string; readonly idempotencyKey: string },
  ): Promise<{
    period: string;
    revenueMinor: number;
    spendingMinor: number;
    closingMinor: number;
  }> {
    if (!/^[0-9]{4}-[0-9]{2}$/.test(payload.period)) {
      throw new EconomyError('invalid_amount', 'período inválido (YYYY-MM)');
    }
    return this.#withTransaction(async (client) => {
      await this.#lockActors(client, worldId, ['system-treasury']);
      const idem = await this.#checkIdempotency<{
        period: string;
        revenueMinor: number;
        spendingMinor: number;
        closingMinor: number;
      }>(client, worldId, 'system-treasury', payload.idempotencyKey, 'economy.treasury.period', {
        period: payload.period,
      });
      if (idem.replay !== null) {
        return idem.replay;
      }
      await this.#bootstrapTx(client, worldId);
      const cash = await this.#findSystemAccount(client, worldId, 'TREASURY_MAIN');
      const taxes = await this.#findSystemAccount(client, worldId, 'TREASURY_TAXES_INCOME');
      const revenue = taxes.balanceMinor;
      const existing = await client.query(
        `SELECT revenue_minor, spending_minor FROM economy_treasury_period WHERE world_id = $1 AND period = $2 FOR UPDATE`,
        [worldId, payload.period],
      );
      const prev = existing.rows[0] as
        { revenue_minor: string | number; spending_minor: string | number } | undefined;
      const restockSpending = await client.query(
        `SELECT COALESCE(-sum(p.amount_minor), 0)::bigint AS spending
         FROM economy_posting p
         JOIN economy_journal j ON j.world_id = p.world_id AND j.id = p.journal_id
         WHERE p.world_id = $1 AND p.account_id = $2 AND j.operation = 'economy.state_market.restock'
           AND to_char(j.created_at, 'YYYY-MM') = $3`,
        [worldId, cash.id, payload.period],
      );
      const spending = asSafeInt(
        (restockSpending.rows[0] as { spending: string | number }).spending,
        'spending',
      );
      if (prev === undefined) {
        await client.query(
          `INSERT INTO economy_treasury_period (world_id, period, opening_minor, revenue_minor, spending_minor, closing_minor)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            worldId,
            payload.period,
            cash.balanceMinor + spending - revenue,
            revenue,
            spending,
            cash.balanceMinor,
          ],
        );
      } else {
        await client.query(
          `UPDATE economy_treasury_period SET revenue_minor = $3, spending_minor = $4, closing_minor = $5, updated_at = now()
           WHERE world_id = $1 AND period = $2`,
          [worldId, payload.period, revenue, spending, cash.balanceMinor],
        );
      }
      const result = {
        period: payload.period,
        revenueMinor: revenue,
        spendingMinor: spending,
        closingMinor: cash.balanceMinor,
      };
      await this.#storeOperation(
        client,
        worldId,
        'system-treasury',
        payload.idempotencyKey,
        idem.hash,
        result,
      );
      return result;
    });
  }

  async adminOverview(worldId: string): Promise<AdminOverview> {
    const client = await this.#pool.connect();
    try {
      await this.#assertBootstrapped(client, worldId);
      const supply = await client.query(
        `SELECT currency, -sum(balance_minor) FILTER (WHERE kind = 'issuance')::bigint AS supply
         FROM economy_account WHERE world_id = $1 GROUP BY currency`,
        [worldId],
      );
      const supplyMap: Record<string, number> = { CUP: 0, NEM: 0, 'CUP-R': 0 };
      for (const row of supply.rows as { currency: string; supply: string | number }[]) {
        supplyMap[row.currency] = asSafeInt(row.supply, 'supply');
      }
      const treasuryRow = await client.query(
        `SELECT
           COALESCE(max(balance_minor) FILTER (WHERE code = 'TREASURY_MAIN'), 0)::bigint AS cash,
           COALESCE(max(balance_minor) FILTER (WHERE code = 'TREASURY_TAXES_INCOME'), 0)::bigint AS taxes
         FROM economy_account WHERE world_id = $1 AND owner_kind = 'treasury'`,
        [worldId],
      );
      const marketRow = await client.query(
        `SELECT count(*)::int AS products, COALESCE(sum(stock_units), 0)::bigint AS stock
         FROM economy_state_product WHERE world_id = $1`,
        [worldId],
      );
      const revolicoRow = await client.query(
        `SELECT count(*)::int AS active FROM economy_revolico_listing WHERE world_id = $1 AND status = 'active'`,
        [worldId],
      );
      const cadecaRow = await client.query(
        `SELECT (SELECT rate_version FROM economy_cadeca_rate WHERE world_id = $1 AND status = 'active'
                 ORDER BY rate_version DESC LIMIT 1) AS rate_version,
                (SELECT count(*)::int FROM economy_cadeca_conversion WHERE world_id = $1) AS conversions`,
        [worldId],
      );
      const journalsRow = await client.query(
        `SELECT (SELECT count(*)::int FROM economy_journal WHERE world_id = $1) AS total,
                (SELECT count(*)::int FROM economy_ledger_reconciliation
                  WHERE world_id = $1 AND drift_minor <> 0) AS drift`,
        [worldId],
      );
      const suspiciousRow = await client.query(
        `SELECT j.id, j.operation, j.created_at,
                max(abs(p.amount_minor))::bigint AS amount
         FROM economy_journal j
         JOIN economy_posting p ON p.world_id = j.world_id AND p.journal_id = j.id
         WHERE j.world_id = $1
         GROUP BY j.id, j.operation, j.created_at
         HAVING max(abs(p.amount_minor)) >= 10000000
         ORDER BY j.created_at DESC LIMIT 20`,
        [worldId],
      );
      const treasury = treasuryRow.rows[0] as { cash: string | number; taxes: string | number };
      const market = marketRow.rows[0] as { products: number; stock: string | number };
      const cadeca = cadecaRow.rows[0] as { rate_version: number | null; conversions: number };
      const journals = journalsRow.rows[0] as { total: number; drift: number };
      return {
        worldId,
        moneySupply: {
          CUP: supplyMap['CUP'] ?? 0,
          NEM: supplyMap['NEM'] ?? 0,
          'CUP-R': supplyMap['CUP-R'] ?? 0,
        },
        treasury: {
          cashMinor: asSafeInt(treasury.cash, 'cash'),
          taxIncomeMinor: asSafeInt(treasury.taxes, 'taxes'),
        },
        stateMarket: { products: market.products, stockUnits: asSafeInt(market.stock, 'stock') },
        revolico: { activeListings: (revolicoRow.rows[0] as { active: number }).active },
        cadeca: {
          activeRateVersion: cadeca.rate_version ?? 0,
          conversionsTotal: cadeca.conversions,
        },
        journals: { total: journals.total, driftAccounts: journals.drift },
        suspicious: (
          suspiciousRow.rows as {
            id: string;
            operation: string;
            amount: string | number;
            created_at: Date;
          }[]
        ).map((row) => ({
          journalId: row.id,
          operation: row.operation,
          amountMinor: asSafeInt(row.amount, 'amount'),
          createdAt: row.created_at.toISOString(),
        })),
      };
    } finally {
      client.release();
    }
  }

  async journalTrace(worldId: string, journalId: string): Promise<JournalTrace> {
    const client = await this.#pool.connect();
    try {
      const journalRow = await client.query(
        `SELECT id, operation, rule_set, actor_id, memo, created_at FROM economy_journal
         WHERE world_id = $1 AND id = $2`,
        [worldId, journalId],
      );
      const journal = journalRow.rows[0] as
        | {
            id: string;
            operation: string;
            rule_set: string;
            actor_id: string;
            memo: string;
            created_at: Date;
          }
        | undefined;
      if (journal === undefined) {
        throw new EconomyError('account_not_found', 'diario inexistente', 404);
      }
      const postingRows = await client.query(
        `SELECT p.line_no, p.amount_minor, p.currency, a.code, a.book_code, a.owner_kind
         FROM economy_posting p
         JOIN economy_account a ON a.world_id = p.world_id AND a.id = p.account_id
         WHERE p.world_id = $1 AND p.journal_id = $2
         ORDER BY p.line_no`,
        [worldId, journalId],
      );
      const lines: JournalTraceLine[] = (
        postingRows.rows as {
          line_no: number;
          amount_minor: string | number;
          currency: string;
          code: string;
          book_code: string;
          owner_kind: string;
        }[]
      ).map((row) => ({
        lineNo: row.line_no,
        accountCode: row.code,
        bookCode: row.book_code,
        ownerKind: row.owner_kind,
        currency: row.currency,
        amountMinor: asSafeInt(row.amount_minor, 'amount_minor'),
      }));
      return {
        journalId: journal.id,
        operation: journal.operation,
        ruleSet: journal.rule_set,
        actorId: journal.actor_id,
        memo: journal.memo,
        createdAt: journal.created_at.toISOString(),
        lines,
      };
    } finally {
      client.release();
    }
  }
}
