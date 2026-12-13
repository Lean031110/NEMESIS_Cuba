import { debitInventory } from '@nemesis/economy-store';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  MAX_STAT,
  DEFAULT_ENERGY_DECAY_PER_HOUR,
  DEFAULT_SATIETY_DECAY_PER_HOUR,
  SIESTA_DURATION_MS,
  SIESTA_ENERGY_RECOVERY,
  applyPassiveDecay,
  clampStat,
  completeSiesta,
  deriveMood,
  foodEffectForUnits,
  startSiesta as createSiesta,
  type LifeRates,
  type LifeState,
  type Siesta,
} from '@nemesis/domain';
import { insertAudit } from './audit.js';
import { listInventoryWithFood, type InventoryItem } from './inventory.js';
import { WorldClockStore, characterWorldTimeAt, worldTimeAt } from './clock.js';

export interface LifeView {
  readonly worldId: string;
  readonly characterId: string;
  readonly energy: number;
  readonly hunger: number;
  readonly mood: string;
  readonly siesta: Siesta | null;
  readonly timeOffsetMs: number;
  readonly siestaWorldStartMs: number | null;
  readonly version: number;
  readonly updatedAtMs: number;
}

export interface MetabolismReport {
  /** Filas candidatas leídas de la base en esta pasada. */
  readonly scanned: number;
  /** Personajes cuyo estado avanzó y se persistió. */
  readonly processed: number;
  /** Candidatos saltados (bloqueados por otro trabajador o ya al día). */
  readonly skipped: number;
  readonly errors: number;
  readonly policyError?: 'invalid_metabolism_policy' | 'metabolism_policy_mismatch';
  /** Mayor retraso (ms) entre `last_applied_ms` y `nowMs` de las filas procesadas. */
  readonly lagMs: number;
}

export interface MetabolismOptions {
  /** Tamaño máximo del lote; acotado para no bloquear la economía/NPC. */
  readonly batchSize?: number;
  readonly statementTimeoutMs?: number;
  readonly signal?: AbortSignal;
  /** Antigüedad mínima desde la última aplicación para considerar un personaje. */
  readonly minAgeMs?: number;
  readonly rates?: Partial<LifeRates>;
}

export interface EatInput {
  readonly productId: string;
  readonly units?: number;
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
  readonly life: LifeView;
  readonly worldTimeMs: number;
  readonly inventory: InventoryItem[];
  readonly consumed: EatConsumed;
}

export const MAX_EAT_UNITS = 20;
const MAX_METABOLISM_BATCH = 1_000;
const EAT_OPERATION = 'game.life.eat';
const EAT_HASH_FORMAT = 'game-life-v1';

export class MetabolismError extends Error {
  override readonly name = 'MetabolismError';
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

interface LifeDbRow {
  world_id: string;
  character_id: string;
  energy: string;
  hunger: string;
  mood: string;
  siesta_started_ms: string | null;
  siesta_ends_ms: string | null;
  siesta_world_start_ms: string | null;
  time_offset_ms: string;
  last_applied_ms: string;
  version: string;
  updated_at: Date;
}

interface FoodRow {
  satiety_per_unit: number;
  energy_per_unit: number;
  description: string;
  display_name: string;
  active: boolean;
}

function toView(row: LifeDbRow): LifeView {
  return {
    worldId: row.world_id,
    characterId: row.character_id,
    energy: round(Number(row.energy)),
    hunger: round(Number(row.hunger)),
    mood: row.mood,
    siesta:
      row.siesta_started_ms === null || row.siesta_ends_ms === null
        ? null
        : { startedAtMs: Number(row.siesta_started_ms), endsAtMs: Number(row.siesta_ends_ms) },
    timeOffsetMs: Number(row.time_offset_ms),
    siestaWorldStartMs:
      row.siesta_world_start_ms === null ? null : Number(row.siesta_world_start_ms),
    version: Number(row.version),
    updatedAtMs: row.updated_at.getTime(),
  };
}

function siestaOf(row: LifeDbRow): Siesta | null {
  if (row.siesta_started_ms === null || row.siesta_ends_ms === null) return null;
  return { startedAtMs: Number(row.siesta_started_ms), endsAtMs: Number(row.siesta_ends_ms) };
}

const initialMood = deriveMood({ energy: 100, hunger: 100 });
function checkpointStats(state: LifeState) {
  const energy = state.energy.toFixed(14);
  const hunger = state.hunger.toFixed(14);
  const publicEnergy = Number(energy).toFixed(3);
  const publicHunger = Number(hunger).toFixed(3);
  return {
    energy,
    hunger,
    publicEnergy,
    publicHunger,
    mood: deriveMood({ energy: Number(publicEnergy), hunger: Number(publicHunger) }),
  };
}

function stateOf(row: LifeDbRow): LifeState {
  return { energy: Number(row.energy), hunger: Number(row.hunger) };
}

const STAT_SCALE = 100_000_000_000_000n;
const MAX_STORED = BigInt(MAX_STAT) * STAT_SCALE;
function storedStat(raw: string): bigint {
  const [whole = '0', fraction = ''] = raw.split('.');
  return BigInt(whole) * STAT_SCALE + BigInt(fraction.padEnd(14, '0'));
}
function statText(value: bigint): string {
  return (value / STAT_SCALE).toString() + '.' + (value % STAT_SCALE).toString().padStart(14, '0');
}

function receiptDelta(after: string, before: string): number {
  const unit = STAT_SCALE / 1000n;
  // Math.round breaks ties toward +infinity; BigInt division truncates toward zero.
  const shifted = storedStat(after) - storedStat(before) + unit / 2n;
  return Number((shifted < 0n ? shifted - unit + 1n : shifted) / unit) / 1000;
}

function addFoodStat(raw: string, delta: number): string {
  const next = storedStat(raw) + BigInt(delta) * STAT_SCALE;
  return statText(next < 0n ? 0n : next > MAX_STORED ? MAX_STORED : next);
}

// The difference of cumulative integer quanta is independent of the number of checkpoints.
// Parse the decimal rate (including JS scientific notation) without casting a large time product to float.
function cumulativeDecay(rate: number) {
  const [mantissa = '0', power = '0'] = String(rate).split('e');
  const [whole = '0', fraction = ''] = mantissa.split('.');
  const shift = 14 + Number(power) - fraction.length;
  const numerator = BigInt(whole + fraction) * 10n ** BigInt(Math.max(shift, 0));
  const denominator = 3_600_000n * 10n ** BigInt(Math.max(-shift, 0));
  return (ms: number) => (BigInt(ms) * numerator) / denominator;
}

function exactPassive(
  raw: string,
  rate: number,
  from: number,
  to: number,
  nap: Siesta | null,
  recovery: number,
): string {
  let value = storedStat(raw);
  const cumulative = cumulativeDecay(rate);
  const decay = (start: number, end: number) => {
    if (end > start) {
      value -= cumulative(end) - cumulative(start);
      if (value < 0n) value = 0n;
    }
  };
  if (nap === null) decay(from, to);
  else {
    decay(from, Math.min(to, nap.startedAtMs));
    if (to >= nap.endsAtMs) {
      value += BigInt(recovery) * STAT_SCALE;
      if (value > MAX_STORED) value = MAX_STORED;
      decay(Math.max(from, nap.endsAtMs), to);
    }
  }
  return statText(value);
}

interface AdvancedLife {
  exact?: { energy: string; hunger: string };
  state: LifeState;
  siesta: Siesta | null;
  siestaWorldStartMs: number | null;
  timeOffsetMs: number;
  lastAppliedMs: number;
  changed: boolean;
}

/** Aplica el paso del tiempo sin permitir que la siesta consuma vida. */
export function advanceLife(
  state: LifeState,
  siesta: Siesta | null,
  lastAppliedMs: number,
  nowMs: number,
  timeOffsetMs = 0,
  siestaWorldStartMs: number | null = null,
  rates: Partial<LifeRates> = {},
): AdvancedLife {
  let current = state;
  let nextSiesta = siesta;
  let nextSiestaWorldStart = siestaWorldStartMs;
  const offset = timeOffsetMs;
  let last = lastAppliedMs;
  let changed = false;

  if (nowMs < last) {
    return {
      state: current,
      siesta: nextSiesta,
      siestaWorldStartMs: nextSiestaWorldStart,
      timeOffsetMs: offset,
      lastAppliedMs: last,
      changed,
    };
  }

  if (nextSiesta !== null && nowMs >= nextSiesta.endsAtMs) {
    if (last < nextSiesta.startedAtMs) {
      current = applyPassiveDecay(current, nextSiesta.startedAtMs - last, rates);
    }
    current = completeSiesta(current, nextSiesta, nowMs).state;
    const after = Math.max(nextSiesta.endsAtMs, last);
    if (nowMs > after) current = applyPassiveDecay(current, nowMs - after, rates);
    nextSiesta = null;
    nextSiestaWorldStart = null;
    last = nowMs;
    changed = true;
  } else if (nextSiesta !== null) {
    const activeUntil = Math.min(nowMs, nextSiesta.startedAtMs);
    if (activeUntil > last) {
      current = applyPassiveDecay(current, activeUntil - last, rates);
      changed = true;
    }
    if (nowMs > last) {
      last = nowMs;
      changed = true;
    }
  } else if (nowMs > last) {
    current = applyPassiveDecay(current, nowMs - last, rates);
    last = nowMs;
    changed = true;
  }

  return {
    state: current,
    siesta: nextSiesta,
    siestaWorldStartMs: nextSiestaWorldStart,
    timeOffsetMs: offset,
    lastAppliedMs: last,
    changed,
  };
}

const SELECT_LIFE = `SELECT world_id, character_id, energy, hunger, mood,
                            siesta_started_ms, siesta_ends_ms, siesta_world_start_ms,
                            time_offset_ms, last_applied_ms, version, updated_at
                     FROM game_character_life
                     WHERE world_id = $1 AND character_id = $2`;

function eatHash(productId: string, units: number): string {
  return createHash('sha256')
    .update(
      JSON.stringify({ format: EAT_HASH_FORMAT, operation: EAT_OPERATION, productId, units }),
      'utf8',
    )
    .digest('hex');
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function clampBatch(value: number | undefined): number {
  const batch = value ?? 100;
  if (!Number.isSafeInteger(batch) || batch < 1) {
    throw new MetabolismError('invalid_batch', 'batchSize debe ser un entero >= 1', 400);
  }
  return Math.min(batch, MAX_METABOLISM_BATCH);
}

function validateDeadline(deadline: number | undefined) {
  if (
    deadline !== undefined &&
    (!Number.isSafeInteger(deadline) || deadline < 1 || deadline > 2147483647)
  )
    throw new RangeError('invalid metabolism statement timeout');
}
// pg 8.x exposes a client-side read timeout as an Error without SQLSTATE.
function clientReadTimedOut(error: unknown) {
  return error instanceof Error && error.message === 'Query read timeout';
}

async function applyDeadline(client: PoolClient, deadline: number | undefined) {
  // pg gives URL parameters precedence over pool options. Bound every row locally,
  // before the clock lock, without extending a shorter server deadline.
  if (deadline !== undefined)
    await client.query(
      `SELECT set_config('statement_timeout', LEAST(NULLIF(setting::int,0), $1::int)::text, true) FROM pg_settings WHERE name='statement_timeout'`,
      [deadline],
    );
}
export class LifeStore {
  readonly #pool: Pool;
  // Scheduling hints only: failed writes roll back, so PostgreSQL remains authoritative.
  // Character IDs are globally unique. Expire hints even if wall time moves backwards.
  readonly #retryAfter = new Map<string, { world: string; until: number; yielded: boolean }>();
  // If the failure cache overflows, continue a primary-key sweep independently of
  // eviction. A completed sweep with no remaining candidates releases the cursor.
  readonly #sweep = new Map<string, string>();
  readonly #retryCapacity: number;
  readonly #retryClock: () => number;

  readonly #clock: WorldClockStore;
  readonly #rates: Partial<LifeRates>;
  constructor(options: {
    pool: Pool;
    tickMs?: number;
    lifeRates?: Partial<LifeRates>;
    retryClock?: () => number;
    retryCapacity?: number;
  }) {
    this.#retryCapacity = options.retryCapacity ?? 2048;
    if (!Number.isSafeInteger(this.#retryCapacity) || this.#retryCapacity < 1)
      throw new RangeError('retryCapacity');
    this.#retryClock = options.retryClock ?? (() => performance.now());
    this.#clock = new WorldClockStore(options);
    this.#rates = options.lifeRates ?? {};
    this.#pool = options.pool;
  }

  async get(
    worldId: string,
    characterId: string,
    nowMs: number,
  ): Promise<LifeView & { worldTimeMs: number }> {
    const client = await this.#pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      const clock = await this.#clock.read(client, worldId, nowMs, true);
      const row = await this.#loadForUpdate(client, worldId, characterId, nowMs);
      const { advanced, version } = await this.#advanceAndWrite(
        client,
        worldId,
        characterId,
        row,
        nowMs,
      );
      await client.query('COMMIT');
      return {
        ...this.#viewFrom(row, advanced, version),
        worldTimeMs: characterWorldTimeAt(clock, advanced.lastAppliedMs, advanced),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {
        discard = true;
      });
      throw error;
    } finally {
      client.release(discard);
    }
  }

  /** Inicia una siesta de 30 s. Si ya hay una vigente, la devuelve sin duplicar. */
  async startSiesta(
    worldId: string,
    characterId: string,
    nowMs: number,
    auditRequest = false,
  ): Promise<LifeView & { worldTimeMs: number }> {
    const client = await this.#pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      const clock = await this.#clock.read(client, worldId, nowMs, true);
      const row = await this.#loadForUpdate(client, worldId, characterId, nowMs);
      const startMs = Math.max(nowMs, Number(row.last_applied_ms), clock.lastRealMs);
      const { advanced, version } = await this.#advanceAndWrite(
        client,
        worldId,
        characterId,
        row,
        startMs,
      );
      const siesta = advanced.siesta ?? createSiesta(startMs);
      const audit = async (at: string) => {
        await insertAudit(
          client,
          {
            worldId,
            actorId: characterId,
            actorKind: 'player',
            action: 'game.life.siesta.start',
            subject: characterId,
            details: { siesta },
          },
          at,
        );
      };
      if (advanced.siesta !== null) {
        if (auditRequest)
          await audit(
            (
              await client.query<{ at: string }>(
                'SELECT GREATEST(clock_timestamp(),updated_at)::text AS at FROM game_character_life WHERE world_id=$1 AND character_id=$2',
                [worldId, characterId],
              )
            ).rows[0]!.at,
          );
        await client.query('COMMIT');
        return {
          ...this.#viewFrom(row, advanced, version),
          worldTimeMs: characterWorldTimeAt(clock, startMs, advanced),
        };
      }
      const next: AdvancedLife = {
        ...(advanced.exact && { exact: advanced.exact }),
        state: advanced.state,
        siesta,
        siestaWorldStartMs: worldTimeAt(clock, startMs),
        timeOffsetMs: advanced.timeOffsetMs,
        lastAppliedMs: startMs,
        changed: true,
      };
      // `#advanceAndWrite` pudo haber incrementado la versión; se usa la
      // versión devuelta para que esta segunda escritura no sea un no-op.
      const occurredAt = await this.#write(client, worldId, characterId, next, String(version));
      row.updated_at = new Date(occurredAt);
      if (auditRequest) await audit(occurredAt);
      await client.query('COMMIT');
      return {
        ...this.#viewFrom(row, next, version + 1),
        worldTimeMs: characterWorldTimeAt(clock, next.lastAppliedMs, next),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {
        discard = true;
      });
      throw error;
    } finally {
      client.release(discard);
    }
  }

  /**
   * Consume un alimento del inventario real dentro de una transacción atómica.
   * Idempotente por (mundo, personaje, idempotencyKey): repetir la petición con
   * el mismo contenido devuelve el recibo original sin descontar de nuevo.
   */
  async eat(
    worldId: string,
    characterId: string,
    input: EatInput,
    idempotencyKey: string,
    nowMs: number,
  ): Promise<EatResult> {
    const units = input.units ?? 1;
    if (!Number.isSafeInteger(units) || units < 1 || units > MAX_EAT_UNITS) {
      throw new MetabolismError(
        'invalid_units',
        `units debe estar entre 1 y ${MAX_EAT_UNITS}`,
        400,
      );
    }
    const hash = eatHash(input.productId, units);
    const client = await this.#pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      // Preserve the same inventory error for unknown and foreign owners.
      const owner = await client.query(
        'SELECT 1 FROM character WHERE world_id=$1 AND character_id=$2 FOR KEY SHARE',
        [worldId, characterId],
      );
      if (!owner.rowCount)
        throw new MetabolismError('inventory_insufficient', 'no posees suficientes unidades', 409);
      const inserted = await client.query(
        `INSERT INTO game_food_consumption
           (world_id, character_id, idempotency_key, request_hash, product_id, units, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending')
         ON CONFLICT (world_id, character_id, idempotency_key) DO NOTHING
         RETURNING world_id`,
        [worldId, characterId, idempotencyKey, hash, input.productId, units],
      );
      if (inserted.rowCount === 0) {
        const existing = await client.query<{
          request_hash: string;
          status: string;
          result: EatResult | null;
        }>(
          `SELECT request_hash, status, result FROM game_food_consumption
            WHERE world_id = $1 AND character_id = $2 AND idempotency_key = $3`,
          [worldId, characterId, idempotencyKey],
        );
        const row = existing.rows[0];
        if (row === undefined) {
          throw new MetabolismError(
            'idempotency_state',
            'estado de idempotencia inconsistente',
            500,
          );
        }
        if (row.request_hash.trim() !== hash) {
          throw new MetabolismError(
            'idempotency_conflict',
            'la misma clave se usó con otro contenido',
            422,
          );
        }
        if (row.status === 'committed' && row.result !== null) {
          try {
            const clock = await this.#clock.read(client, worldId, nowMs, true);
            const lifeRow = await this.#loadForUpdate(client, worldId, characterId, nowMs);
            const { advanced, version } = await this.#advanceAndWrite(
              client,
              worldId,
              characterId,
              lifeRow,
              nowMs,
            );
            const life = this.#viewFrom(lifeRow, advanced, version);
            const worldTimeMs = characterWorldTimeAt(clock, advanced.lastAppliedMs, advanced);
            const inventory = await listInventoryWithFood(client, worldId, characterId);
            await client.query('COMMIT');
            return {
              life,
              worldTimeMs,
              inventory,
              consumed: { ...row.result.consumed, replayed: true },
            };
          } catch (error) {
            if (
              error instanceof MetabolismError &&
              !['invalid_metabolism_policy', 'metabolism_policy_mismatch'].includes(error.code)
            )
              throw error;
            await client.query('ROLLBACK').catch(() => {
              discard = true;
            });
            return {
              life: row.result.life,
              inventory: row.result.inventory,
              worldTimeMs: row.result.worldTimeMs,
              snapshotSource: 'committed_receipt',
              consumed: { ...row.result.consumed, replayed: true },
            };
          }
        }
        throw new MetabolismError('consumption_in_progress', 'consumo en curso', 409);
      }

      const food = await client.query<FoodRow>(
        `SELECT fe.satiety_per_unit, fe.energy_per_unit, fe.description,
                p.display_name, p.active
           FROM economy_state_product p
           LEFT JOIN game_food_effect fe
             ON p.world_id = fe.world_id AND p.product_id = fe.product_id
          WHERE p.world_id = $1 AND p.product_id = $2`,
        [worldId, input.productId],
      );
      const definition = food.rows[0];
      if (!definition) throw new MetabolismError('product_not_found', 'el producto no existe', 404);
      if (definition.satiety_per_unit === null) {
        throw new MetabolismError(
          'product_not_edible',
          'el producto no tiene propiedades alimenticias definidas',
          409,
        );
      }
      if (!definition.active) {
        throw new MetabolismError('product_inactive', 'el producto no está activo', 409);
      }

      const clock = await this.#clock.read(client, worldId, nowMs, true);
      const row = await this.#loadForUpdate(client, worldId, characterId, nowMs);
      const { advanced, version } = await this.#advanceAndWrite(
        client,
        worldId,
        characterId,
        row,
        nowMs,
      );

      if (
        !(await debitInventory(client, worldId, 'character', characterId, input.productId, units))
      ) {
        throw new MetabolismError('inventory_insufficient', 'no posees suficientes unidades', 409);
      }

      const before = advanced.state;
      const effect = foodEffectForUnits(
        {
          satietyPerUnit: Number(definition.satiety_per_unit),
          energyPerUnit: Number(definition.energy_per_unit),
        },
        units,
      );
      const foodRule = {
        format: 'food-effect-v1',
        productId: input.productId,
        satietyPerUnit: Number(definition.satiety_per_unit),
        energyPerUnit: Number(definition.energy_per_unit),
      };
      const foodRuleVersion = createHash('sha256').update(JSON.stringify(foodRule)).digest('hex');
      const prior = advanced.exact ?? row;
      const exact = {
        energy: addFoodStat(prior.energy, effect.energyDelta),
        hunger: addFoodStat(prior.hunger, effect.satietyDelta),
      };
      const after = { energy: Number(exact.energy), hunger: Number(exact.hunger) };
      const from = checkpointStats(before),
        to = checkpointStats(after);
      const next: AdvancedLife = {
        state: after,
        exact,
        siesta: advanced.siesta,
        siestaWorldStartMs: advanced.siestaWorldStartMs,
        timeOffsetMs: advanced.timeOffsetMs,
        lastAppliedMs: advanced.lastAppliedMs,
        changed: true,
      };
      // `#advanceAndWrite` pudo haber incrementado la versión; se usa la
      // versión devuelta para que el efecto del alimento no sea un no-op.
      const occurredAt = await this.#write(client, worldId, characterId, next, String(version));
      row.updated_at = new Date(occurredAt);

      const life = this.#viewFrom(row, next, version + 1);
      const worldTimeMs = characterWorldTimeAt(clock, next.lastAppliedMs, next);
      const inventory = await listInventoryWithFood(client, worldId, characterId);
      const result: EatResult = {
        life,
        worldTimeMs,
        inventory,
        consumed: {
          productId: input.productId,
          units,
          satietyDelta: receiptDelta(exact.hunger, prior.hunger),
          energyDelta: receiptDelta(exact.energy, prior.energy),
          replayed: false,
        },
      };

      await insertAudit(
        client,
        {
          worldId,
          actorId: characterId,
          actorKind: 'player',
          action: 'game.life.eat',
          subject: input.productId,
          details: {
            productId: input.productId,
            units,
            satietyBefore: Number(from.publicHunger),
            satietyAfter: Number(to.publicHunger),
            foodRuleVersion,
            energyBefore: Number(from.publicEnergy),
            energyAfter: Number(to.publicEnergy),
            idempotencyKey,
          },
          correlationId: idempotencyKey,
        },
        occurredAt,
      );

      await client.query(
        `UPDATE game_food_consumption
            SET status = 'committed', satiety_before = $4, satiety_after = $5,
                energy_before = $6, energy_after = $7, result = $8::jsonb,
                committed_at = $9
          WHERE world_id = $1 AND character_id = $2 AND idempotency_key = $3`,
        [
          worldId,
          characterId,
          idempotencyKey,
          from.publicHunger,
          to.publicHunger,
          from.publicEnergy,
          to.publicEnergy,
          JSON.stringify({ ...result, foodRule, foodRuleVersion }),
          occurredAt,
        ],
      );
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {
        discard = true;
      });
      throw error;
    } finally {
      client.release(discard);
    }
  }

  /**
   * Siembra el catálogo alimenticio base del mundo. Solo inserta efectos para
   * productos que ya existan en el catálogo estatal; es idempotente.
   */
  async ensureFoodCatalog(worldId: string): Promise<number> {
    return this.#insertFood(this.#pool, worldId);
  }
  async #insertFood(db: Pick<PoolClient, 'query'>, worldId: string) {
    const result = await db.query(
      `INSERT INTO game_food_effect(world_id,product_id,satiety_per_unit,energy_per_unit,description,test_only)
       SELECT p.world_id,d.product_id,d.satiety,d.energy,d.description,false
       FROM economy_state_product p JOIN game_food_default d USING(product_id)
       WHERE p.world_id = $1 ON CONFLICT DO NOTHING`,
      [worldId],
    );
    return result.rowCount ?? 0;
  }

  /**
   * Crea filas de vida para todos los personajes del mundo que aún no tengan.
   * Permite que el trabajador procese también a quien nunca abrió la app.
   */
  async ensureLifeRows(worldId: string, nowMs: number): Promise<number> {
    return this.#insertLife(this.#pool, worldId, nowMs);
  }
  async #insertLife(db: Pick<PoolClient, 'query'>, worldId: string, nowMs: number) {
    const result = await db.query(
      `INSERT INTO game_character_life (world_id, character_id, last_applied_ms, mood)
       SELECT world_id, character_id, $2, $3 FROM character WHERE world_id = $1
       ON CONFLICT (world_id, character_id) DO NOTHING`,
      [worldId, nowMs, initialMood],
    );
    return result.rowCount ?? 0;
  }

  /** The worker seeds both tables under its own deadline and commits only a complete pass. */
  async seedMetabolism(
    worldId: string,
    nowMs: number,
    options: Pick<MetabolismOptions, 'statementTimeoutMs' | 'signal'>,
  ): Promise<number> {
    validateDeadline(options.statementTimeoutMs);
    if (options.signal?.aborted) return 0;
    const client = await this.#pool.connect();
    let discard = false;
    try {
      if (options.signal?.aborted) return 0;
      await client.query('BEGIN');
      await applyDeadline(client, options.statementTimeoutMs);
      if (!options.signal?.aborted) await this.#insertFood(client, worldId);
      const seeded = options.signal?.aborted ? 0 : await this.#insertLife(client, worldId, nowMs);
      if (options.signal?.aborted) {
        await client.query('ROLLBACK');
        return 0;
      }
      await client.query('COMMIT');
      return seeded;
    } catch (error) {
      if (clientReadTimedOut(error)) {
        discard = true;
        throw error;
      }
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
      }
      throw error;
    } finally {
      client.release(discard);
    }
  }
  /**
   * Avanza el metabolismo de un lote de personajes atrasados. No depende de que
   * el jugador esté conectado. Usa `last_applied_ms` como punto de control y
   * `FOR UPDATE SKIP LOCKED` para que dos trabajadores no procesen la misma fila.
   */
  async processMetabolism(
    worldId: string,
    nowMs: number,
    options: MetabolismOptions = {},
  ): Promise<MetabolismReport> {
    const batchSize = clampBatch(options.batchSize);
    const deadline = options.statementTimeoutMs;
    validateDeadline(deadline);
    const minAgeMs = Math.max(0, Math.trunc(options.minAgeMs ?? 0));
    const rates = options.rates ?? this.#rates;
    const empty = { scanned: 0, processed: 0, skipped: 0, errors: 0, lagMs: 0 };
    if (options.signal?.aborted) return empty;
    let scanned = 0;
    let processed = 0;
    let skipped = 0;
    const retryNow = this.#retryClock();
    const pending = [...this.#retryAfter].filter(([, entry]) => entry.world === worldId);
    const failedIds = pending.map(([id]) => id);
    const eligible = pending.filter(([, entry]) => entry.until <= retryNow).map(([id]) => id);
    // A successful ordinary row earns one retry turn. Never return an expired hint to the
    // ordinary oldest-first queue: several poison rows could otherwise monopolize it.
    let retryTurn = pending.some(([, entry]) => entry.yielded);
    let errors = 0;
    let lagMs = 0;
    let policyError: MetabolismReport['policyError'];
    const client = await this.#pool.connect();
    let discard = false;
    try {
      if (options.signal?.aborted) return empty;
      for (let i = 0; i < batchSize && !options.signal?.aborted; i++) {
        let attempted: string | undefined;
        try {
          await client.query('BEGIN');
          await applyDeadline(client, deadline);
          await this.#clock.read(client, worldId, nowMs, true);
          if (options.signal?.aborted) {
            await client.query('ROLLBACK');
            break;
          }
          if (i === 0 && pending.length) {
            // Plain reads include locked and not-yet-due rows. Only discard deleted characters.
            const existing = await client.query<{ character_id: string }>(
              'SELECT character_id FROM game_character_life WHERE world_id=$1 AND character_id=ANY($2::uuid[])',
              [worldId, failedIds],
            );
            const ids = new Set(existing.rows.map((row) => row.character_id));
            for (const [id, hint] of pending)
              if (!ids.has(id) && this.#retryAfter.get(id) === hint) this.#retryAfter.delete(id);
            if (![...this.#retryAfter.values()].some((entry) => entry.world === worldId))
              this.#sweep.delete(worldId);
            if (options.signal?.aborted) {
              await client.query('ROLLBACK');
              break;
            }
          }
          const ordinaryRow = async () => {
            const cursor = this.#sweep.get(worldId);
            const select = async (after?: string) =>
              (
                await client.query<LifeDbRow>(
                  `SELECT * FROM game_character_life WHERE world_id=$1 AND last_applied_ms < $2 AND NOT(character_id=ANY($3::uuid[]))
                 ${after === undefined ? '' : 'AND character_id > $4::uuid'}
                 ORDER BY ${cursor === undefined ? 'last_applied_ms' : 'character_id'} LIMIT 1 FOR UPDATE SKIP LOCKED`,
                  [worldId, nowMs - minAgeMs, failedIds, ...(after === undefined ? [] : [after])],
                )
              ).rows[0];
            return (await select(cursor)) ?? (cursor === undefined ? undefined : await select());
          };
          const retryRow = async () =>
            eligible.length === 0
              ? undefined
              : (
                  await client.query<LifeDbRow>(
                    `SELECT * FROM game_character_life WHERE world_id=$1 AND last_applied_ms < $2 AND character_id=ANY($3::uuid[])
             ORDER BY array_position($3::uuid[],character_id) LIMIT 1 FOR UPDATE SKIP LOCKED`,
                    [worldId, nowMs - minAgeMs, eligible],
                  )
                ).rows[0];
          const row =
            retryTurn && eligible.length
              ? ((await retryRow()) ?? (await ordinaryRow()))
              : ((await ordinaryRow()) ?? (await retryRow()));
          if (options.signal?.aborted) {
            await client.query('ROLLBACK');
            break;
          }
          if (row === undefined) {
            await client.query('COMMIT'); // even an empty, uncancelled batch initializes its clock
            if (!failedIds.length) this.#sweep.delete(worldId);
            break;
          }
          attempted = row.character_id;
          const retryIndex = eligible.indexOf(attempted);
          if (retryIndex < 0 && this.#sweep.has(worldId)) this.#sweep.set(worldId, attempted);
          if (retryIndex >= 0) {
            eligible.splice(retryIndex, 1);
            retryTurn = false;
            for (const [, entry] of pending) entry.yielded = false;
          }
          scanned++;
          const lag = Math.max(0, nowMs - Number(row.last_applied_ms));
          const { advanced } = await this.#advanceAndWrite(
            client,
            worldId,
            row.character_id,
            row,
            nowMs,
            rates,
            options.signal,
          );
          if (options.signal?.aborted) {
            await client.query('ROLLBACK');
            break;
          }
          await client.query('COMMIT');
          if (
            this.#retryAfter.delete(attempted) &&
            ![...this.#retryAfter.values()].some((entry) => entry.world === worldId)
          )
            this.#sweep.delete(worldId);
          if (retryIndex < 0 && failedIds.length) {
            retryTurn = true;
            for (const entry of this.#retryAfter.values())
              if (entry.world === worldId) entry.yielded = true;
          }
          if (advanced.changed) {
            processed += 1;
            lagMs = Math.max(lagMs, lag);
          } else {
            skipped += 1;
          }
        } catch (error) {
          errors += 1;
          if (clientReadTimedOut(error)) {
            discard = true;
          } else {
            try {
              await client.query('ROLLBACK');
            } catch {
              discard = true;
            }
          }
          if (error instanceof MetabolismError && error.status === 503) {
            if (
              error.code === 'invalid_metabolism_policy' ||
              error.code === 'metabolism_policy_mismatch'
            ) {
              policyError = error.code;
            }
            break;
          }
          if (attempted === undefined) break;
          failedIds.push(attempted);
          this.#retryAfter.delete(attempted); // move a failed retry to the back
          if (this.#retryAfter.size >= this.#retryCapacity) {
            const oldest = this.#retryAfter.keys().next();
            if (!oldest.done) {
              const evicted = this.#retryAfter.get(oldest.value)!;
              if (!this.#sweep.has(evicted.world)) this.#sweep.set(evicted.world, oldest.value);
              this.#retryAfter.delete(oldest.value);
            }
          }
          this.#retryAfter.set(attempted, {
            world: worldId,
            until: this.#retryClock() + 30_000,
            yielded: false,
          });
          // Keep the retry hint even when the connection cannot be reused.
          if (discard) break;
        }
      }
    } finally {
      client.release(discard);
    }
    return { scanned, processed, skipped, errors, lagMs, ...(policyError && { policyError }) };
  }

  /** Read-only probe: never initialize the clock, life rows or a checkpoint. */
  async checkMetabolismPolicy(worldId: string): Promise<void> {
    await this.#resolveRates(this.#pool, worldId, this.#rates);
  }

  async #resolveRates(client: Pool | PoolClient, worldId: string, rates: Partial<LifeRates>) {
    // Defaults and overrides come from the world, not the process that won
    // the row lock. Explicit non-default env values are configuration checks.
    // Read the database setting itself, never a session/role override. Pools
    // with different startup options therefore agree, even before reconnecting.
    const { rows } = await client.query<{ policy: string }>(
      `SELECT option_value AS policy FROM pg_catalog.pg_db_role_setting s
       JOIN pg_catalog.pg_database d ON d.oid=s.setdatabase
       CROSS JOIN LATERAL pg_catalog.pg_options_to_table(s.setconfig) o
       WHERE d.datname=current_database() AND s.setrole=0 AND o.option_name='nemesis.metabolism_rates'`,
    );
    let energyDecayPerHour = DEFAULT_ENERGY_DECAY_PER_HOUR;
    let satietyDecayPerHour = DEFAULT_SATIETY_DECAY_PER_HOUR;
    if (rows[0]) {
      const invalid = () =>
        new MetabolismError('invalid_metabolism_policy', 'Política de metabolismo inválida', 503);
      let map: unknown;
      try {
        map = JSON.parse(rows[0].policy);
      } catch {
        throw invalid();
      }
      if (typeof map !== 'object' || map === null || Array.isArray(map)) throw invalid();
      if (Object.hasOwn(map, worldId)) {
        const pair: unknown = (map as Record<string, unknown>)[worldId];
        if (
          !Array.isArray(pair) ||
          pair.length !== 2 ||
          !pair.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 20)
        )
          throw invalid();
        [energyDecayPerHour, satietyDecayPerHour] = pair as [number, number];
      }
    }
    const requestedSatiety = rates.satietyDecayPerHour ?? rates.hungerGainPerHour;
    if (
      (rates.energyDecayPerHour !== undefined &&
        rates.energyDecayPerHour !== DEFAULT_ENERGY_DECAY_PER_HOUR &&
        rates.energyDecayPerHour !== energyDecayPerHour) ||
      (requestedSatiety !== undefined &&
        requestedSatiety !== DEFAULT_SATIETY_DECAY_PER_HOUR &&
        requestedSatiety !== satietyDecayPerHour)
    ) {
      throw new MetabolismError(
        'metabolism_policy_mismatch',
        'Las tasas configuradas no coinciden con la política del mundo',
        503,
      );
    }
    return { energyDecayPerHour, satietyDecayPerHour };
  }

  async #advanceAndWrite(
    client: PoolClient,
    worldId: string,
    characterId: string,
    row: LifeDbRow,
    nowMs: number,
    rates: Partial<LifeRates> = this.#rates,
    signal?: AbortSignal,
  ): Promise<{ advanced: AdvancedLife; version: number }> {
    const { energyDecayPerHour, satietyDecayPerHour } = await this.#resolveRates(
      client,
      worldId,
      rates,
    );
    const advanced = advanceLife(
      stateOf(row),
      siestaOf(row),
      Number(row.last_applied_ms),
      nowMs,
      Number(row.time_offset_ms),
      row.siesta_world_start_ms === null ? null : Number(row.siesta_world_start_ms),
      { energyDecayPerHour, satietyDecayPerHour },
    );
    if (row.siesta_started_ms !== null && advanced.siesta === null) {
      const start = Number(row.siesta_started_ms),
        end = Number(row.siesta_ends_ms);
      const pauses = await client.query<{ paused: string }>(
        `SELECT COALESCE(SUM(LEAST(COALESCE(end_ms,$3),$3)-GREATEST(start_ms,$2)),0) AS paused
        FROM game_clock_pause WHERE world_id=$1 AND start_ms<$3 AND (end_ms IS NULL OR end_ms>$2)`,
        [worldId, start, end],
      );
      advanced.timeOffsetMs += Math.max(0, end - start - Number(pauses.rows[0]?.paused));
    }
    if (signal?.aborted) return { advanced, version: Number(row.version) };
    if (advanced.changed) {
      const from = Number(row.last_applied_ms),
        nap = siestaOf(row);
      advanced.exact = {
        energy: exactPassive(
          row.energy,
          energyDecayPerHour,
          from,
          nowMs,
          nap,
          SIESTA_ENERGY_RECOVERY,
        ),
        hunger: exactPassive(row.hunger, satietyDecayPerHour, from, nowMs, nap, 0),
      };
      advanced.state = {
        energy: Number(advanced.exact.energy),
        hunger: Number(advanced.exact.hunger),
      };
      const occurredAt = await this.#write(client, worldId, characterId, advanced, row.version);
      row.updated_at = new Date(occurredAt);
      if (nap !== null && advanced.siesta === null) {
        await insertAudit(
          client,
          {
            worldId,
            actorId: characterId,
            actorKind: 'player',
            action: 'game.life.siesta.complete',
            subject: characterId,
            details: { siesta: nap },
          },
          occurredAt,
        );
      }
      return { advanced, version: Number(row.version) + 1 };
    }
    advanced.exact = { energy: row.energy, hunger: row.hunger };
    return { advanced, version: Number(row.version) };
  }

  #viewFrom(row: LifeDbRow, advanced: AdvancedLife, version: number): LifeView {
    const stats = checkpointStats(advanced.state);
    return toView({
      ...row,
      energy: stats.publicEnergy,
      hunger: stats.publicHunger,
      mood: stats.mood,
      siesta_started_ms: advanced.siesta === null ? null : String(advanced.siesta.startedAtMs),
      siesta_ends_ms: advanced.siesta === null ? null : String(advanced.siesta.endsAtMs),
      siesta_world_start_ms:
        advanced.siestaWorldStartMs === null ? null : String(advanced.siestaWorldStartMs),
      time_offset_ms: String(advanced.timeOffsetMs),
      last_applied_ms: String(advanced.lastAppliedMs),
      version: String(version),
    });
  }

  async #loadForUpdate(
    client: PoolClient,
    worldId: string,
    characterId: string,
    nowMs: number,
  ): Promise<LifeDbRow> {
    await client.query(
      `INSERT INTO game_character_life (world_id, character_id, last_applied_ms, mood)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (world_id, character_id) DO NOTHING`,
      [worldId, characterId, nowMs, initialMood],
    );
    const result = await client.query<LifeDbRow>(`${SELECT_LIFE} FOR UPDATE`, [
      worldId,
      characterId,
    ]);
    const row = result.rows[0];
    if (row === undefined) throw new Error('estado de vida no disponible');
    return row;
  }

  async #write(
    client: PoolClient,
    worldId: string,
    characterId: string,
    advanced: AdvancedLife,
    version: string,
  ): Promise<string> {
    const stats = checkpointStats(advanced.state);
    const result = await client.query(
      `UPDATE game_character_life
          SET energy = $3, hunger = $4, mood = $5,
              siesta_started_ms = $6, siesta_ends_ms = $7,
              siesta_world_start_ms = $8, time_offset_ms = $9,
              last_applied_ms = $10, version = version + 1, updated_at = GREATEST(updated_at,clock_timestamp())
        WHERE world_id = $1 AND character_id = $2 AND version = $11 RETURNING updated_at::text AS updated_at`,
      [
        worldId,
        characterId,
        advanced.exact?.energy ?? stats.energy,
        advanced.exact?.hunger ?? stats.hunger,
        stats.mood,
        advanced.siesta === null ? null : advanced.siesta.startedAtMs,
        advanced.siesta === null ? null : advanced.siesta.endsAtMs,
        advanced.siestaWorldStartMs,
        advanced.timeOffsetMs,
        advanced.lastAppliedMs,
        version,
      ],
    );
    if (result.rowCount !== 1) {
      throw new Error('conflicto de versión al escribir la vida del personaje');
    }
    return result.rows[0].updated_at;
  }
}

export { MAX_STAT, SIESTA_DURATION_MS, clampStat };
